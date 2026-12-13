'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const handler = require('../../frontend/api/project-page');

test('project pages require explicit publication and render escaped content', async t => {
    const originalFetch = global.fetch;
    let publications = [{ project_id: 'one', slug: 'example-house', published: true, seo_title: 'Custom SEO', seo_description: 'Project description' },
        { project_id: 'two', slug: 'draft', published: false, seo_title: '', seo_description: '' }];
    let projects = [{ id: 'one', name: 'Example <House>', location: 'Madurai', description: '<script>bad</script>' }];
    global.fetch = async url => ({ ok: true, json: async () => url.includes('project-publications') ? publications : projects });
    t.after(() => { global.fetch = originalFetch; });
    const server = http.createServer(handler);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => new Promise(resolve => server.close(resolve)));
    const request = (query, method = 'GET') => originalFetch('http://127.0.0.1:' + server.address().port + '/project' + query, { method });
    const result = await request('?slug=example-house');
    assert.equal(result.status, 200);
    const html = await result.text();
    assert.match(html, /<title>Custom SEO<\/title>/);
    assert.match(html, /Example &lt;House&gt;/);
    assert.match(html, /&lt;script&gt;bad&lt;\/script&gt;/);
    assert.doesNotMatch(html, /<script>bad<\/script>/);
    assert.match(html, /https:\/\/vfassociates\.com\/project\?slug=example-house/);
    assert.doesNotMatch(html, /assets\/js\/blog\/blog-public/);
    assert.equal((await request('?slug=draft')).status, 404);
    assert.equal((await request('?slug=missing')).status, 404);
    assert.equal((await request('?slug=example-house', 'HEAD')).status, 200);
    assert.equal((await request('?slug=example-house', 'POST')).status, 405);
    projects = [];
    const previousError = console.error;
    console.error = () => {};
    t.after(() => { console.error = previousError; });
    assert.equal((await request('?slug=example-house')).status, 503);
});
