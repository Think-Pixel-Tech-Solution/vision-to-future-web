'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const api = require('../api/[...path]');

function response() {
    return {
        statusCode: 200,
        headers: {},
        setHeader(name, value) { this.headers[name] = value; },
        end(value) { this.body = value; }
    };
}

test('backend deploys a single Vercel API function', () => {
    const functions = fs.readdirSync(path.join(__dirname, '../api'));
    assert.deepEqual(functions, ['[...path].js']);
});

test('the catch-all API route rejects unknown endpoints', async () => {
    const res = response();
    await api({ url: '/api/invalid', method: 'GET' }, res);
    assert.equal(res.statusCode, 404);
    assert.deepEqual(JSON.parse(res.body), { error: 'Not found.' });
});

test('the catch-all dispatches every backend endpoint by URL path', async () => {
    const previousOrigin = process.env.ALLOWED_ORIGIN;
    process.env.ALLOWED_ORIGIN = 'https://example.test';
    try {
        for (const pathname of [
            '/api/enquiries',
            '/api/auth/login',
            '/api/auth/logout',
            '/api/auth/me',
            '/api/pricing-packages',
            '/api/pricing-packages/sample',
            '/api/homepage-stats',
            '/api/team',
            '/api/projects',
            '/api/blog-categories',
            '/api/blogs',
            '/api/blog-media',
            '/api/team-image',
            '/api/project-image',
            '/api/internal/media-cleanup'
        ]) {
            const res = response();
            await api({ url: pathname, method: 'OPTIONS',
                headers: { 'access-control-request-method': 'POST' } }, res);
            assert.notEqual(res.statusCode, 404, pathname);
            if (['/api/auth/login', '/api/auth/logout', '/api/auth/me', '/api/team-image',
                '/api/project-image'].includes(pathname)) assert.equal(res.statusCode, 403, pathname);
        }
    } finally {
        if (previousOrigin === undefined) delete process.env.ALLOWED_ORIGIN;
        else process.env.ALLOWED_ORIGIN = previousOrigin;
    }
});
