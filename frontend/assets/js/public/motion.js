(function () {
    'use strict';

    var preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    var easing = 'cubic-bezier(0.22, 1, 0.36, 1)';
    var pending = [];
    var animations = [];
    var observer;
    var nativeNavigation = 'CSSViewTransitionRule' in window &&
        (window.location.protocol === 'https:' || window.location.protocol === 'http:');

    function remember(animation) {
        animations.push(animation);
        animation.finished.catch(function (error) {
            if (error.name !== 'AbortError') console.error('Animation failed:', error);
        });
        animation.addEventListener('finish', function () {
            var index = animations.indexOf(animation);
            if (index !== -1) animations.splice(index, 1);
        }, { once: true });
        return animation;
    }

    function reveal(element) {
        element.classList.remove('motion-pending');
        var index = pending.indexOf(element);
        if (index !== -1) pending.splice(index, 1);
        if (element.contains(document.activeElement)) return;

        var heading = element.matches('h1, h2, h3');
        var paragraph = element.matches('p');
        var image = element.matches('img');
        var hero = element.closest('.hero-inner');
        var direction = element.getAttribute('data-aos');
        var start = direction === 'fade-left' ? 'translateX(16px)' :
            direction === 'fade-right' ? 'translateX(-16px)' :
            heading ? 'translateY(12px) scale(.97)' : 'translateY(16px)';
        var siblings = element.parentElement ? Array.prototype.indexOf.call(element.parentElement.children, element) : 0;
        var duration = hero ? 800 : heading || image ? 700 : 600;
        var delay = hero ? (element.matches('.hero-text') ? 100 :
            element.matches('.hero-btns .btn') ? 150 + siblings * 75 : 0) :
            element.matches('[data-aos], .service-detail-card, .team-card') ? Math.min(siblings % 4 * 60, 180) : 0;
        var frames = image ? [
            { opacity: 0 },
            { opacity: 1 }
        ] : [
            { opacity: paragraph ? 0.45 : 0, transform: start },
            { opacity: 1, transform: 'none' }
        ];
        remember(element.animate(frames, { duration: duration, easing: easing, delay: delay, fill: 'backwards' }));
    }

    function resetMotion() {
        if (observer) observer.disconnect();
        pending.forEach(function (element) { element.classList.remove('motion-pending'); });
        pending = [];
        animations.slice().forEach(function (animation) { animation.cancel(); });
        animations = [];
    }

    function init() {
        if (preference.matches || !Element.prototype.animate) return;
        resetMotion();

        var firstSection = document.querySelector('body > section, body > main > section');
        if (firstSection && !nativeNavigation) {
            remember(firstSection.animate([
                { opacity: 0, transform: 'translateY(25px) scale(.995)' },
                { opacity: 1, transform: 'none' }
            ], { duration: 450, easing: easing }));
        }

        if ('IntersectionObserver' in window) {
            observer = new IntersectionObserver(function (entries) {
                entries.forEach(function (entry) {
                    if (!entry.isIntersecting) return;
                    observer.unobserve(entry.target);
                    reveal(entry.target);
                });
            }, { threshold: 0.01 });

            var targets = document.querySelectorAll(
                '[data-aos], .service-detail-card, .team-card, .section-head:not([data-aos]), ' +
                'main h1, main h2, main h3, main p, main img:not(.about-pattern), ' +
                '.hero-btns .btn, .footer-main .row > div, .footer-main h3, .footer-main p'
            );
            targets.forEach(function (element) {
                var rect = element.getBoundingClientRect();
                if (rect.top >= window.innerHeight && !element.contains(document.activeElement)) {
                    element.classList.add('motion-pending');
                    pending.push(element);
                }
                observer.observe(element);
            });
        }
    }

    window.addEventListener('pageshow', function (event) {
        if (event.persisted) resetMotion();
    });
    if (preference.addEventListener) preference.addEventListener('change', function (event) {
        if (event.matches) resetMotion();
        else init();
    });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
