(function (document) {
    'use strict';

    var toggle = document.querySelector('.career-menu-toggle');
    var menu = document.getElementById('careerPortalMenu');

    function setOpen(open) {
        toggle.setAttribute('aria-expanded', String(open));
        toggle.setAttribute('aria-label', open ? 'Close careers menu' : 'Open careers menu');
        menu.classList.toggle('is-open', open);
    }

    function syncHeaderState() {
        var header = document.querySelector('.career-portal-header');
        if (!header) return;
        header.classList.toggle('is-scrolled', window.scrollY > 10);
    }

    toggle.addEventListener('click', function () {
        setOpen(toggle.getAttribute('aria-expanded') !== 'true');
    });
    menu.addEventListener('click', function (event) {
        if (event.target.closest('a')) setOpen(false);
    });
    function updateActiveLink() {
        var target = window.location.hash.slice(1);
        var home = /^\/careers(?:\.html|\/)?$/.test(window.location.pathname) &&
            !new URLSearchParams(window.location.search).has('job') &&
            new URLSearchParams(window.location.search).get('view') !== 'jobs';
        if (!['opportunities', 'about-careers', 'career-contact'].includes(target)) {
            target = home ? 'home' : 'opportunities';
        }
        menu.querySelectorAll('[data-career-nav]').forEach(function (link) {
            if (link.dataset.careerNav === target) link.setAttribute('aria-current', 'location');
            else link.removeAttribute('aria-current');
        });
    }
    window.addEventListener('hashchange', updateActiveLink);
    updateActiveLink();
    window.addEventListener('scroll', syncHeaderState, { passive: true });
    syncHeaderState();
    document.addEventListener('keydown', function (event) {
        if (event.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
            setOpen(false);
            toggle.focus();
        }
    });
})(document);
