'use strict';

const sessions = require('../services/authentication/session-service');
const COOKIE_NAME = 'vtf_admin_session';

function sessionToken(req) {
    const cookie = String(req.headers.cookie || '');
    const matches = cookie.split(';').map(part => part.trim())
        .filter(part => part.startsWith(COOKIE_NAME + '='));
    if (matches.length !== 1) return '';
    const token = matches[0].slice(COOKIE_NAME.length + 1);
    return sessions.validToken(token) ? token : '';
}

function cookie(token, maxAge) {
    return COOKIE_NAME + '=' + token + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + maxAge
        + (process.env.NODE_ENV === 'production' ? '; Secure' : '');
}

async function authenticateAdmin(req) {
    const token = sessionToken(req);
    return token ? sessions.findSession(token) : null;
}

module.exports = { authenticateAdmin, sessionToken, cookie };
