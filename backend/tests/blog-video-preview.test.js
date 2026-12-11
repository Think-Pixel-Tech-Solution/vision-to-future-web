'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('blog card video metadata loads only when the card approaches the viewport', async () => {
    const code = fs.readFileSync(path.join(__dirname, '../../frontend/assets/js/blog/blog-public.js'), 'utf8');
    let markup = '', ready, observed, unobserved, callback;
    const video = { preload: 'none' };
    const grid = {
        set innerHTML(value) { markup = value; },
        get innerHTML() { return markup; },
        querySelectorAll: () => [video]
    };
    function IntersectionObserver(fn, options) {
        callback = fn;
        assert.equal(options.rootMargin, '250px 0px');
        this.observe = element => { observed = element; };
        this.unobserve = element => { unobserved = element; };
        this.disconnect = () => {};
    }
    const data = {
        load: () => Promise.resolve(),
        getCategories: () => [],
        getPublishedBlogs: () => [{
            title: 'Test', slug: 'test', featuredMedia: { source: 'asset', type: 'video', url: '/video.mp4' }
        }]
    };
    const document = {
        getElementById: id => id === 'latestBlogsGrid' ? grid : null,
        addEventListener: (name, fn) => { if (name === 'DOMContentLoaded') ready = fn; }
    };
    const window = { VTFBlogData: data, IntersectionObserver };
    vm.runInNewContext(code, { window, document, IntersectionObserver, Promise, console });
    ready();
    await new Promise(resolve => setImmediate(resolve));
    assert.match(markup, /data-card-preview.*preload="none"/);
    assert.equal(observed, video);
    assert.equal(video.preload, 'none');
    callback([{ isIntersecting: true, target: video }]);
    assert.equal(video.preload, 'metadata');
    assert.equal(unobserved, video);
});
