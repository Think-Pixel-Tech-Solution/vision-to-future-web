'use strict';

const { respond, prepare, readJson } = require('../../middleware/auth-http');
const { verifyPassword, equalUsername } = require('../../services/authentication/password-service');
const sessions = require('../../services/authentication/session-service');
const { sessionToken, cookie } = require('../../middleware/admin-auth');
const sharedRateLimit = require('../../services/authentication/rate-limit-service');

const attempts = new Map();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;

function rateLimited(req) {
    const now = Date.now();
    for (const [key, value] of attempts) {
        if (value.reset <= now) attempts.delete(key);
    }
    const address = req.socket && req.socket.remoteAddress || 'unknown';
    if (!attempts.has(address) && attempts.size >= 10000) return true;
    const entry = attempts.get(address) || { count: 0, reset: now + WINDOW_MS };
    entry.count += 1;
    attempts.set(address, entry);
    return entry.count > MAX_ATTEMPTS;
}

module.exports = async function login(req, res) {
    if (!prepare(req, res, 'POST')) return;
    let retryAfter;
    try {
        retryAfter = process.env.NODE_ENV === 'production'
            ? await sharedRateLimit.retryAfter(req)
            : rateLimited(req) ? WINDOW_MS / 1000 : 0;
    } catch (error) {
        console.error('[auth/login] Login rate limit unavailable.');
        respond(res, 503, { error: 'Authentication is temporarily unavailable.' });
        return;
    }
    if (retryAfter) {
        res.setHeader('Retry-After', String(retryAfter));
        respond(res, 429, { error: 'Too many login attempts. Please try again later.' });
        return;
    }
    let body;
    try {
        body = await readJson(req);
    } catch (error) {
        respond(res, error.status || 400, { error: error.status ? error.message : 'Invalid request body.' });
        return;
    }
    if (typeof body.username !== 'string' || !body.username.trim() || typeof body.password !== 'string' || !body.password) {
        respond(res, 400, { error: 'Username and password are required.' });
        return;
    }
    if (Buffer.byteLength(body.username, 'utf8') > 256 || Buffer.byteLength(body.password, 'utf8') > 1024) {
        respond(res, 400, { error: 'Invalid login input.' });
        return;
    }
    try {
        const username = process.env.ADMIN_USERNAME;
        const hash = process.env.ADMIN_PASSWORD_HASH;
        const hours = Number(process.env.SESSION_DURATION_HOURS || 24);
        if (!username || !hash || !Number.isFinite(hours) || hours <= 0 || hours > 720) {
            throw new Error('Admin authentication configuration is incomplete.');
        }
        const passwordValid = await verifyPassword(body.password, hash);
        const usernameValid = equalUsername(body.username.trim(), username);
        if (!passwordValid || !usernameValid) {
            respond(res, 401, { error: 'Invalid username or password.' });
            return;
        }
        const oldToken = sessionToken(req);
        if (oldToken) await sessions.revokeSession(oldToken);
        const duration = Math.floor(hours * 3600);
        if (duration < 1) throw new Error('Invalid session duration.');
        const token = await sessions.createSession(username, duration);
        res.setHeader('Set-Cookie', cookie(token, duration));
        respond(res, 200, { authenticated: true, username: username });
    } catch (error) {
        console.error('[auth/login] Authentication service unavailable.');
        respond(res, 503, { error: 'Authentication is temporarily unavailable.' });
    }
};
