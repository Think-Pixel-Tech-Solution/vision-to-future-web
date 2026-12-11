'use strict';

const { respond, prepare } = require('../../middleware/auth-http');
const { sessionToken, cookie } = require('../../middleware/admin-auth');
const sessions = require('../../services/authentication/session-service');

module.exports = async function logout(req, res) {
    if (!prepare(req, res, 'POST')) return;
    res.setHeader('Set-Cookie', cookie('', 0));
    try {
        await sessions.revokeSession(sessionToken(req));
        respond(res, 200, { authenticated: false });
    } catch (error) {
        console.error('[auth/logout] Session revocation failed.');
        respond(res, 503, { error: 'Session revocation failed. The browser cookie has been cleared.' });
    }
};
