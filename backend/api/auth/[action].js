'use strict';

const handlers = {
    login: require('../../handlers/auth/login'),
    logout: require('../../handlers/auth/logout'),
    me: require('../../handlers/auth/me')
};

module.exports = function auth(req, res) {
    const action = req.query && req.query.action
        || new URL(req.url, 'http://localhost').pathname.split('/').pop();
    if (!Object.prototype.hasOwnProperty.call(handlers, action)) {
        res.statusCode = 404;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        return res.end(JSON.stringify({ error: 'Not found.' }));
    }
    return handlers[action](req, res);
};
