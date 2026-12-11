'use strict';

const { createBackendClient } = require('../supabase/client');
const { authenticateAdmin } = require('../../middleware/admin-auth');
const { prepare, respond, respondPublic, readJson } = require('../../middleware/auth-http');

const IDS = ['basic', 'modern', 'premium'];
const COLUMNS = 'id,name,price,specs,updated_at';

function validate(body, isCreate) {
    const allowed = isCreate ? ['id', 'name', 'price', 'specs'] : ['name', 'price', 'specs'];
    if (Object.keys(body).some(key => !allowed.includes(key))) return null;
    if (isCreate && !IDS.includes(body.id)) return null;
    if (typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 160) return null;
    if (typeof body.price !== 'number' || !Number.isSafeInteger(body.price) || body.price < 0 || body.price > 999999999999) return null;
    if (!Array.isArray(body.specs) || body.specs.length < 1 || body.specs.length > 50 ||
        body.specs.some(spec => typeof spec !== 'string' || !spec.trim() || spec.trim().length > 500)) return null;
    const value = { name: body.name.trim(), price: body.price, specs: body.specs.map(spec => spec.trim()) };
    if (isCreate) value.id = body.id;
    return value;
}

async function handle(req, res, id) {
    const method = req.method === 'OPTIONS' ? req.headers['access-control-request-method'] : req.method;
    const methods = id === null ? ['GET', 'POST'] : ['PUT', 'DELETE'];
    if (!methods.includes(method)) {
        res.setHeader('Allow', methods.join(', ') + ', OPTIONS');
        respond(res, 405, { error: 'Method not allowed.' });
        return;
    }
    if (!prepare(req, res, method)) return;
    if (id !== null && !IDS.includes(id)) {
        respond(res, 404, { error: 'Pricing package not found.' });
        return;
    }
    try {
        if (method !== 'GET' && !await authenticateAdmin(req)) {
            respond(res, 401, { error: 'Admin authentication required.' });
            return;
        }
        let value;
        if (method === 'POST' || method === 'PUT') {
            let body;
            try {
                body = await readJson(req);
            } catch (error) {
                respond(res, error.status || 400, { error: error.status ? error.message : 'Invalid request body.' });
                return;
            }
            value = validate(body, method === 'POST');
            if (!value) {
                respond(res, 400, { error: 'Provide a valid package ID, name, whole-number price and non-empty specifications.' });
                return;
            }
        }
        const db = createBackendClient().from('pricing_packages');
        if (method === 'GET') {
            const { data, error } = await db.select(COLUMNS);
            if (error) throw error;
            data.sort((a, b) => IDS.indexOf(a.id) - IDS.indexOf(b.id) || a.id.localeCompare(b.id));
            respondPublic(req, res, data);
            return;
        }
        if (method === 'POST') {
            const { data, error } = await db.insert({ ...value, updated_at: new Date().toISOString() }).select(COLUMNS).single();
            if (error && error.code === '23505') {
                respond(res, 409, { error: 'A pricing package with this ID already exists.' });
                return;
            }
            if (error) throw error;
            respond(res, 201, data);
            return;
        }
        if (method === 'PUT') {
            const { data, error } = await db.update({ ...value, updated_at: new Date().toISOString() })
                .eq('id', id).select(COLUMNS).maybeSingle();
            if (error) throw error;
            if (!data) {
                respond(res, 404, { error: 'Pricing package not found.' });
                return;
            }
            respond(res, 200, data);
            return;
        }
        const { data, error } = await db.delete().eq('id', id).select('id').maybeSingle();
        if (error) throw error;
        if (!data) {
            respond(res, 404, { error: 'Pricing package not found.' });
            return;
        }
        respond(res, 200, { success: true });
    } catch (error) {
        console.error('[pricing-packages] Database or session service unavailable.');
        respond(res, 503, { error: 'Pricing service is temporarily unavailable.' });
    }
}

module.exports = { handle };
