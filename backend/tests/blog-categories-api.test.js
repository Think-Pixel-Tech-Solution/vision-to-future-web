'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const client = require('../services/supabase/client');
const auth = require('../middleware/admin-auth');

let snapshot;
client.createBackendClient = () => ({
    rpc: async (name, args) => {
        if (name === 'blog_category_snapshot') return { data: snapshot };
        assert.equal(name, 'blog_category_change');
        if (args.p_version !== snapshot.version) return { error: { code: '40001' } };
        if (args.p_name === 'Duplicate') return { error: { code: '23505' } };
        snapshot = { version: 'b'.repeat(32), categories: [{ id: '00000000-0000-4000-8000-000000000001', name: args.p_name }] };
        return { data: snapshot };
    }
});
auth.authenticateAdmin = async req => req.headers.cookie === 'valid-session' ? { username: 'admin' } : null;
const handler = require('../routes/blog-categories');

test('category API protects writes and handles invalid or stale changes', async t => {
    process.env.ALLOWED_ORIGIN = 'http://localhost:5500';
    snapshot = { version: 'a'.repeat(32), categories: [{ id: 'existing', name: 'News', legacy_id: 'private' }] };
    const server = http.createServer((req, res) => handler(req, res).catch(() => { res.statusCode = 500; res.end(); }));
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());
    const base = 'http://127.0.0.1:' + server.address().port;
    const headers = { origin: process.env.ALLOWED_ORIGIN, cookie: 'valid-session', 'x-vtf-csrf': '1' };
    async function request(url, options) {
        const r = await fetch(base + url, options);
        return { status: r.status, body: await r.json() };
    }
    assert.deepEqual((await request('/api/blog-categories')).body, [{ id: 'existing', name: 'News' }]);
    assert.equal((await request('/api/blog-categories?admin=1')).status, 401);
    assert.equal((await request('/api/blog-categories?admin=1', { headers })).body.version, snapshot.version);
    const post = (body, extra = {}) => request('/api/blog-categories', {
        method: 'POST', headers: { ...headers, 'content-type': 'application/json', ...extra }, body: JSON.stringify(body)
    });
    const body = { action: 'create', id: null, name: 'Articles', version: snapshot.version };
    assert.equal((await post(body, { cookie: '' })).status, 401);
    assert.equal((await post(body, { 'x-vtf-csrf': '' })).status, 403);
    assert.equal((await post({ ...body, name: '' })).status, 400);
    assert.equal((await post({ ...body, version: 'c'.repeat(32) })).status, 409);
    assert.equal((await post({ ...body, name: 'Duplicate' })).status, 409);
    assert.equal((await post(body)).body.categories[0].name, 'Articles');
});
