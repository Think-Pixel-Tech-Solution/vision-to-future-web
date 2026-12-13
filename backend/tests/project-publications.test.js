'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const client = require('../services/supabase/client');
const auth = require('../middleware/admin-auth');
const id = '11111111-1111-4111-8111-111111111111';
let rows = [];
client.createBackendClient = () => ({
    from: name => {
        assert.equal(name, 'project_publications');
        return {
            select: () => ({
                eq: async () => ({ data: rows.filter(row => row.published) }),
                then: resolve => resolve({ data: rows })
            }),
            upsert: row => ({
                select: () => ({
                    single: async () => {
                        if (rows.some(existing => existing.slug === row.slug && existing.project_id !== row.project_id))
                            return { error: { code: '23505' } };
                        rows = rows.filter(existing => existing.project_id !== row.project_id).concat(row);
                        return { data: row };
                    }
                })
            })
        };
    }
});
auth.authenticateAdmin = async req => req.headers.cookie === 'valid-session' ? { username: 'admin' } : null;
const handler = require('../api/project-publications');

test('publication settings require admin, allowed origin and CSRF while public reads exclude drafts', async t => {
    const previousOrigin = process.env.ALLOWED_ORIGIN;
    process.env.ALLOWED_ORIGIN = 'http://localhost:5500';
    t.after(() => { if (previousOrigin === undefined) delete process.env.ALLOWED_ORIGIN; else process.env.ALLOWED_ORIGIN = previousOrigin; });
    const server = http.createServer(handler);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => new Promise(resolve => server.close(resolve)));
    const url = 'http://127.0.0.1:' + server.address().port + '/api/project-publications';
    const headers = { origin: 'http://localhost:5500', 'x-vtf-csrf': '1', cookie: 'valid-session', 'content-type': 'application/json' };
    const body = { project_id: id, slug: 'example-house', published: false, seo_title: '', seo_description: '' };
    const put = (data, override = {}) => fetch(url, { method: 'PUT', headers: { ...headers, ...override }, body: JSON.stringify(data) });
    assert.equal((await put(body, { cookie: '' })).status, 401);
    assert.equal((await put(body, { 'x-vtf-csrf': '' })).status, 403);
    assert.equal((await put(body, { origin: 'https://unknown.example' })).status, 403);
    assert.equal((await put({ ...body, slug: '../admin' })).status, 400);
    assert.equal((await put({ ...body, extra: true })).status, 400);
    assert.equal((await put(body)).status, 200);
    assert.deepEqual(await (await fetch(url + '?public=1')).json(), []);
    assert.equal((await fetch(url + '?admin=1')).status, 401);
    assert.equal((await put({ ...body, published: true })).status, 200);
    assert.equal((await (await fetch(url + '?public=1')).json())[0].slug, 'example-house');
    assert.equal((await put({ ...body, project_id: '22222222-2222-4222-8222-222222222222' })).status, 409);
});
