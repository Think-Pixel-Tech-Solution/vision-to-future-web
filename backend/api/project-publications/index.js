'use strict';

const { createBackendClient } = require('../../services/supabase/client');
const { authenticateAdmin } = require('../../middleware/admin-auth');
const { prepare, respond, respondPublic, readJson } = require('../../middleware/auth-http');
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function valid(value) {
    return value && typeof value === 'object' && !Array.isArray(value) &&
        Object.keys(value).every(key => ['project_id', 'slug', 'published', 'seo_title', 'seo_description'].includes(key)) &&
        typeof value.project_id === 'string' && uuid.test(value.project_id) &&
        typeof value.slug === 'string' && value.slug.length <= 200 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value.slug) &&
        typeof value.published === 'boolean' &&
        typeof value.seo_title === 'string' && value.seo_title.length <= 200 &&
        typeof value.seo_description === 'string' && value.seo_description.length <= 2000;
}

module.exports = async function projectPublications(req, res) {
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
            try { body = await readJson(req, 8192); }
            catch (error) { return respond(res, error.status || 400, { error: error.message }); }
            if (!valid(body)) return respond(res, 400, { error: 'Invalid project publication details.' });
            const { data, error } = await db.from('project_publications')
                .upsert({ ...body, updated_at: new Date().toISOString() }, { onConflict: 'project_id' })
                .select('project_id,slug,published,seo_title,seo_description,updated_at').single();
            if (error && error.code === '23505') return respond(res, 409, { error: 'This project URL is already in use.' });
            if (error && error.code === '23503') return respond(res, 400, { error: 'The project no longer exists.' });
            if (error) throw error;
            return respond(res, 200, data);
        }
        let query = db.from('project_publications').select('project_id,slug,published,seo_title,seo_description,updated_at');
        if (!admin) query = query.eq('published', true);
        const { data, error } = await query;
        if (error) throw error;
        return admin ? respond(res, 200, data) : respondPublic(req, res, data);
    } catch (error) {
        console.error('[project-publications] Database or session service unavailable.');
        return respond(res, 503, { error: 'Project publishing is temporarily unavailable.' });
    }
};

module.exports.valid = valid;
