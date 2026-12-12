(function () {
    'use strict';
    var requests = {};
    function start(name, request) {
        var entry = { consumed: false, settled: false };
        requests[name] = entry;
        entry.promise = Promise.resolve().then(request);
        entry.promise.then(function () { entry.settled = true; }, function (error) {
            entry.settled = true;
            console.error('[homepage] Unable to preload ' + name + ':', error);
        });
        return entry.promise;
    }
    window.VTFHomepageInitialData = {
        take: function (name, request) {
            var entry = requests[name];
            if (entry && (!entry.consumed || !entry.settled)) {
                entry.consumed = true;
                return entry.promise;
            }
            return request();
        }
    };
    start('blogs', function () { return window.VTFBlogData.load(false); });
    var stats = start('stats', function () { return window.VTFHomepageStatsAPI.list(true); });
    start('projects', function () { return window.VTFProjectsAPI.list(); });
    start('pricing', function () { return window.VTFPricingAPI.list(true); });

    var loader = document.getElementById('logoLoader');
    if (!loader) return;
    var navigation = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
    var reload = navigation && navigation.type === 'reload';
    var sameOrigin = false;
    try { sameOrigin = !!document.referrer && new URL(document.referrer).origin === location.origin; }
    catch (error) { console.warn('[logo-loader] Unable to inspect the referring page.', error); }
    var seen = false;
    try { seen = sessionStorage.getItem('vtf_logo_intro_seen_v1') === '1'; }
    catch (error) { console.warn('[logo-loader] Session storage is unavailable.', error); }
    if (!reload && (sameOrigin || seen || (navigation && navigation.type === 'back_forward'))) {
        loader.remove();
        return;
    }

    try { sessionStorage.setItem('vtf_logo_intro_seen_v1', '1'); }
    catch (error) { console.warn('[logo-loader] Could not save the visit state.', error); }
    loader.querySelector('img').src = 'assets/images/header-banner.720.webp?v=2';
    loader.hidden = false;
    var closed = false;
    var observer;
    var frame;
    var documentReady = false;
    var statsReady = false;
    var animationReady = false;
    var timeout = window.setTimeout(hide, 6500);
    var animationTimer = window.setTimeout(function () { animationReady = true; checkReady(); }, 2000);
    function hide(event) {
        if (closed) return;
        closed = true;
        window.clearTimeout(timeout);
        window.clearTimeout(animationTimer);
        if (observer) observer.disconnect();
        if (frame) window.cancelAnimationFrame(frame);
        document.removeEventListener('DOMContentLoaded', checkReady);
        window.removeEventListener('pagehide', hide);
        loader.classList.add('is-hidden');
        loader.setAttribute('aria-hidden', 'true');
        if (!event || event.type !== 'pagehide') document.dispatchEvent(new Event('vtf:page-ready'));
        window.setTimeout(function () { loader.remove(); }, 300);
    }
    function checkReady() {
        documentReady = !!document.querySelector('.hero-inner h1') && !!document.querySelector('.hero-video[poster]');
        if (documentReady && observer) { observer.disconnect(); observer = null; }
        if (documentReady && statsReady && animationReady) {
            if (!frame) frame = window.requestAnimationFrame(hide);
        }
    }
    stats.then(function () { statsReady = true; checkReady(); }, function () { statsReady = true; checkReady(); });
    window.addEventListener('pagehide', hide, { once: true });
    if ('MutationObserver' in window) {
        observer = new MutationObserver(checkReady);
        observer.observe(document.body, { childList: true, subtree: true });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', checkReady, { once: true });
    checkReady();
})();
