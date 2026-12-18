'use strict';

const http = require('node:http');
const api = require('./api/[...path]');

const port = Number(process.env.PORT || 3000);

const server = http.createServer(function (req, res) {
    const pathname = new URL(req.url, 'http://localhost').pathname;

    api(req, res).catch(function () {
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
