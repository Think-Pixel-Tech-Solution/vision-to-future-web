'use strict';

const { createBackendClient } = require('../../services/supabase/client');
const { authenticateAdmin } = require('../../middleware/admin-auth');
const { prepare, respond, respondPublic, readJson } = require('../../middleware/auth-http');

module.exports = async function homepageStats(req, res) {
    const method = req.method === 'OPTIONS' ? req.headers['access-control-request-method'] : req.method;
    if (!['GET', 'PUT', 'DELETE'].includes(method)) {
        res.setHeader('Allow', 'GET, PUT, DELETE, OPTIONS');
        respond(res, 405, { error: 'Method not allowed.' });
        return;
    }
    if (!prepare(req, res, method)) return;
    try {
        if (method !== 'GET' && !await authenticateAdmin(req)) {
            respond(res, 401, { error: 'Admin authentication required.' });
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
        console.error('[homepage-stats] Database or session service unavailable.');
        respond(res, 503, { error: 'Website statistics are temporarily unavailable.' });
    }
};
