(function () {
    'use strict';
    var loader = document.getElementById('aboutLoader');
    if (!loader) return;
    loader.hidden = false;
    var closed = false;
    var domReady = false;
    var teamReady = false;
    var imageVersion = 0;
    var fallback = 'assets/images/about/about.jpg';
    var timer = window.setTimeout(function () {
        var image = document.getElementById('aboutLeadImage');
        if (image && (!image.complete || !image.naturalWidth) && image.getAttribute('src') !== fallback) {
            image.src = fallback;
            image.alt = 'Vision To Future construction team on site';
        }
        hide();
    }, 5000);
    var imageObserver;
    var pendingImage;
    var onLoad;
    var onError;

    function clearImageListeners() {
        if (!pendingImage) return;
        pendingImage.removeEventListener('load', onLoad);
        pendingImage.removeEventListener('error', onError);
        pendingImage = null;
    }

    function prepareDirectorReveal() {
        var image = document.getElementById('aboutLeadImage');
        var details = document.getElementById('aboutDirectorDetails');
        if (!domReady || !teamReady || !image || !details || details.hidden ||
            !image.animate || !('IntersectionObserver' in window) ||
            window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

        var observer;
        var waiting = false;
        var visible = false;
        var finished = false;
        var timeout;

        function cleanup() {
            if (finished) return;
            finished = true;
            window.clearTimeout(timeout);
            if (observer) observer.disconnect();
            image.removeEventListener('load', attempt);
            image.removeEventListener('error', cleanup);
            window.removeEventListener('pagehide', cleanup);
            image.classList.remove('md-reveal-pending');
        }
        function attempt() {
            if (finished || waiting || !visible || !image.complete || !image.naturalWidth) return;
            waiting = true;
            var source = image.currentSrc || image.src;
            var decoded = typeof image.decode === 'function' ? image.decode() : Promise.resolve();
            decoded.then(function () {
                waiting = false;
                if (finished) return;
                if ((image.currentSrc || image.src) !== source) { attempt(); return; }
                if (!visible) return;
                cleanup();
                if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
                image.animate([
                    { opacity: 0, transform: 'translateX(-60px)' },
                    { opacity: 1, transform: 'translateX(0)' }
                ], { duration: 800, easing: 'cubic-bezier(.22, 1, .36, 1)' });
            }, function (error) {
                console.warn('[about-loader] Unable to decode director image for reveal:', error);
                cleanup();
            });
        }
        image.classList.add('md-reveal-pending');
        image.addEventListener('load', attempt);
        image.addEventListener('error', cleanup);
        window.addEventListener('pagehide', cleanup, { once: true });
        observer = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                visible = entry.isIntersecting;
                if (visible) {
                    if (!timeout) timeout = window.setTimeout(cleanup, 5000);
                    attempt();
                }
            });
        }, { threshold: 0.01 });
        observer.observe(image.parentElement);
    }

    function hide(event) {
        if (closed) return;
        closed = true;
        window.clearTimeout(timer);
        document.removeEventListener('DOMContentLoaded', onDomReady);
        window.removeEventListener('pagehide', hide);
        if (imageObserver) imageObserver.disconnect();
        clearImageListeners();
        if (!event || event.type !== 'pagehide') prepareDirectorReveal();
        loader.classList.add('is-hidden');
        loader.setAttribute('aria-hidden', 'true');
        window.setTimeout(function () { loader.remove(); }, 250);
    }

    function check() {
        if (closed || !domReady || !teamReady) return;
        var image = document.getElementById('aboutLeadImage');
        if (!image) { hide(); return; }
        clearImageListeners();
        var rect = image.getBoundingClientRect();
        if (rect.bottom <= 0 || rect.top >= window.innerHeight || rect.right <= 0 || rect.left >= window.innerWidth) {
            hide();
            return;
        }
        var version = ++imageVersion;
        var source = image.currentSrc || image.src;
        function failed(error) {
            if (closed || version !== imageVersion) return;
            console.warn('[about-loader] Unable to load lead image:', error);
            if (image.getAttribute('src') !== fallback) {
                image.src = fallback;
                image.alt = 'Vision To Future construction team on site';
                check();
            } else hide();
        }
        function loaded() {
            if (closed || version !== imageVersion) return;
            if ((image.currentSrc || image.src) !== source) { check(); return; }
            if (typeof image.decode === 'function') {
                image.decode().then(function () {
                    if (!closed && version === imageVersion) {
                        if ((image.currentSrc || image.src) !== source) check();
                        else hide();
                    }
                }, failed);
            } else hide();
        }
        if (image.complete) {
            if (image.naturalWidth) loaded();
            else failed(new Error('Image failed to load.'));
        } else {
            pendingImage = image;
            onLoad = loaded;
            onError = failed;
            image.addEventListener('load', onLoad, { once: true });
            image.addEventListener('error', onError, { once: true });
        }
    }
    function onDomReady() {
        domReady = true;
        var image = document.getElementById('aboutLeadImage');
        if (image && 'MutationObserver' in window) {
            imageObserver = new MutationObserver(check);
            imageObserver.observe(image, { attributes: true, attributeFilter: ['src', 'srcset'] });
        }
        check();
    }
    window.VTFAboutLoader = { teamReady: function () { teamReady = true; check(); } };
    window.addEventListener('pagehide', hide, { once: true });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', onDomReady, { once: true });
    else onDomReady();
})();
