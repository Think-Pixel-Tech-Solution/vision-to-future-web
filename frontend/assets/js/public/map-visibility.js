(function () {
    'use strict';
    var maps = document.querySelectorAll('iframe[data-map-src]');
    if (!maps.length) return;

    function load(map) {
        var src = map.getAttribute('data-map-src');
        if (!src) return;
        map.src = src;
        map.removeAttribute('data-map-src');
    }
    if (!('IntersectionObserver' in window)) {
        maps.forEach(load);
        return;
    }
    var observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
            if (!entry.isIntersecting) return;
            load(entry.target);
            observer.unobserve(entry.target);
        });
    }, { rootMargin: '200px 0px' });
    maps.forEach(function (map) { observer.observe(map); });
})();
