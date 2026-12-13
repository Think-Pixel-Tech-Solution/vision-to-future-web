'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../../frontend/assets/js/public/logo-loader.js'), 'utf8');

function setup(options = {}) {
    let now = 0, id = 0;
    const timers = new Map(), pending = {}, calls = [];
    const classes = new Set();
    const image = {};
    const loader = {
        hidden: true, removed: false,
        classList: { add: value => classes.add(value) },
        querySelector: () => image, setAttribute() {},
        remove() { this.removed = true; }
    };
    const body = {};
    const listeners = {};
    const document = {
        body, referrer: options.sameOrigin ? 'https://example.test/about.html' : '', readyState: 'complete',
        getElementById: () => loader,
        querySelector: () => ({}),
        removeEventListener() {}, addEventListener() {}, dispatchEvent() {}
    };
    const window = {
        VTFBlogData: { load: () => request('blogs') },
        VTFHomepageStatsAPI: { list: () => request('stats') },
        VTFProjectsAPI: { list: () => request('projects') },
        VTFPricingAPI: { list: () => request('pricing') },
        addEventListener: (name, fn) => { listeners[name] = fn; },
        removeEventListener() {},
        setTimeout: (fn, delay) => { const key = ++id; timers.set(key, { fn, at: now + delay }); return key; },
        clearTimeout: key => timers.delete(key),
        requestAnimationFrame: fn => { const key = ++id; timers.set(key, { fn, at: now }); return key; },
        cancelAnimationFrame: key => timers.delete(key)
    };
    function request(name) {
        calls.push(name);
        return new Promise((resolve, reject) => { pending[name] = { resolve, reject }; });
    }
    function advance(ms) {
        const end = now + ms;
        for (;;) {
            const next = [...timers.entries()].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
            if (!next) break;
            now = next[1].at; timers.delete(next[0]); next[1].fn();
        }
        now = end;
    }
    const context = vm.createContext({ window, document, performance: { getEntriesByType: () => [{ type: options.reload ? 'reload' : 'navigate' }] },
        location: { origin: 'https://example.test' }, sessionStorage: { getItem: () => options.seen ? '1' : null, setItem() {} },
        URL, Promise, Event, console: { error() {}, warn() {} } });
    vm.runInContext(source, context);
    return { window, loader, image, classes, pending, calls, advance };
}
const flush = () => new Promise(resolve => setImmediate(resolve));

test('only hero statistics preload and the entrance remains visible for three seconds', async () => {
    const run = setup();
    await flush();
    assert.equal(run.image.src, 'assets/images/header-banner.720.webp?v=4');
    assert.deepEqual(run.calls, ['stats']);
    const reused = run.window.VTFHomepageInitialData.take('stats', () => { throw new Error('duplicate'); });
    run.pending.stats.resolve(['stat']);
    await flush();
    assert.deepEqual(await reused, ['stat']);
    assert.equal(run.classes.has('is-hidden'), false);
    run.advance(2999);
    assert.equal(run.classes.has('is-hidden'), false);
    run.advance(1);
    assert.equal(run.classes.has('is-hidden'), true);
    assert.equal(run.loader.hidden, false);
});

test('failed statistics settle independently and slow statistics have a maximum wait', async () => {
    const failed = setup();
    await flush();
    failed.pending.stats.reject(new Error('offline'));
    await flush();
    failed.advance(3000);
    assert.equal(failed.classes.has('is-hidden'), true);
    assert.deepEqual(failed.calls, ['stats']);
    const delayed = setup();
    await flush();
    delayed.advance(4000);
    assert.equal(delayed.classes.has('is-hidden'), false);
    delayed.pending.stats.resolve([]);
    await flush();
    delayed.advance(0);
    assert.equal(delayed.classes.has('is-hidden'), true);
    const slow = setup();
    await flush();
    slow.advance(6499);
    assert.equal(slow.classes.has('is-hidden'), false);
    slow.advance(1);
    assert.equal(slow.classes.has('is-hidden'), true);
});

test('below-fold data is requested only when its consumer starts', async () => {
    const run = setup();
    await flush();
    assert.deepEqual(run.calls, ['stats']);
    const projects = run.window.VTFHomepageInitialData.take('projects', () => run.window.VTFProjectsAPI.list());
    assert.deepEqual(run.calls, ['stats', 'projects']);
    run.pending.projects.resolve(['project']);
    assert.deepEqual(await projects, ['project']);
});

test('homepage refresh shows the entrance even after an earlier visit', async () => {
    const run = setup({ reload: true, seen: true, sameOrigin: true });
    await flush();
    assert.equal(run.loader.hidden, false);
    run.pending.stats.resolve([]);
    await flush();
    run.advance(3000);
    assert.equal(run.classes.has('is-hidden'), true);

    const navigation = setup({ seen: true, sameOrigin: true });
    assert.equal(navigation.loader.removed, true);
});
