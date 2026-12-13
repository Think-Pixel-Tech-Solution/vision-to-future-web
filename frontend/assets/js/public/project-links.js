(function (window, document) {
    'use strict';
    var grid = document.getElementById('projectsGrid');
    if (!grid) return;
    var base = window.VTF_API_BASE_URL || '';
    if (!base && (location.hostname === 'localhost' || location.hostname === '127.0.0.1'))
        base = location.protocol + '//' + location.hostname + ':3000';
    else if (!base) base = location.origin;
    var slugs = new Map();
    function render() {
        grid.querySelectorAll('[data-project-open]').forEach(function (card) {
            var container = card.parentElement;
            var slug = slugs.get(card.getAttribute('data-project-open'));
            var link = container.querySelector('[data-published-project-link]');
            if (!slug) {
                if (link) link.remove();
                return;
            }
            if (!link) {
                link = document.createElement('a');
                link.setAttribute('data-published-project-link', '');
                link.className = 'd-inline-block mt-2';
                link.textContent = 'View project page';
                container.appendChild(link);
            }
            link.href = '/project?slug=' + encodeURIComponent(slug);
            link.setAttribute('aria-label', 'View project page for ' + (card.querySelector('.project-title') || card).textContent.trim());
        });
    }
    new MutationObserver(render).observe(grid, { childList: true, subtree: true });
    fetch(base.replace(/\/$/, '') + '/api/projects?publication=1&public=1', { credentials: 'include', cache: 'no-store' })
        .then(function (response) {
            if (!response.ok) throw new Error('HTTP ' + response.status);
            return response.json();
        }).then(function (items) {
            if (!Array.isArray(items)) throw new Error('Invalid publishing response.');
            items.forEach(function (item) {
                if (item && item.published === true && typeof item.project_id === 'string' &&
                    typeof item.slug === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.slug))
                    slugs.set(item.project_id, item.slug);
            });
            render();
        }).catch(function (error) {
            console.error('[projects] Published project links unavailable:', error.message);
        });
})(window, document);
