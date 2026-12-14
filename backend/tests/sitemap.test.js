'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const handler = require('../../frontend/api/sitemap');
const frontend = path.join(__dirname, '../../frontend');

async function serve(t, apiResponse, projectResponse, seoResponse) {
    const originalFetch = global.fetch;
    global.fetch = async (url, options) => {
        assert.ok(options.signal);
        if (url === 'https://api.vfassociates.com/api/homepage-stats?seo=1&public=1')
            return seoResponse || { ok: true, json: async () => [] };
        if (url === 'https://api.vfassociates.com/api/projects?publication=1&public=1')
            return projectResponse || { ok: true, json: async () => [{ slug: 'public-project', published: true }, { slug: 'draft-project', published: false }] };
        assert.equal(url, 'https://api.vfassociates.com/api/blogs?public=1');
        if (apiResponse instanceof Error) throw apiResponse;
        return apiResponse;
    };
    t.after(() => { global.fetch = originalFetch; });
    const server = http.createServer(handler);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => new Promise(resolve => server.close(resolve)));
    const url = 'http://127.0.0.1:' + server.address().port + '/sitemap.xml';
    return (method = 'GET') => originalFetch(url, { method });
}

test('sitemap returns canonical clean public URLs and published blog modifications', async t => {
    const request = await serve(t, {
        ok: true, json: async () => [
            { slug: 'first-post', status: 'published', updated_at: '2025-02-01T10:00:00+05:30' },
            { slug: 'another-post', status: 'published', published_at: '2025-01-03T00:00:00Z' },
            { slug: 'secret-draft', status: 'draft' }
        ]
    });

    const result = await request();
    assert.equal(result.status, 200);
    assert.match(result.headers.get('content-type'), /^application\/xml\b/);
    const xml = await result.text();
    const locations = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(match => match[1]);
    assert.equal(locations.length, 12);
    assert.equal(new Set(locations).size, locations.length);
    for (const location of locations) {
        const url = new URL(location);
        assert.equal(url.origin, 'https://vfassociates.com');
        assert.doesNotMatch(url.pathname, /(?:admin|api|preview|\.html)/);
    }
    assert.ok(locations.includes('https://vfassociates.com/blog-details?slug=first-post'));
    assert.ok(locations.includes('https://vfassociates.com/blog-details?slug=another-post'));
    assert.ok(locations.includes('https://vfassociates.com/project?slug=public-project'));
    assert.ok(!locations.includes('https://vfassociates.com/services'));
    assert.doesNotMatch(xml, /draft-project/);
    assert.doesNotMatch(xml, /secret-draft/);
    assert.match(xml, /<lastmod>2025-02-01T04:30:00\.000Z<\/lastmod>/);
    assert.match(xml, /<lastmod>2025-01-03T00:00:00\.000Z<\/lastmod>/);
    const head = await request('HEAD');
    assert.equal(head.status, 200);
    assert.match(head.headers.get('content-type'), /^application\/xml\b/);
    assert.equal(await head.text(), '');
    assert.equal((await request('POST')).status, 405);
});

test('sitemap excludes published noindex settings', async t => {
    const request = await serve(t, { ok: true, json: async () => [] }, undefined,
        { ok: true, json: async () => [{ page_path: '/about', published: true, robots_directive: 'noindex, follow' }] });
    const result = await request();
    assert.equal(result.status, 200);
    assert.doesNotMatch(await result.text(), /<loc>https:\/\/vfassociates\.com\/about<\/loc>/);
});

test('sitemap ignores previously published services SEO settings', async t => {
    const request = await serve(t, { ok: true, json: async () => [] }, undefined,
        { ok: true, json: async () => [{ page_path: '/services', published: true, robots_directive: 'index, follow' }] });
    const result = await request();
    assert.equal(result.status, 200);
    assert.doesNotMatch(await result.text(), /<loc>https:\/\/vfassociates\.com\/services<\/loc>/);
});

test('sitemap includes projects even when no blogs are published', async t => {
    const request = await serve(t, { ok: true, json: async () => [] });
    const xml = await (await request()).text();
    assert.match(xml, /https:\/\/vfassociates\.com\/project\?slug=public-project/);
});

test('sitemap fails closed when project publication data is unavailable', async t => {
    const request = await serve(t, { ok: true, json: async () => [] }, { ok: false, status: 503 });
    const originalError = console.error;
    console.error = () => {};
    t.after(() => { console.error = originalError; });
    const result = await request();
    assert.equal(result.status, 503);
    assert.equal(result.headers.get('cache-control'), 'no-store');
});

test('sitemap reports API failure or invalid public data rather than caching an incomplete sitemap', async t => {
    const request = await serve(t, { ok: false, status: 503 });
    const originalError = console.error;
    console.error = () => {};
    t.after(() => { console.error = originalError; });
    const result = await request();
    assert.equal(result.status, 503);
    assert.equal(result.headers.get('cache-control'), 'no-store');
});

test('sitemap rejects malformed slugs, timestamps and duplicate published URLs', async t => {
    let posts = [];
    const request = await serve(t, { ok: true, json: async () => posts });
    const originalError = console.error;
    console.error = () => {};
    t.after(() => { console.error = originalError; });
    for (const invalid of [
        [{ status: 'published', slug: '../admin' }],
        [{ status: 'published', slug: 'post', updated_at: 'not-a-date' }],
        [{ status: 'published', slug: 'post' }, { status: 'published', slug: 'post' }]
    ]) {
        posts = invalid;
        assert.equal((await request()).status, 503);
    }
});

test('Vercel routes sitemap separately while retaining the backend rewrite and robots directives', () => {
    const config = JSON.parse(fs.readFileSync(path.join(frontend, 'vercel.json'), 'utf8'));
    const legacyServices = config.routes.find(route => route.headers && route.headers.Location === '/#services-summary');
    assert.ok(legacyServices);
    assert.equal(legacyServices.status, 308);
    assert.match('/services', new RegExp(legacyServices.src));
    assert.match('/services.html', new RegExp(legacyServices.src));
    assert.deepEqual(config.rewrites[0], { source: '/sitemap.xml', destination: '/api/sitemap' });
    assert.ok(config.rewrites.some(route => route.source === '/api/:path*' && route.destination === 'https://api.vfassociates.com/api/:path*'));
    const robots = fs.readFileSync(path.join(frontend, 'robots.txt'), 'utf8');
    assert.match(robots, /^Sitemap: https:\/\/vfassociates\.com\/sitemap\.xml$/m);
    assert.match(robots, /^Disallow: \/admin\/$/m);
    assert.doesNotMatch(robots, /^Disallow: \/$/m);
});
