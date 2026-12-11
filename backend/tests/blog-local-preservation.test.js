'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

test('initializing blog data does not delete existing browser-local posts', () => {
    const records = [{
        id: 'existing',
        slug: 'modern-home-construction-cost-smart-decisions',
        title: 'Existing article',
        status: 'published'
    }];
    const storage = new Map([
        ['vtf_blog_posts_v1', JSON.stringify(records)],
        ['vtf_blog_categories_v1', '[]']
    ]);
    const localStorage = {
        getItem: key => storage.has(key) ? storage.get(key) : null,
        setItem: (key, value) => storage.set(key, value)
    };
    const window = {};
    const source = fs.readFileSync(path.join(__dirname, '../../frontend/assets/js/blog/blog-data.js'), 'utf8');
    vm.runInNewContext(source, { window, localStorage });
    window.VTFBlogData.initDemoData();
    assert.deepEqual(JSON.parse(storage.get('vtf_blog_posts_v1')), records);
});
