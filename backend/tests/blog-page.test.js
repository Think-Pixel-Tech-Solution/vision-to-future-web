'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const handler = require('../../frontend/api/blog-page');

test('server-rendered blogs expose published content and metadata without exposing drafts', async t => {
    const originalFetch = global.fetch;
    let response = { ok: true, json: async () => [
        { status: 'published', slug: 'first-post', title: 'Plans </script> & "more"',
            seo_title: 'Building & plans', seo_description: 'Advice for owners',
            author: 'Editor', published_at: '2025-01-03T00:00:00Z', updated_at: '2025-02-01T00:00:00Z',
            content_html: '<p>Published article content.</p>', media: [
                { media_role: 'featured', media_type: 'image', public_url: 'https://media.example.test/photo.webp' }
            ] },
        { status: 'draft', slug: 'draft-post', title: 'Private draft', content_html: '<p>Secret</p>' }
    ] };
    global.fetch = async (url, options) => {
        assert.equal(url, 'https://api.vfassociates.com/api/blogs?public=1');
        assert.ok(options.signal);
        if (response instanceof Error) throw response;
        return response;
    };
    t.after(() => { global.fetch = originalFetch; });
    const server = http.createServer(handler);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => new Promise(resolve => server.close(resolve)));
    const base = 'http://127.0.0.1:' + server.address().port;
    const request = (query, method = 'GET') => originalFetch(base + '/blog-details' + query, { method });
    const result = await request('?slug=first-post');
    assert.equal(result.status, 200);
    assert.match(result.headers.get('content-type'), /^text\/html/);
    assert.equal(result.headers.get('cache-control'), 'no-store');
    const html = await result.text();
    assert.match(html, /<title>Building &amp; plans<\/title>/);
    assert.match(html, /<link rel="canonical" href="https:\/\/vfassociates\.com\/blog-details\?slug=first-post">/);
    assert.match(html, /Plans &lt;\/script&gt; &amp; &quot;more&quot;/);
    assert.match(html, /<p>Published article content\.<\/p>/);
    const scripts = [...html.matchAll(/<script id="blogStructuredData" type="application\/ld\+json">([^<]+)<\/script>/g)];
    assert.equal(scripts.length, 1);
    assert.equal(JSON.parse(scripts[0][1]).headline, 'Plans </script> & "more"');
    assert.equal([...html.matchAll(/<meta name="description"/g)].length, 1);
    assert.doesNotMatch(html, /Private draft|<p>Secret<\/p>/);
    const head = await request('?slug=first-post', 'HEAD');
    assert.equal(head.status, 200);
    assert.equal(await head.text(), '');
    for (const query of ['?slug=draft-post', '?slug=missing', '?slug=../admin', '?slug=first-post&slug=draft-post', '']) {
        const missing = await request(query);
        assert.equal(missing.status, 404, query);
        assert.equal(missing.headers.get('x-robots-tag'), 'noindex');
    }
    assert.equal((await request('?slug=first-post', 'POST')).status, 405);
    response = { ok: false, status: 503 };
    const previousError = console.error;
    console.error = () => {};
    t.after(() => { console.error = previousError; });
    const unavailable = await request('?slug=first-post');
    assert.equal(unavailable.status, 503);
    assert.equal(unavailable.headers.get('cache-control'), 'no-store');
});

test('Vercel configuration includes the renderer template and blog route', () => {
    const config = JSON.parse(fs.readFileSync(path.join(__dirname, '../../frontend/vercel.json'), 'utf8'));
    assert.equal(config.functions['api/blog-page.js'].includeFiles, 'blog-details.html');
    assert.ok(config.routes.some(route => route.src === '^/blog-details$' && route.dest === '/api/blog-page'));
});
