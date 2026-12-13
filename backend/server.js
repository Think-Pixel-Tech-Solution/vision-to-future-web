'use strict';

const http = require('node:http');
const handleEnquiry = require('./api/enquiries');
const routes = {
    '/api/enquiries': handleEnquiry,
    '/api/auth/login': require('./api/auth/[action]'),
    '/api/auth/logout': require('./api/auth/[action]'),
    '/api/auth/me': require('./api/auth/[action]'),
    '/api/pricing-packages': require('./api/pricing-packages'),
    '/api/homepage-stats': require('./api/homepage-stats'),
    '/api/team': require('./api/team'),
    '/api/projects': require('./api/projects'),
    '/api/project-publications': require('./api/project-publications'),
    '/api/seo-pages': require('./api/seo-pages'),
    '/api/blog-categories': require('./api/blog-categories'),
    '/api/blogs': require('./api/blogs'),
    '/api/blog-media': require('./api/blog-media'),
    '/api/team-image': require('./api/[image]'),
    '/api/project-image': require('./api/[image]'),
    '/api/internal/media-cleanup': require('./api/internal/media-cleanup')
};

const port = Number(process.env.PORT || 3000);

const server = http.createServer(function (req, res) {
    const pathname = new URL(req.url, 'http://localhost').pathname;

    const handler = Object.prototype.hasOwnProperty.call(routes, pathname) ? routes[pathname]
        : /^\/api\/pricing-packages\/[^/]+$/.test(pathname) ? require('./api/pricing-packages/[id]') : null;
    if (!handler) {
        res.statusCode = 404;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: 'Not found.' }));
        return;
    }

    handler(req, res).catch(function () {
        if (res.headersSent) {
            res.destroy();
            return;
        }
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify({ error: pathname === '/api/enquiries'
            ? 'We could not send your enquiry right now. Please try again later.'
            : 'The service is temporarily unavailable.' }));
    });
});

server.listen(port, function () {
    console.log('Enquiry API listening on http://localhost:' + port);
});
