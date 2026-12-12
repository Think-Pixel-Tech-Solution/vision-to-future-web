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

    function hide() {
        if (closed) return;
        closed = true;
        window.clearTimeout(timer);
        document.removeEventListener('DOMContentLoaded', onDomReady);
        window.removeEventListener('pagehide', hide);
        if (imageObserver) imageObserver.disconnect();
        clearImageListeners();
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
