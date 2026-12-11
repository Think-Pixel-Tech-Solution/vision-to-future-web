'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { hashPassword } = require('../services/authentication/password-service');
const supabase = require('../services/supabase/client');

test('production login uses shared rate limit and fails closed on store errors', async t => {
    const saved = {};
    for (const key of ['NODE_ENV', 'VERCEL', 'ALLOWED_ORIGIN', 'ADMIN_USERNAME', 'ADMIN_PASSWORD_HASH']) {
        saved[key] = process.env[key];
    }
    const previousClient = supabase.createBackendClient;
    t.after(() => {
        supabase.createBackendClient = previousClient;
        for (const key of Object.keys(saved)) {
            if (saved[key] === undefined) delete process.env[key];
            else process.env[key] = saved[key];
        }
    });

    process.env.NODE_ENV = 'production';
    process.env.VERCEL = '1';
    process.env.ALLOWED_ORIGIN = 'https://example.test';
    process.env.ADMIN_USERNAME = 'admin';
    process.env.ADMIN_PASSWORD_HASH = await hashPassword('a-test-password-long-enough');
    let attempts = 0;
    let fail = false;
    let lastKey;
    supabase.createBackendClient = () => ({
        rpc: async (name, args) => {
            assert.equal(name, 'admin_login_retry_after');
            lastKey = args.p_key;
            if (fail) return { error: { message: 'unavailable' } };
            attempts++;
            return { data: attempts > 10 ? 600 : 0 };
        }
    });

    const login = require('../handlers/auth/login');
    const server = http.createServer((req, res) => {
        req.headers['x-vercel-forwarded-for'] = '203.0.113.1';
        login(req, res);
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());
    const url = 'http://127.0.0.1:' + server.address().port;
    const post = () => fetch(url, {
        method: 'POST',
        headers: { Origin: process.env.ALLOWED_ORIGIN, 'X-VTF-CSRF': '1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'admin', password: 'wrong-password' })
    });
    for (let i = 0; i < 10; i++) assert.equal((await post()).status, 401);
    const blocked = await post();
    assert.equal(blocked.status, 429);
    assert.equal(blocked.headers.get('retry-after'), '600');
    assert.match(lastKey, /^[0-9a-f]{64}$/);
    assert.notEqual(lastKey, '203.0.113.1');
    fail = true;
    const unavailable = await post();
    assert.equal(unavailable.status, 503);
    assert.equal(unavailable.headers.get('set-cookie'), null);
});

test('production limiter rejects missing or invalid trusted client addresses', async () => {
    const limiter = require('../services/authentication/rate-limit-service');
    const previous = process.env.VERCEL;
    process.env.VERCEL = '1';
    try {
        await assert.rejects(limiter.retryAfter({ headers: {} }), /Cannot identify/);
        await assert.rejects(limiter.retryAfter({ headers: { 'x-vercel-forwarded-for': 'bad,address' } }), /Cannot identify/);
    } finally {
        if (previous === undefined) delete process.env.VERCEL;
        else process.env.VERCEL = previous;
    }
});
