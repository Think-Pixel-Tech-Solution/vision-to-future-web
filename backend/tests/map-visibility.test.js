'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '../../frontend');
const script = fs.readFileSync(path.join(root, 'assets/js/public/map-visibility.js'), 'utf8');

function setup(withObserver) {
    const frame = {
        attributes: { 'data-map-src': 'https://www.google.com/maps/embed?test=1' },
        getAttribute(name) { return this.attributes[name]; },
        removeAttribute(name) { delete this.attributes[name]; }
    };
    let observer;
    function IntersectionObserver(callback, options) {
        observer = { callback, options, observed: [], unobserved: [] };
        this.observe = target => observer.observed.push(target);
        this.unobserve = target => observer.unobserved.push(target);
    }
    const window = withObserver ? { IntersectionObserver } : {};
    const document = { querySelectorAll: () => [frame] };
    vm.runInNewContext(script, { window, document, IntersectionObserver });
    return { frame, observer };
}

test('map loads once near the viewport', () => {
    const { frame, observer } = setup(true);
    assert.equal(frame.src, undefined);
    assert.equal(observer.options.rootMargin, '200px 0px');
    assert.equal(observer.observed[0], frame);
    observer.callback([{ target: frame, isIntersecting: false }]);
    assert.equal(frame.src, undefined);
    observer.callback([{ target: frame, isIntersecting: true }]);
    assert.equal(frame.src, 'https://www.google.com/maps/embed?test=1');
    assert.equal(frame.getAttribute('data-map-src'), undefined);
    assert.equal(observer.unobserved[0], frame);
});

test('map loads without IntersectionObserver', () => {
    const { frame } = setup(false);
    assert.equal(frame.src, 'https://www.google.com/maps/embed?test=1');
});

test('homepage and contact page retain a no-script map fallback', () => {
    for (const page of ['index.html', 'contact.html']) {
        const html = fs.readFileSync(path.join(root, page), 'utf8');
        assert.match(html, /<iframe[^>]+data-map-src="https:\/\/www\.google\.com\/maps\/embed\?/);
        assert.match(html, /<noscript>.*<iframe[^>]+src="https:\/\/www\.google\.com\/maps\/embed\?/);
        assert.match(html, /map-visibility\.js/);
    }
});
