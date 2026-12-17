'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('blog cards accept image covers and never render legacy video covers', async () => {
    const code = fs.readFileSync(path.join(__dirname, '../../frontend/assets/js/blog/blog-public.js'), 'utf8');
    for (const type of ['image', 'video']) {
        let markup = '', ready;
        const grid = {
            set innerHTML(value) { markup = value; },
            querySelectorAll: () => []
        };
        const data = {
            load: () => Promise.resolve(),
            getCategories: () => [],
            getPublishedBlogs: () => [{
                title: 'Test', slug: 'test', featuredMedia: { source: 'asset', type, url: '/cover.' + type }
            }]
        };
        const document = {
            getElementById: id => id === 'latestBlogsGrid' ? grid : null,
            addEventListener: (name, fn) => { if (name === 'DOMContentLoaded') ready = fn; }
        };
        const window = { VTFBlogData: data };
        vm.runInNewContext(code, { window, document, Promise, console });
        ready();
        await new Promise(resolve => setImmediate(resolve));
        if (type === 'image') assert.match(markup, /<img class="blog-card-media" src="\/cover.image"/);
        else {
            assert.match(markup, /blog-card-media--empty/);
            assert.doesNotMatch(markup, /<video|<img|\/cover\.video/);
        }
    }
});
