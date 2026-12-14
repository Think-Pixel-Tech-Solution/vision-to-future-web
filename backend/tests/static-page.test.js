'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const handler = require('../../frontend/api/static-page');
test('static renderer applies published SEO settings without duplicate tags', async t => {
    const originalFetch = global.fetch;
    let rows = [{ page_path: '/about', published: true, seo_title: 'New & title',
        meta_description: 'New description', robots_directive: 'noindex, follow', og_title: '', og_description: '',
        og_image: '', twitter_card: 'summary' }];
    global.fetch = async (url, options) => {
        assert.equal(url, 'https://api.vfassociates.com/api/homepage-stats?seo=1&public=1');
        assert.ok(options.signal);
        return { ok: true, json: async () => rows };
    };
    t.after(() => { global.fetch = originalFetch; });
    const server = http.createServer(handler);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => new Promise(resolve => server.close(resolve)));
    const request = (query, method = 'GET') => originalFetch('http://127.0.0.1:' + server.address().port + '/api/static-page' + query, { method });
    const response = await request('?seo_page=%2Fabout');
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, /<title>New &amp; title<\/title>/);
    assert.match(html, /<meta name="robots" content="noindex, follow">/);
    assert.equal([...html.matchAll(/<meta name="description"/g)].length, 1);
    assert.match(html, /href="https:\/\/vfassociates\.com\/about"/);
    rows = [];
    assert.match(await (await request('?seo_page=%2Fabout')).text(), /<title>About Vision To Future/);
    assert.equal((await request('?seo_page=%2Fadmin')).status, 404);
    assert.equal((await request('?seo_page=%2Fservices')).status, 404);
    assert.equal((await request('?seo_page=%2Fabout', 'HEAD')).status, 200);
    assert.equal((await request('?seo_page=%2Fabout', 'POST')).status, 405);
});
