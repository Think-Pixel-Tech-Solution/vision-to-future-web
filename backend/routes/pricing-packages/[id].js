'use strict';

const { handle } = require('../../services/pricing/handler');
module.exports = (req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    const id = req.query && req.query.id || pathname.slice('/api/pricing-packages/'.length);
    return handle(req, res, id);
};
