'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../../frontend/assets/js/public/about-loader.js'), 'utf8');

function createPage() {
    let timerId = 0;
    const timers = new Map(), events = {}, classes = new Set();
    const loader = {
        hidden: true, classList: { add: name => classes.add(name) },
        setAttribute() {}, remove() { this.removed = true; }
    };
    const image = {
        _src: 'director.webp', get src() { return this._src; },
        set src(value) { this._src = value; }, get currentSrc() { return this._src; },
        complete: true, naturalWidth: 100,
        getAttribute() { return this.src; },
        getBoundingClientRect() { return { top: 100, bottom: 500, left: 0, right: 400 }; },
        addEventListener(name, fn) { events[name] = fn; },
        removeEventListener(name, fn) { if (events[name] === fn) delete events[name]; }
    };
    let decodeResolve, decodeReject;
    image.decode = () => new Promise((resolve, reject) => { decodeResolve = resolve; decodeReject = reject; });
    const document = {
        readyState: 'complete',
        getElementById(id) { return id === 'aboutLoader' ? loader : id === 'aboutLeadImage' ? image : null; },
        addEventListener() {}, removeEventListener() {}
    };
    const window = {
        innerHeight: 800, innerWidth: 1000,
        setTimeout(fn, delay) { const id = ++timerId; timers.set(id, { fn, delay }); return id; },
        clearTimeout(id) { timers.delete(id); },
        addEventListener() {}, removeEventListener() {}
    };
    vm.runInNewContext(source, { window, document, console: { warn() {} }, Error });
    return { window, loader, image, classes, timers,
        resolveDecode: () => decodeResolve(), rejectDecode: () => decodeReject(new Error('broken')) };
}
const flush = () => new Promise(resolve => setImmediate(resolve));

test('waits for team data and visible lead image decode, without a fixed delay', async () => {
    const page = createPage();
    assert.equal(page.loader.hidden, false);
    page.window.VTFAboutLoader.teamReady();
    assert.equal(page.classes.has('is-hidden'), false);
    page.resolveDecode();
    await flush();
    assert.equal(page.classes.has('is-hidden'), true);
    assert.equal([...page.timers.values()].some(timer => timer.delay === 5000), false);
});

test('failed lead image uses the existing fallback and a timeout always dismisses the loader', async () => {
    const page = createPage();
    page.window.VTFAboutLoader.teamReady();
    page.rejectDecode();
    await flush();
    assert.equal(page.image.src, 'assets/images/about/about.jpg');
    page.resolveDecode();
    await flush();
    assert.equal(page.classes.has('is-hidden'), true);

    const stalled = createPage();
    [...stalled.timers.values()].find(timer => timer.delay === 5000).fn();
    assert.equal(stalled.classes.has('is-hidden'), true);
});
