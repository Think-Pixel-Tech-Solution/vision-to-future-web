'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const auth = require('../api/auth/[action]');
const image = require('../api/[image]');

function response() {
    return {
        statusCode: 200,
        headers: {},
        setHeader(name, value) { this.headers[name] = value; },
        end(value) { this.body = value; }
    };
}

test('consolidated routes reject unknown actions and image endpoints', () => {
    for (const [handler, query] of [
        [auth, { action: '__proto__' }],
        [auth, { action: 'invalid' }],
        [image, { image: '__proto__' }],
        [image, { image: 'invalid' }]
    ]) {
        const res = response();
        handler({ url: '/api/invalid', query }, res);
        assert.equal(res.statusCode, 404);
        assert.deepEqual(JSON.parse(res.body), { error: 'Not found.' });
    }
});

test('Vercel route parameters dispatch to the correct handlers', async () => {
    const previousOrigin = process.env.ALLOWED_ORIGIN;
    process.env.ALLOWED_ORIGIN = 'https://example.test';
    try {
        for (const [handler, query] of [
            [auth, { action: 'login' }],
            [auth, { action: 'logout' }],
            [auth, { action: 'me' }],
            [image, { image: 'team-image' }],
            [image, { image: 'project-image' }]
        ]) {
            const res = response();
            await handler({ url: '/api/placeholder', query, method: 'OPTIONS',
                headers: { 'access-control-request-method': 'POST' } }, res);
            assert.equal(res.statusCode, 403);
        }
    } finally {
        if (previousOrigin === undefined) delete process.env.ALLOWED_ORIGIN;
        else process.env.ALLOWED_ORIGIN = previousOrigin;
    }
});
