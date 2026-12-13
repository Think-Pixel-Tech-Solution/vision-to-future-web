'use strict';

const { createBackendClient } = require('../../services/supabase/client');
const { authenticateAdmin } = require('../../middleware/admin-auth');
const { prepare, respond, respondPublic, readJson } = require('../../middleware/auth-http');
const paths = new Set(['/', '/about', '/services', '/planning', '/approval-works', '/construction-works',
    '/projects', '/blogs', '/pricing', '/contact']);
const fields = ['page_path', 'seo_title', 'meta_description', 'robots_directive', 'og_title',
    'og_description', 'og_image', 'twitter_card', 'published'];
const selection = fields.join(',') + ',created_at,updated_at';
function validText(value, max, required) {
    return typeof value === 'string' && value.length <= max && (!required || Boolean(value.trim())) &&
        !/[\u0000-\u001f\u007f<>]/.test(value);
}
function validImage(value) {
    if (value === '') return true;
    try {
        const url = new URL(value);
        return url.protocol === 'https:' && !url.username && !url.password;
    } catch (error) { return false; }
}
function valid(body) {
    return body && Object.keys(body).length === fields.length && Object.keys(body).every(key => fields.includes(key)) &&
        paths.has(body.page_path) && validText(body.seo_title, 200, true) &&
        validText(body.meta_description, 2000, true) && validText(body.og_title, 200, false) &&
        validText(body.og_description, 2000, false) && validText(body.og_image, 2048, false) &&
        validImage(body.og_image) && ['index, follow', 'noindex, follow', 'index, nofollow', 'noindex, nofollow'].includes(body.robots_directive) &&
        ['summary', 'summary_large_image'].includes(body.twitter_card) && typeof body.published === 'boolean';
}
module.exports = async function seoPages(req, res) {
    const method = req.method === 'OPTIONS' ? req.headers['access-control-request-method'] : req.method;
    if (!['GET', 'PUT'].includes(method)) {
        res.setHeader('Allow', 'GET, PUT, OPTIONS');
        return respond(res, 405, { error: 'Method not allowed.' });
    }
    if (!prepare(req, res, method)) return;
    try {
        const admin = method === 'PUT' || new URL(req.url, 'http://localhost').searchParams.get('admin') === '1';
        if (admin && !await authenticateAdmin(req)) return respond(res, 401, { error: 'Admin authentication required.' });
        const db = createBackendClient();
        if (method === 'PUT') {
            let body;
            try { body = await readJson(req, 16384); }
            catch (error) { return respond(res, error.status || 400, { error: error.message }); }
            if (!valid(body)) return respond(res, 400, { error: 'Invalid SEO settings.' });
            const { data, error } = await db.from('seo_pages')
                .upsert({ ...body, updated_at: new Date().toISOString() }, { onConflict: 'page_path' })
                .select(selection).single();
            if (error) throw error;
            return respond(res, 200, data);
        }
        let query = db.from('seo_pages').select(selection);
        if (!admin) query = query.eq('published', true);
        const { data, error } = await query;
        if (error) throw error;
        return admin ? respond(res, 200, data) : respondPublic(req, res, data);
    } catch (error) {
        console.error('[seo-pages] Database or session service unavailable.');
        return respond(res, 503, { error: 'SEO settings are temporarily unavailable.' });
    }
};
module.exports.valid = valid;
