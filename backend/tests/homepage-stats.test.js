'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const client = require('../services/supabase/client');
const auth = require('../middleware/admin-auth');

let rows = [];
let fail = false;
let writes = 0;
client.createBackendClient = () => ({
    from: name => {
        assert.equal(name, 'homepage_stats');
        return {
            select: () => ({ order: async () => ({ data: rows.slice().sort((a, b) => a.position - b.position), error: fail ? {} : null }) }),
            upsert: next => {
                writes++;
                return { select: () => ({ order: async () => {
                    if (fail) return { error: {} };
                    rows = next;
                    return { data: rows, error: null };
                } }) };
            },
            delete: () => ({ in: async (column, ids) => {
                assert.equal(column, 'position');
                assert.deepEqual(ids, [1, 2, 3, 4]);
                writes++;
                if (fail) return { error: {} };
                rows = [];
                return { error: null };
            } })
        };
    }
});
auth.authenticateAdmin = async req => req.headers.cookie === 'valid-session' ? { username: 'admin' } : null;
const handler = require('../routes/homepage-stats');

test('homepage stats validate, authenticate and update atomically', async t => {
    process.env.ALLOWED_ORIGIN = 'http://localhost:5500';
    const server = http.createServer((req, res) => handler(req, res));
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());
    const url = 'http://127.0.0.1:' + server.address().port;
    const headers = { origin: process.env.ALLOWED_ORIGIN, 'x-vtf-csrf': '1', 'content-type': 'application/json', cookie: 'valid-session' };
    async function request(method, body, requestHeaders = headers) {
        const response = await fetch(url, { method, headers: requestHeaders, body: body === undefined ? undefined : JSON.stringify(body) });
        return { status: response.status, body: await response.json() };
    }
    assert.deepEqual((await request('GET')).body, []);
    const stats = [1, 2, 3, 4].map(position => ({ position, value: position + '+', label: 'Label ' + position }));
    assert.equal((await request('PUT', { stats }, { ...headers, cookie: '' })).status, 401);
    assert.equal((await request('DELETE', undefined, { ...headers, cookie: '' })).status, 401);
    assert.equal((await request('PUT', { stats }, { ...headers, origin: 'https://other.invalid' })).status, 403);
    assert.equal((await request('PUT', { stats }, { ...headers, 'x-vtf-csrf': '' })).status, 403);
    for (const bad of [
        { stats: stats.slice(0, 3) },
        { stats: stats.map((item, index) => index ? item : { ...item, value: ' ' }) },
        { stats: stats.map((item, index) => index ? item : { ...item, label: 'x'.repeat(121) }) },
        { stats: stats.map((item, index) => index ? item : { ...item, position: 2 }) },
        { stats, extra: true }
    ]) assert.equal((await request('PUT', bad)).status, 400);
    assert.equal(writes, 0);
    const saved = await request('PUT', { stats });
    assert.equal(saved.status, 200);
    assert.equal(writes, 1);
    assert.deepEqual(saved.body.map(x => x.position), [1, 2, 3, 4]);
    assert.ok(saved.body.every(x => x.updated_at));
    assert.equal((await request('GET')).body[0].value, '1+');
    fail = true;
    assert.equal((await request('PUT', { stats })).status, 503);
    assert.equal((await request('GET')).status, 503);
    assert.equal((await request('DELETE')).status, 503);
    fail = false;
    assert.equal((await request('DELETE')).status, 200);
    assert.deepEqual((await request('GET')).body, []);
});
