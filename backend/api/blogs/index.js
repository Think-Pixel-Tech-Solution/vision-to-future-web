'use strict';
const sanitizeHtml = require('sanitize-html');
const { createBackendClient } = require('../../services/supabase/client');
const { authenticateAdmin } = require('../../middleware/admin-auth');
const { prepare, respond, respondPublic, readJson } = require('../../middleware/auth-http');
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const allowed = ['id','title','slug','short_description','content_html','category_id','author','status','seo_title','seo_description','media'];
function clean(html) {
    return sanitizeHtml(html, {
        allowedTags: ['p','br','strong','b','em','i','u','s','h1','h2','h3','h4','blockquote','ul','ol','li','a','img','video','source','div','span'],
        allowedAttributes: { a: ['href','title','target','rel'], img: ['src','alt','title'], video: ['controls','preload','src'], source: ['src','type'] },
        allowedSchemes: ['http','https','mailto'], allowedSchemesByTag: { img: ['http','https'], video: ['http','https'], source: ['http','https'] },
        transformTags: { a: sanitizeHtml.simpleTransform('a', { rel: 'noopener noreferrer' }) }
    });
}
function valid(post) {
    if (!post || typeof post !== 'object' || Array.isArray(post) || Object.keys(post).some(k => !allowed.includes(k))) return false;
    if (post.id !== null && (typeof post.id !== 'string' || !uuid.test(post.id))) return false;
    if (post.category_id !== null && (typeof post.category_id !== 'string' || !uuid.test(post.category_id))) return false;
    for (const [k, max, required] of [['title',200,true],['slug',200,true],['author',160,true],['content_html',200000,true],['short_description',2000,false],['seo_title',200,false],['seo_description',2000,false]]) {
        if (typeof post[k] !== 'string' || post[k].length > max || (required && !post[k].trim())) return false;
    }
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(post.slug) || !['draft','published'].includes(post.status) ||
        !Array.isArray(post.media) || post.media.length > 100) return false;
    return post.media.every(m => m && typeof m === 'object' && !Array.isArray(m) &&
        Object.keys(m).every(k => ['id','media_asset_id','role','type'].includes(k)) &&
        (m.id === null || typeof m.id === 'string' && uuid.test(m.id)) &&
        (m.media_asset_id === null ? Boolean(m.id) : typeof m.media_asset_id === 'string' && uuid.test(m.media_asset_id)) &&
        ['featured','image','video'].includes(m.role) && ['image','video'].includes(m.type) &&
        (m.role !== 'featured' || m.type === 'image'));
}
function publicPost(p) {
    return {
        id: p.id, title: p.title, slug: p.slug, short_description: p.short_description,
        content_html: clean(p.content_html || ''), category_id: p.category_id, author: p.author,
        status: p.status, published_at: p.published_at, created_at: p.created_at, updated_at: p.updated_at,
        seo_title: p.seo_title, seo_description: p.seo_description,
        media: (p.media || []).map(m => ({ media_role: m.media_role, media_type: m.media_type, public_url: m.public_url, legacy_url: m.legacy_url, content_type: m.content_type }))
    };
}
module.exports = async function blogs(req, res) {
    const method = req.method === 'OPTIONS' ? req.headers['access-control-request-method'] : req.method;
    if (!['GET','POST'].includes(method)) { res.setHeader('Allow','GET, POST, OPTIONS'); return respond(res,405,{ error:'Method not allowed.' }); }
    if (!prepare(req,res,method)) return;
    try {
        const admin = method === 'POST' || new URL(req.url,'http://localhost').searchParams.get('admin') === '1';
        if (admin && !await authenticateAdmin(req)) return respond(res,401,{error:'Admin authentication required.'});
        const db = createBackendClient();
        if (method === 'GET') {
            const { data,error } = await db.rpc('blog_snapshot',{p_admin:admin});
            if (error) throw error;
            if (admin) {
                data.posts = data.posts.map(p => ({ ...p, content_html: clean(p.content_html || '') }));
                return respond(res,200,data);
            }
            return respondPublic(req,res,data.posts.map(publicPost));
        }
        let body;
        try { body = await readJson(req, 1024 * 1024); } catch (error) { return respond(res,error.status || 400,{error:error.message}); }
        if (Object.keys(body).some(k => !['action','post','version'].includes(k)) ||
            !['save','delete'].includes(body.action) || typeof body.version !== 'string' || !/^[a-f0-9]{32}$/.test(body.version) ||
            (body.action === 'save' ? !valid(body.post) :
                !body.post || Object.keys(body.post).length !== 1 || typeof body.post.id !== 'string' || !uuid.test(body.post.id))) {
            return respond(res,400,{error:'Invalid blog details.'});
        }
        if (body.action === 'save') {
            body.post.content_html = clean(body.post.content_html);
            if (!body.post.content_html.trim()) return respond(res,400,{error:'Blog content is required.'});
        }
        const { data,error } = await db.rpc('blog_change',{p_action:body.action,p_post:body.post,p_version:body.version});
        if (error && error.code === '40001') return respond(res,409,{error:'Blogs changed elsewhere. Copy your edits and reload before saving.'});
        if (error && error.code === '23505') {
            const slugConflict = error.message === 'Slug already exists' ||
                error.message === 'duplicate key value violates unique constraint "blog_posts_slug_key"';
            return respond(res,409,{error:slugConflict ? 'This blog slug is already in use.' :
                'The blog or media conflicts with an existing record. Your edits have not been saved. Ask your administrator to check the blog media replacement migration.'});
        }
        if (error && ['22023','22P02','23503'].includes(error.code)) return respond(res,400,{error:'Invalid or unavailable blog details.'});
        if (error) throw error;
        return respond(res,200,data);
    } catch (error) {
        console.error('[blogs] Database or session service unavailable.');
        return respond(res,503,{error:'Blog service is temporarily unavailable.'});
    }
};
