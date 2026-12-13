'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('published project links augment cards without replacing their existing overlay trigger', async () => {
    let update, added, requested;
    const card = { getAttribute: () => 'project-id', querySelector: () => ({ textContent: 'House' }) };
    const container = {
        querySelector: () => added || null,
        appendChild: element => { added = element; }
    };
    card.parentElement = container;
    const grid = { querySelectorAll: () => [card] };
    const document = {
        getElementById: () => grid,
        createElement: () => ({ attributes: {}, setAttribute(name, value) { this.attributes[name] = value; } })
    };
    function MutationObserver(callback) { update = callback; this.observe = () => {}; }
    const window = { VTF_API_BASE_URL: '' };
    const context = {
        window, document, MutationObserver, Map, console,
        location: { hostname: 'example.com', origin: 'https://example.com' },
        fetch: async url => {
            requested = url;
            return { ok: true, json: async () => [{ project_id: 'project-id', slug: 'house', published: true }] };
        }
    };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../../frontend/assets/js/public/project-links.js'), 'utf8'), context);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(requested, 'https://example.com/api/projects?publication=1&public=1');
    assert.equal(added.href, '/project?slug=house');
    assert.equal(added.attributes['aria-label'], 'View project page for House');
    const original = added;
    update();
    assert.equal(added, original);
});
