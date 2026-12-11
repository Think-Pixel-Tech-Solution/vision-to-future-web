(function () {
    'use strict';
    window.VTFWhenNear = function (element, callback) {
        if (!element || !('IntersectionObserver' in window)) {
            callback();
            return;
        }
        var started = false;
        var observer = new IntersectionObserver(function (entries) {
            if (started || !entries.some(function (entry) { return entry.isIntersecting; })) return;
            started = true;
            observer.disconnect();
            callback();
        }, { rootMargin: '1000px 0px' });
        observer.observe(element);
    };
})();
