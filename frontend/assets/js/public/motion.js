(function () {
    'use strict';

    var preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    var easing = 'cubic-bezier(0.22, 1, 0.36, 1)';
    var pending = [];
    var animations = [];
    var observer;
    var teamObserver;
    var teamPending = [];
    var teamStarted = false;
    var initialized = false;
    var nextTeamStart = 0;
    var teamChain = Promise.resolve();
    var leavingTimer;

    function clearLeaving() {
        window.clearTimeout(leavingTimer);
        document.body.classList.remove('page-leaving');
    }

    document.addEventListener('click', function (event) {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
            event.shiftKey || event.altKey || preference.matches) return;
        var link = event.target.closest('a[href]');
        if (!link || link.hasAttribute('download') ||
            (link.target && link.target.toLowerCase() !== '_self')) return;
        var url;
        try { url = new URL(link.href, window.location.href); }
        catch (error) { console.warn('[motion] Invalid navigation URL:', error); return; }
        if (url.origin !== window.location.origin || !/^https?:$/.test(url.protocol) ||
            /(?:^|\/)admin(?:\/|$)/i.test(url.pathname) ||
            (/\.[^/]+$/.test(url.pathname) && !/\.html?$/i.test(url.pathname)) ||
            (url.pathname === window.location.pathname && url.search === window.location.search)) return;
        document.body.classList.add('page-leaving');
        window.clearTimeout(leavingTimer);
        leavingTimer = window.setTimeout(clearLeaving, 2000);
        window.setTimeout(function () { if (event.defaultPrevented) clearLeaving(); }, 0);
    });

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
        var siblings = element.parentElement ? Array.prototype.indexOf.call(element.parentElement.children, element) : 0;
        if ((!direction || direction === 'fade-up') &&
            element.matches('.col-lg-4, .col-lg-3, .col-md-6, .service-detail-card')) {
            direction = siblings % 2 ? 'fade-left' : 'fade-right';
        }
        var start = direction === 'fade-left' ? 'translateX(50px)' :
            direction === 'fade-right' ? 'translateX(-50px)' :
            heading ? 'translateY(12px) scale(.97)' : 'translateY(16px)';
        var duration = direction === 'fade-left' || direction === 'fade-right' ? 700 : 300;
        var delay = !hero && element.matches('[data-aos], .service-detail-card, .team-card')
            ? Math.min(siblings % 4 * 40, 120) : 0;
        var frames = image ? [
            { opacity: 0 },
            { opacity: 1 }
        ] : [
            { opacity: paragraph ? 0.45 : 0, transform: start },
            { opacity: 1, transform: 'none' }
        ];
        remember(element.animate(frames, { duration: duration, easing: easing, delay: delay, fill: 'backwards' }));
    }

    function registerTeam() {
        var root = document.getElementById('team-profiles');
        var loader = document.getElementById('aboutLoader');
        if (!root || teamStarted || preference.matches || !Element.prototype.animate ||
            !('IntersectionObserver' in window) || (loader && !loader.classList.contains('is-hidden'))) return;
        var cards = root.querySelectorAll('.team-card');
        if (!cards.length) return;
        teamStarted = true;
        teamObserver = new IntersectionObserver(function (entries) {
            entries.sort(function (a, b) {
                return Array.prototype.indexOf.call(cards, a.target) - Array.prototype.indexOf.call(cards, b.target);
            }).forEach(function (entry) {
                if (!entry.isIntersecting) return;
                var card = entry.target;
                teamObserver.unobserve(card);
                var image = card.querySelector('img');
                var ready = new Promise(function (resolve) {
                    var settled = false;
                    var timeout = window.setTimeout(finish, 4000);
                    function finish() {
                        if (settled) return;
                        settled = true;
                        window.clearTimeout(timeout);
                        if (image) {
                            image.removeEventListener('load', loaded);
                            image.removeEventListener('error', finish);
                        }
                        resolve();
                    }
                    function loaded() {
                        if (!image.naturalWidth || typeof image.decode !== 'function') { finish(); return; }
                        image.decode().then(finish, function (error) {
                            console.warn('[motion] Unable to decode team image:', error);
                            finish();
                        });
                    }
                    if (!image) finish();
                    else if (image.complete) loaded();
                    else {
                        image.addEventListener('load', loaded, { once: true });
                        image.addEventListener('error', finish, { once: true });
                    }
                });
                teamChain = teamChain.then(function () { return ready; }).then(function () {
                    var index = teamPending.indexOf(card);
                    if (index === -1) return;
                    teamPending.splice(index, 1);
                    if (!card.isConnected || preference.matches) {
                        card.classList.remove('motion-pending');
                        return;
                    }
                    var delay = Math.max(0, nextTeamStart - performance.now());
                    nextTeamStart = performance.now() + delay + 180;
                    var direction = Array.prototype.indexOf.call(cards, card) % 2 ? 50 : -50;
                    remember(card.animate([
                        { opacity: 0, transform: 'translateX(' + direction + 'px)' },
                        { opacity: 1, transform: 'translateX(0)' }
                    ], { duration: 650, easing: easing, delay: delay, fill: 'backwards' }));
                    card.classList.remove('motion-pending');
                });
            });
        }, { threshold: 0.01 });
        cards.forEach(function (card) {
            card.classList.add('motion-pending');
            teamPending.push(card);
            teamObserver.observe(card);
        });
    }

    window.VTFMotion = { registerTeam: registerTeam };
    document.addEventListener('vtf:page-ready', function () {
        init();
    });

    function resetMotion() {
        if (observer) observer.disconnect();
        if (teamObserver) teamObserver.disconnect();
        teamPending.forEach(function (card) { card.classList.remove('motion-pending'); });
        teamPending = [];
        pending.forEach(function (element) { element.classList.remove('motion-pending'); });
        pending = [];
        animations.slice().forEach(function (animation) { animation.cancel(); });
        animations = [];
    }

    function init() {
        if (initialized || preference.matches || !Element.prototype.animate) return;
        var loader = document.querySelector('#aboutLoader:not(.is-hidden), #logoLoader:not(.is-hidden):not([hidden])');
        if (loader) return;
        initialized = true;
        resetMotion();

        if ('IntersectionObserver' in window) {
            observer = new IntersectionObserver(function (entries) {
                entries.forEach(function (entry) {
                    if (!entry.isIntersecting) return;
                    observer.unobserve(entry.target);
                    reveal(entry.target);
                });
            }, { threshold: 0.01 });

            var targets = document.querySelectorAll(
                '[data-aos], .service-detail-card, .section-head:not([data-aos])'
            );
            targets.forEach(function (element) {
                if (element.parentElement.closest('[data-aos], .service-detail-card')) return;
                var rect = element.getBoundingClientRect();
                if (rect.bottom > 0 && !element.contains(document.activeElement)) {
                    element.classList.add('motion-pending');
                    pending.push(element);
                    observer.observe(element);
                }
            });
        }
        registerTeam();
    }

    window.addEventListener('pageshow', function (event) {
        clearLeaving();
        if (event.persisted) resetMotion();
    });
    window.addEventListener('pagehide', clearLeaving);
    if (preference.addEventListener) preference.addEventListener('change', function (event) {
        if (event.matches) { resetMotion(); initialized = false; }
        else init();
    });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
