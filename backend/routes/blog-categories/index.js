'use strict';
const { createBackendClient } = require('../../services/supabase/client');
const { authenticateAdmin } = require('../../middleware/admin-auth');
const { prepare, respond, respondPublic, readJson } = require('../../middleware/auth-http');
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

module.exports = async function blogCategories(req, res) {
    const method = req.method === 'OPTIONS' ? req.headers['access-control-request-method'] : req.method;
    if (!['GET', 'POST'].includes(method)) {
        res.setHeader('Allow', 'GET, POST, OPTIONS');
        return respond(res, 405, { error: 'Method not allowed.' });
    }
    if (!prepare(req, res, method)) return;
    try {
        const admin = method === 'POST' || new URL(req.url, 'http://localhost').searchParams.get('admin') === '1';
        if (admin && !await authenticateAdmin(req)) return respond(res, 401, { error: 'Admin authentication required.' });
        const db = createBackendClient();
        if (method === 'GET') {
            const { data, error } = await db.rpc('blog_category_snapshot');
            if (error) throw error;
            return admin ? respond(res, 200, data) : respondPublic(req, res, data.categories.map(c => ({ id: c.id, name: c.name })));
        }
        let body;
        try { body = await readJson(req); }
        catch (error) { return respond(res, error.status || 400, { error: error.message }); }
        if (Object.keys(body).some(k => !['action', 'id', 'name', 'version'].includes(k)) ||
            !['create', 'update', 'delete'].includes(body.action) ||
            typeof body.version !== 'string' || !/^[a-f0-9]{32}$/.test(body.version) ||
            (body.action === 'create' ? body.id !== null : typeof body.id !== 'string' || !uuid.test(body.id)) ||
            (body.action === 'delete' ? body.name !== null :
                typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 120)) {
            return respond(res, 400, { error: 'Invalid category change.' });
        }
        const { data, error } = await db.rpc('blog_category_change', {
            p_action: body.action, p_id: body.id, p_name: body.name, p_version: body.version
        });
        if (error && error.code === '40001') return respond(res, 409, { error: 'Categories changed elsewhere. Reload before saving.' });
        if (error && error.code === '23505') return respond(res, 409, { error: 'A category with this name already exists.' });
        if (error && ['22023', '22P02'].includes(error.code)) return respond(res, 400, { error: 'Invalid category change.' });
        if (error) throw error;
        return respond(res, 200, data);
    } catch (error) {
        console.error('[blog-categories] Database or session service unavailable.');
        return respond(res, 503, { error: 'Blog categories are temporarily unavailable.' });
    }
};
