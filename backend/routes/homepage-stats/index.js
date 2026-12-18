'use strict';

const { createBackendClient } = require('../../services/supabase/client');
const { authenticateAdmin } = require('../../middleware/admin-auth');
const { prepare, respond, respondPublic, readJson } = require('../../middleware/auth-http');
const paths = new Set(['/', '/about', '/services', '/planning', '/approval-works', '/construction-works',
    '/projects', '/blogs', '/pricing', '/contact']);
const seoFields = ['page_path', 'seo_title', 'meta_description', 'robots_directive', 'og_title',
    'og_description', 'og_image', 'twitter_card', 'published'];
const seoSelection = seoFields.join(',') + ',created_at,updated_at';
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
function validSeo(body) {
    return body && Object.keys(body).length === seoFields.length && Object.keys(body).every(key => seoFields.includes(key)) &&
        paths.has(body.page_path) && validText(body.seo_title, 200, true) &&
        validText(body.meta_description, 2000, true) && validText(body.og_title, 200, false) &&
        validText(body.og_description, 2000, false) && validText(body.og_image, 2048, false) &&
        validImage(body.og_image) && ['index, follow', 'noindex, follow', 'index, nofollow', 'noindex, nofollow'].includes(body.robots_directive) &&
        ['summary', 'summary_large_image'].includes(body.twitter_card) && typeof body.published === 'boolean';
}

module.exports = async function homepageStats(req, res) {
    const url = new URL(req.url, 'http://localhost');
    const seoMode = url.searchParams.get('seo') === '1';
    const method = req.method === 'OPTIONS' ? req.headers['access-control-request-method'] : req.method;
    const allowed = seoMode ? ['GET', 'PUT'] : ['GET', 'PUT', 'DELETE'];
    if (!allowed.includes(method)) {
        res.setHeader('Allow', allowed.join(', ') + ', OPTIONS');
        respond(res, 405, { error: 'Method not allowed.' });
        return;
    }
    if (!prepare(req, res, method)) return;
    try {
        const admin = method === 'PUT' || url.searchParams.get('admin') === '1';
        if (admin && !await authenticateAdmin(req)) {
            respond(res, 401, { error: 'Admin authentication required.' });
            return;
        }
        if (seoMode) {
            const table = createBackendClient().from('seo_pages');
            if (method === 'GET') {
                let query = table.select(seoSelection);
                if (!admin) query = query.eq('published', true);
                const { data, error } = await query;
                if (error) throw error;
                if (admin) respond(res, 200, data);
                else respondPublic(req, res, data);
                return;
            }
            let body;
            try { body = await readJson(req, 16384); }
            catch (error) { respond(res, error.status || 400, { error: error.message }); return; }
            if (!validSeo(body)) { respond(res, 400, { error: 'Invalid SEO settings.' }); return; }
            const { data, error } = await table
                .upsert({ ...body, updated_at: new Date().toISOString() }, { onConflict: 'page_path' })
                .select(seoSelection).single();
            if (error) throw error;
            respond(res, 200, data);
            return;
        }
        let rows;
        if (method === 'PUT') {
            let body;
            try {
                body = await readJson(req);
            } catch (error) {
                respond(res, error.status || 400, { error: error.status ? error.message : 'Invalid request body.' });
                return;
            }
            if (Object.keys(body).some(key => key !== 'stats') || !Array.isArray(body.stats) || body.stats.length !== 4 ||
                body.stats.some((item, index) => !item || typeof item !== 'object' || Array.isArray(item) ||
                    Object.keys(item).some(key => !['position', 'value', 'label'].includes(key)) ||
                    item.position !== index + 1 || typeof item.value !== 'string' ||
                    !item.value.trim() || item.value.trim().length > 120 ||
                    typeof item.label !== 'string' || !item.label.trim() || item.label.trim().length > 120)) {
                respond(res, 400, { error: 'Provide four ordered statistics with non-empty values and labels (maximum 120 characters each).' });
                return;
            }
            const updatedAt = new Date().toISOString();
            rows = body.stats.map(item => ({
                position: item.position, value: item.value.trim(), label: item.label.trim(), updated_at: updatedAt
            }));
        }
        const table = createBackendClient().from('homepage_stats');
        if (method === 'GET') {
            const { data, error } = await table.select('position,value,label,updated_at').order('position');
            if (error) throw error;
            respondPublic(req, res, data);
        } else if (method === 'PUT') {
            const { data, error } = await table.upsert(rows, { onConflict: 'position' }).select('position,value,label,updated_at').order('position');
            if (error) throw error;
            respond(res, 200, data);
        } else {
            const { error } = await table.delete().in('position', [1, 2, 3, 4]);
            if (error) throw error;
            respond(res, 200, { success: true });
        }
    } catch (error) {
        console.error(seoMode ? '[seo-pages] Database or session service unavailable.' :
            '[homepage-stats] Database or session service unavailable.');
        respond(res, 503, { error: seoMode ? 'SEO settings are temporarily unavailable.' :
            'Website statistics are temporarily unavailable.' });
    }
};
module.exports.validSeo = validSeo;
