(function () {
    'use strict';

    var videos = Array.prototype.slice.call(document.querySelectorAll('video[data-viewport-video]'));
    if (!videos.length) return;
    var reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    var visible = new Set();
    var loaded = new WeakSet();
    var pageLoaded = document.readyState === 'complete';

    function load(video) {
        if (loaded.has(video) || reduced.matches ||
            (video.hasAttribute('data-load-after-page-load') && !pageLoaded)) return;
        var source = video.querySelector('source[data-src]');
        if (!source) return;
        source.src = source.getAttribute('data-src');
        loaded.add(video);
        video.load();
    }

    function sync(video) {
        if (reduced.matches || document.hidden || !visible.has(video)) {
            video.pause();
            return;
        }
        load(video);
        if (!loaded.has(video)) return;
        var playing = video.play();
        if (playing && playing.catch) playing.catch(function (error) {
            if (error.name !== 'AbortError' && error.name !== 'NotAllowedError') {
                console.error('[video] Playback failed:', error);
            }
        });
    }

    videos.forEach(function (video) { video.autoplay = false; });
    if ('IntersectionObserver' in window) {
        var preloadObserver = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (!entry.isIntersecting || reduced.matches) return;
                load(entry.target);
                preloadObserver.unobserve(entry.target);
            });
        }, { rootMargin: '250px 0px' });
        var playbackObserver = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (entry.isIntersecting) visible.add(entry.target);
                else visible.delete(entry.target);
                sync(entry.target);
            });
        }, { threshold: 0.01 });
        videos.forEach(function (video) {
            preloadObserver.observe(video);
            playbackObserver.observe(video);
        });
    } else {
        videos.forEach(function (video) { visible.add(video); sync(video); });
    }

    function update() {
        videos.forEach(function (video) { sync(video); });
    }
    if (!pageLoaded) {
        window.addEventListener('load', function () {
            pageLoaded = true;
            update();
        }, { once: true });
    }
    document.addEventListener('visibilitychange', update);
    if (reduced.addEventListener) reduced.addEventListener('change', update);
    else if (reduced.addListener) reduced.addListener(update);
})();
