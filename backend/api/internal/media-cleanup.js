'use strict';

const crypto = require('node:crypto');
const { prepare, respond } = require('../../middleware/auth-http');
const { authenticateAdmin } = require('../../middleware/admin-auth');
const { runCleanup } = require('../../services/cloudflare/media-cleanup');

function validSecret(header) {
    const secret = process.env.CRON_SECRET;
    if (!secret) return false;
    const supplied = Buffer.from(String(header || ''));
    const expected = Buffer.from('Bearer ' + secret);
    return supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected);
}

module.exports = async function mediaCleanup(req, res) {
    const method = req.method === 'OPTIONS' ? req.headers['access-control-request-method'] : req.method;
    if (!['GET', 'POST'].includes(method)) {
        res.setHeader('Allow', 'GET, POST, OPTIONS');
        return respond(res, 405, { error: 'Method not allowed.' });
    }
    if (method === 'POST' || req.method === 'OPTIONS') {
        if (!prepare(req, res, 'POST')) return;
    }
    try {
        if (method === 'GET') {
            if (!validSecret(req.headers.authorization)) return respond(res, 401, { error: 'Unauthorized.' });
        } else if (!await authenticateAdmin(req)) {
            return respond(res, 401, { error: 'Admin authentication required.' });
        }
        const result = await runCleanup();
        if (method === 'GET') delete result.legacyUrls;
        return respond(res, 200, result);
    } catch (error) {
        console.error('[media-cleanup] Cleanup service unavailable.');
        return respond(res, 503, { error: 'Media cleanup is temporarily unavailable.' });
    }
};
