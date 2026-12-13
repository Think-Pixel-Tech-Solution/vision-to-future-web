'use strict';

function validateOrigin(origin, env = process.env) {
    const origins = env.ALLOWED_ORIGIN
        ? env.ALLOWED_ORIGIN.split(',').map(value => value.trim()).filter(Boolean)
        : env.FRONTEND_URL ? [env.FRONTEND_URL] : [];
    return {
        configured: origins.length > 0,
        matched: origin && origins.includes(origin) ? origin : null
    };
}

module.exports = { validateOrigin };
