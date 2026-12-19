'use strict';

const routes = {
    '/api/enquiries': require('../routes/enquiries'),
    '/api/auth/login': require('../routes/auth/[action]'),
    '/api/auth/logout': require('../routes/auth/[action]'),
    '/api/auth/me': require('../routes/auth/[action]'),
    '/api/pricing-packages': require('../routes/pricing-packages'),
    '/api/homepage-stats': require('../routes/homepage-stats'),
    '/api/team': require('../routes/team'),
    '/api/projects': require('../routes/projects'),
    '/api/blog-categories': require('../routes/blog-categories'),
    '/api/blogs': require('../routes/blogs'),
    '/api/blog-media': require('../routes/blog-media'),
    '/api/team-image': require('../routes/[image]'),
    '/api/project-image': require('../routes/[image]'),
    '/api/internal/media-cleanup': require('../routes/internal/media-cleanup'),
    '/api/career-applications': require('../routes/career-applications')
};
const pricingPackage = require('../routes/pricing-packages/[id]');

function notFound(res) {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'Not found.' }));
}

module.exports = async function api(req, res) {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    const handler = Object.prototype.hasOwnProperty.call(routes, pathname) ? routes[pathname]
        : /^\/api\/pricing-packages\/[^/]+$/.test(pathname) ? pricingPackage : null;
    if (!handler) return notFound(res);
    return handler(req, res);
};
