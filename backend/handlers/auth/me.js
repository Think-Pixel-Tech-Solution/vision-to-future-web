'use strict';

const { respond, prepare } = require('../../middleware/auth-http');
const { authenticateAdmin } = require('../../middleware/admin-auth');

module.exports = async function me(req, res) {
    if (!prepare(req, res, 'GET')) return;
    try {
        const admin = await authenticateAdmin(req);
        if (!admin) {
            respond(res, 401, { authenticated: false });
            return;
        }
        respond(res, 200, { authenticated: true, username: admin.username });
    } catch (error) {
        console.error('[auth/me] Session service unavailable.');
        respond(res, 503, { error: 'Authentication is temporarily unavailable.' });
    }
};
