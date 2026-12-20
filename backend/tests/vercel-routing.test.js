'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const api = require('../api');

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
    assert.deepEqual(functions, ['index.js']);
    const config = JSON.parse(fs.readFileSync(path.join(__dirname, '../vercel.json'), 'utf8'));
    assert.deepEqual(config.builds, [{ src: 'api/index.js', use: '@vercel/node' }]);
    assert.deepEqual(config.routes, [
        {
            src: '^/api/(.*)$', dest: '/api/index.js',
            transforms: [{ type: 'request.path', op: 'set', args: '/api/$1' }]
        },
        { src: '^/(?:[^a].*|a(?:[^p].*)?|ap(?:[^i].*)?|api(?:[^/].*)?)?$', status: 404 }
    ]);
    assert.deepEqual(config.crons, [{ path: '/api/internal/media-cleanup', schedule: '0 2 * * *' }]);
});

test('the deployed dispatcher loads in a fresh Node process', () => {
    const result = spawnSync(process.execPath, ['-e', "require('./api')"], {
        cwd: path.join(__dirname, '..'),
        encoding: 'utf8'
    });
    assert.equal(result.status, 0, result.stderr);
});

test('the catch-all API route rejects unknown endpoints', async () => {
    const res = response();
    await api({ url: '/api/invalid', method: 'GET' }, res);
    assert.equal(res.statusCode, 404);
    assert.deepEqual(JSON.parse(res.body), { error: 'Not found.' });
});

test('the configured transform preserves each API path for the dispatcher', async () => {
    const previousOrigin = process.env.ALLOWED_ORIGIN;
    process.env.ALLOWED_ORIGIN = 'https://example.test';
    try {
        const config = JSON.parse(fs.readFileSync(path.join(__dirname, '../vercel.json'), 'utf8'));
        const route = config.routes[0];
        const pattern = new RegExp(route.src);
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
            const match = pattern.exec(pathname);
            assert.ok(match, pathname);
            const transformed = route.transforms[0].args.replace('$1', match[1]);
            assert.equal(transformed, pathname);
            const res = response();
            await api({ url: transformed + '?public=1', method: 'OPTIONS',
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

test('fallback blocks non-API paths without changing API response statuses', async () => {
    const config = JSON.parse(fs.readFileSync(path.join(__dirname, '../vercel.json'), 'utf8'));
    const pattern = new RegExp(config.routes[0].src);
    const fallback = new RegExp(config.routes[1].src);
    for (const pathname of ['/', '/a', '/ap', '/api', '/apiary', '/handlers/auth/login.js',
        '/middleware/admin-auth.js', '/routes/auth/[action].js', '/.env']) {
        assert.equal(pattern.test(pathname), false, pathname);
        assert.match(pathname, fallback);
    }
    for (const pathname of ['/api/', '/api/index.js', '/api/auth/login', '/api/pricing-packages',
        '/api/homepage-stats', '/api/internal/media-cleanup', '/api/unknown/nested']) {
        assert.match(pathname, pattern);
        assert.doesNotMatch(pathname, fallback);
    }
    const res = response();
    await api({ url: '/api/unknown/nested?public=1', method: 'GET' }, res);
    assert.equal(res.statusCode, 404);
    assert.deepEqual(JSON.parse(res.body), { error: 'Not found.' });
});
