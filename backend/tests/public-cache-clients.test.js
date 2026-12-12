'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('public clients opt in while admin reads and writes bypass the cache', async () => {
    const calls = [];
    const location = { hostname: 'example.test', origin: 'https://example.test', protocol: 'https:' };
    const window = { location, VTFBlogData: { slugify: value => value, formatBytes: value => value } };
    const context = vm.createContext({ window, location, fetch: async (url, options) => {
        calls.push({ url, options });
        const admin = url.includes('admin=1');
        const data = admin
            ? url.includes('projects') ? { projects: [] } : { version: 'v1', posts: [], categories: [] }
            : [];
        return { ok: true, json: async () => data };
    } });
    for (const file of ['common/homepage-stats-api.js', 'common/pricing-api.js',
        'common/projects-api.js', 'blog/blog-api-data.js']) {
        const source = fs.readFileSync(path.join(__dirname, '../../frontend/assets/js', file), 'utf8');
        vm.runInContext(source, context);
    }

    await window.VTFHomepageStatsAPI.list(true);
    await window.VTFPricingAPI.list(true);
    await window.VTFProjectsAPI.list();
    await window.VTFBlogData.load(false);
    assert.equal(calls.length, 5);
    for (const call of calls) {
        assert.match(call.url, /\?public=1$/);
        assert.equal(call.options.cache, 'default');
    }
    calls.length = 0;
    await window.VTFHomepageStatsAPI.list();
    await window.VTFPricingAPI.list();
    await window.VTFProjectsAPI.adminList();
    await window.VTFBlogData.load(true);
    await window.VTFHomepageStatsAPI.save([]);
    assert.equal(calls.length, 7);
    for (const call of calls) {
        assert.doesNotMatch(call.url, /[?&]public=1/);
        assert.equal(call.options.cache, 'no-store');
    }
});

test('public blogs remain available if categories fail', async () => {
    const calls = [];
    const location = { hostname: 'example.test', origin: 'https://example.test', protocol: 'https:' };
    const window = { location, VTFBlogData: { slugify: value => value, formatBytes: value => value } };
    const context = vm.createContext({ window, location, console: { error() {} }, fetch: async url => {
        calls.push(url);
        if (url.includes('blog-categories')) throw new Error('offline');
        return { ok: true, json: async () => [{ id: 'one', title: 'Post', status: 'published', media: [] }] };
    } });
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../../frontend/assets/js/blog/blog-api-data.js'), 'utf8'), context);
    await window.VTFBlogData.load(false);
    assert.equal(calls.length, 2);
    assert.equal(window.VTFBlogData.getPublishedBlogs()[0].title, 'Post');
    assert.equal(window.VTFBlogData.getCategories().length, 0);
});
