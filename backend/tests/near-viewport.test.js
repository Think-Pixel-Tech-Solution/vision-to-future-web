'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const script = fs.readFileSync(path.join(__dirname, '../../frontend/assets/js/public/near-viewport.js'), 'utf8');

test('below-fold data starts only once when its section approaches', () => {
    let observer, calls = 0;
    function IntersectionObserver(callback, options) {
        observer = { callback, options };
        this.observe = element => { observer.element = element; };
        this.disconnect = () => { observer.disconnected = true; };
    }
    const window = { IntersectionObserver };
    vm.runInNewContext(script, { window, IntersectionObserver });
    const section = {};
    window.VTFWhenNear(section, () => { calls++; });
    assert.equal(observer.element, section);
    assert.equal(observer.options.rootMargin, '1000px 0px');
    observer.callback([{ isIntersecting: false }]);
    assert.equal(calls, 0);
    observer.callback([{ isIntersecting: true }]);
    observer.callback([{ isIntersecting: true }]);
    assert.equal(calls, 1);
    assert.equal(observer.disconnected, true);
});

test('data loads immediately when observation is unavailable', () => {
    let calls = 0;
    const window = {};
    vm.runInNewContext(script, { window });
    window.VTFWhenNear({}, () => { calls++; });
    assert.equal(calls, 1);
});
