'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const code = fs.readFileSync(path.join(__dirname, '../../frontend/assets/js/public/video-visibility.js'), 'utf8');

function setup(reduce) {
    const observers = [], listeners = {}, preference = { matches: reduce };
    preference.addEventListener = (name, callback) => { preference.change = callback; };
    function video(url) {
        const source = { getAttribute: () => url };
        return {
            autoplay: true, loads: 0, plays: 0, pauses: 0, source,
            querySelector: () => source,
            load() { this.loads++; },
            play() { this.plays++; return Promise.resolve(); },
            pause() { this.pauses++; }
        };
    }
    const first = video('/hero.mp4'), second = video('/planning.mp4');
    const document = {
        hidden: false,
        querySelectorAll: () => [first, second],
        addEventListener: (name, callback) => { listeners[name] = callback; }
    };
    function IntersectionObserver(callback, options) {
        this.callback = callback;
        this.options = options;
        this.observe = () => {};
        this.unobserve = () => {};
        observers.push(this);
    }
    const window = { matchMedia: () => preference, IntersectionObserver };
    vm.runInNewContext(code, { window, document, IntersectionObserver, Set, WeakSet, console });
    const trigger = (observer, target, isIntersecting) => observer.callback([{ target, isIntersecting }]);
    return { first, second, observers, preference, document, listeners, trigger };
}

test('videos load near the viewport and play only when visible', () => {
    const s = setup(false);
    const [preload, playback] = s.observers;
    assert.equal(s.first.autoplay, false);
    assert.equal(s.second.loads, 0);
    s.trigger(preload, s.first, true);
    assert.equal(s.first.loads, 1);
    assert.equal(s.first.plays, 0);
    s.trigger(playback, s.first, true);
    assert.equal(s.first.plays, 1);
    assert.equal(s.first.loads, 1);
    s.trigger(playback, s.first, false);
    assert.equal(s.first.pauses, 1);
    assert.equal(s.second.loads, 0);
    s.trigger(playback, s.second, true);
    assert.equal(s.second.loads, 1);
    assert.equal(s.second.plays, 1);
    s.document.hidden = true;
    s.listeners.visibilitychange();
    assert.equal(s.second.pauses, 1);
    s.document.hidden = false;
    s.listeners.visibilitychange();
    assert.equal(s.second.plays, 2);
});

test('reduced motion does not load or autoplay and preference changes are honored', () => {
    const s = setup(true);
    s.trigger(s.observers[0], s.first, true);
    s.trigger(s.observers[1], s.first, true);
    assert.equal(s.first.loads, 0);
    assert.equal(s.first.plays, 0);
    s.preference.matches = false;
    s.preference.change();
    assert.equal(s.first.loads, 1);
    assert.equal(s.first.plays, 1);
    s.preference.matches = true;
    s.preference.change();
    assert.ok(s.first.pauses > 0);
});
