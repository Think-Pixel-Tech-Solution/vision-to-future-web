'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const client = require('../services/supabase/client');
const auth = require('../middleware/admin-auth');
let rows = [];
client.createBackendClient = () => ({
    from: name => {
        assert.equal(name, 'seo_pages');
        return {
            select: () => ({ eq: async () => ({ data: rows.filter(row => row.published) }), then: resolve => resolve({ data: rows }) }),
            upsert: row => ({ select: () => ({ single: async () => {
                rows = rows.filter(item => item.page_path !== row.page_path).concat(row);
                return { data: row };
            } }) })
        };
    }
});
auth.authenticateAdmin = async req => req.headers.cookie === 'valid-session' ? { username: 'admin' } : null;
const handler = require('../routes/homepage-stats');
test('SEO settings enforce authentication, CSRF, safe fields and publication', async t => {
    const previous = process.env.ALLOWED_ORIGIN;
    process.env.ALLOWED_ORIGIN = 'http://localhost:5500';
    t.after(() => { if (previous === undefined) delete process.env.ALLOWED_ORIGIN; else process.env.ALLOWED_ORIGIN = previous; });
    const server = http.createServer(handler);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => new Promise(resolve => server.close(resolve)));
    const url = 'http://127.0.0.1:' + server.address().port + '/api/homepage-stats?seo=1';
    const headers = { origin: 'http://localhost:5500', 'x-vtf-csrf': '1', cookie: 'valid-session', 'content-type': 'application/json' };
    const body = { page_path: '/about', seo_title: 'About', meta_description: 'Description', robots_directive: 'index, follow',
        og_title: '', og_description: '', og_image: '', twitter_card: 'summary', published: false };
    const put = (value, extra = {}) => fetch(url, { method: 'PUT', headers: { ...headers, ...extra }, body: JSON.stringify(value) });
    assert.equal((await put(body, { cookie: '' })).status, 401);
    assert.equal((await put(body, { 'x-vtf-csrf': '' })).status, 403);
    assert.equal((await put(body, { origin: 'https://evil.example' })).status, 403);
    for (const changes of [{ page_path: '/admin' }, { seo_title: '<script>' }, { og_image: 'javascript:alert(1)' },
        { robots_directive: 'index, all' }, { extra: 'unexpected' }]) {
        assert.equal((await put({ ...body, ...changes })).status, 400);
    }
    assert.equal((await put(body)).status, 200);
    assert.deepEqual(await (await fetch(url + '&public=1')).json(), []);
    assert.equal((await fetch(url + '&admin=1')).status, 401);
    assert.equal((await put({ ...body, published: true })).status, 200);
    assert.equal((await (await fetch(url + '&public=1')).json())[0].page_path, '/about');
});
