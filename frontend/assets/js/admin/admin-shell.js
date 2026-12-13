/* =========================================================
   Vision To Future — Admin Shell UI Controller
   (layout interactions only; preserves existing business logic)
   ========================================================= */
(function (window, document) {
    'use strict';

    var THEME_KEY = 'vtf_admin_theme_v1';

    function byId(id) { return document.getElementById(id); }
    function qsa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

    function setTheme(theme) {
        var value = theme === 'dark' ? 'dark' : 'light';
        document.documentElement.setAttribute('data-admin-theme', value);
        try { window.localStorage.setItem(THEME_KEY, value); } catch (error) { /* ignore */ }
        var toggle = byId('adminThemeToggle');
        if (toggle) {
            toggle.innerHTML = value === 'dark'
                ? '<i class="fa fa-sun-o" aria-hidden="true"></i>'
                : '<i class="fa fa-moon-o" aria-hidden="true"></i>';
        }
    }

    function restoreTheme() {
        var stored = '';
        try { stored = window.localStorage.getItem(THEME_KEY) || ''; } catch (error) { stored = ''; }
        setTheme(stored === 'dark' ? 'dark' : 'light');
    }

    function closeSidebar() {
        document.body.classList.remove('admin-sidebar-open');
    }

    function openSidebar() {
        document.body.classList.add('admin-sidebar-open');
    }

    function closeAllDropdowns() {
        qsa('.admin-dropdown-menu').forEach(function (menu) {
            menu.classList.remove('is-open');
        });
    }

    function openMenuForLink(link) {
        var group = link.closest('.admin-nav-group');
        if (!group) return;
        group.classList.add('is-open');
        var panel = group.querySelector('.admin-subnav');
        if (panel) panel.classList.add('is-open');
    }

    function setTopbarContext(sectionId) {
        var titleMap = {
            dashboard: 'Dashboard',
            manage: 'Blog Management',
            add: 'Add New Blog',
            media: 'Image & Video Management',
            categories: 'Blog Categories',
            'hero-stats': 'Website Content',
            team: 'Team Management',
            pricing: 'Pricing Management',
            projects: 'Projects Management',
            'project-publishing': 'Project Publishing',
            seo: 'SEO Management'
        };
        var title = titleMap[sectionId] || 'Admin Dashboard';
        var titleEl = byId('adminPageTitle');
        var breadcrumb = byId('adminBreadcrumb');
        if (titleEl) titleEl.textContent = title;
        if (breadcrumb) breadcrumb.textContent = 'Admin / ' + title;
    }

    function jumpToSection(sectionId) {
        if (!sectionId) return false;
        var link = document.querySelector('.admin-nav-link[data-admin-section="' + sectionId + '"]');
        if (link) {
            openMenuForLink(link);
            link.click();
        } else {
            qsa('.admin-section').forEach(function (section) {
                section.hidden = section.id !== ('admin-section-' + sectionId);
            });
        }
        setTopbarContext(sectionId);
        closeSidebar();
        return true;
    }

    function setNotice(message, type) {
        var notice = byId('adminNotice');
        if (!notice) return;
        notice.className = 'admin-notice' + (type ? ' is-' + type : '');
        notice.textContent = message || '';
        if (window.VTFAdminUI && typeof window.VTFAdminUI.notify === 'function') {
            window.VTFAdminUI.notify(message || '', type || 'info');
        }
    }

    function runGlobalSearch(queryRaw) {
        var query = String(queryRaw || '').trim().toLowerCase();
        if (!query) return;

        var sectionMatch = [
            { key: 'dashboard', terms: ['dashboard', 'overview'] },
            { key: 'manage', terms: ['blog', 'manage', 'posts'] },
            { key: 'add', terms: ['add', 'new', 'editor'] },
            { key: 'categories', terms: ['category', 'categories'] },
            { key: 'hero-stats', terms: ['hero', 'stats', 'counter', 'website content'] },
            { key: 'team', terms: ['team', 'member', 'staff'] },
            { key: 'pricing', terms: ['pricing', 'package', 'price'] },
            { key: 'projects', terms: ['project', 'construction', 'delivered', 'ongoing'] }
        ].find(function (entry) {
            return entry.terms.some(function (term) { return query.indexOf(term) !== -1; });
        });

        if (sectionMatch) {
            jumpToSection(sectionMatch.key);
            return;
        }

        var BlogData = window.VTFBlogData;
        if (BlogData && typeof BlogData.getBlogs === 'function') {
            var blogs = BlogData.getBlogs();
            var hit = blogs.find(function (item) {
                var hay = (item.title + ' ' + item.shortDescription + ' ' + item.author).toLowerCase();
                return hay.indexOf(query) !== -1;
            });
            if (hit) {
                jumpToSection('manage');
                var searchInput = byId('manageSearchInput');
                if (searchInput) {
                    searchInput.value = query;
                    searchInput.dispatchEvent(new Event('input', { bubbles: true }));
                }
                setNotice('Showing blog results for "' + query + '".', 'info');
                return;
            }
        }

        var team = Array.isArray(window.VTFTeamSnapshot) ? window.VTFTeamSnapshot : [];
        var projects = Array.isArray(window.VTFProjectsSnapshot) ? window.VTFProjectsSnapshot : [];

        var teamHit = team.some(function (member) {
            return member && member.name && String(member.name).toLowerCase().indexOf(query) !== -1;
        });
        if (teamHit) {
            jumpToSection('team');
            setNotice('Matching team member found for "' + query + '".', 'info');
            return;
        }

        var projectHit = projects.some(function (item) {
            return item && item.name && String(item.name).toLowerCase().indexOf(query) !== -1;
        });
        if (projectHit) {
            jumpToSection('projects');
            setNotice('Matching project found for "' + query + '".', 'info');
            return;
        }

        setNotice('No records found for "' + query + '".', 'error');
    }

    function bindShell() {
        if (!document.body.classList.contains('admin-page')) return;

        restoreTheme();

        var sidebarToggle = byId('adminSidebarToggle');
        var sidebarClose = byId('adminSidebarClose');
        var sidebarOverlay = byId('adminSidebarOverlay');
        if (sidebarToggle) sidebarToggle.addEventListener('click', openSidebar);
        if (sidebarClose) sidebarClose.addEventListener('click', closeSidebar);
        if (sidebarOverlay) sidebarOverlay.addEventListener('click', closeSidebar);

        qsa('.admin-menu-toggle').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var group = btn.closest('.admin-nav-group');
                if (!group) return;
                var panel = group.querySelector('.admin-subnav');
                var isOpen = group.classList.contains('is-open');
                group.classList.toggle('is-open', !isOpen);
                if (panel) panel.classList.toggle('is-open', !isOpen);
            });
        });

        qsa('.admin-nav-link[data-admin-section]').forEach(function (link) {
            link.addEventListener('click', function () {
                var sectionId = link.getAttribute('data-admin-section');
                setTopbarContext(sectionId);
                closeSidebar();
                openMenuForLink(link);
            });
        });

        qsa('[data-admin-dropdown]').forEach(function (btn) {
            btn.addEventListener('click', function (event) {
                event.stopPropagation();
                var id = btn.getAttribute('data-admin-dropdown');
                var menu = byId('admin-dropdown-' + id);
                if (!menu) return;
                var open = menu.classList.contains('is-open');
                closeAllDropdowns();
                if (!open) menu.classList.add('is-open');
            });
        });

        document.addEventListener('click', function (event) {
            if (!event.target.closest('.admin-dropdown')) closeAllDropdowns();
        });

        qsa('[data-admin-section-jump]').forEach(function (item) {
            item.addEventListener('click', function () {
                jumpToSection(item.getAttribute('data-admin-section-jump'));
                closeAllDropdowns();
            });
        });

        var themeToggle = byId('adminThemeToggle');
        if (themeToggle) {
            themeToggle.addEventListener('click', function () {
                var current = document.documentElement.getAttribute('data-admin-theme') === 'dark' ? 'dark' : 'light';
                setTheme(current === 'dark' ? 'light' : 'dark');
            });
        }

        var globalSearchForm = byId('adminGlobalSearchForm');
        var globalSearchInput = byId('adminGlobalSearchInput');
        if (globalSearchForm && globalSearchInput) {
            globalSearchForm.addEventListener('submit', function (event) {
                event.preventDefault();
                runGlobalSearch(globalSearchInput.value);
            });
        }

        qsa('[data-metric-action]').forEach(function (card) {
            card.addEventListener('click', function () {
                var action = card.getAttribute('data-metric-action');
                if (action === 'manage') {
                    jumpToSection('manage');
                    var status = byId('manageStatusFilter');
                    if (status) {
                        status.value = '';
                        status.dispatchEvent(new Event('change', { bubbles: true }));
                    }
                    return;
                }
                if (action === 'published' || action === 'draft') {
                    jumpToSection('manage');
                    var statusFilter = byId('manageStatusFilter');
                    if (statusFilter) {
                        statusFilter.value = action;
                        statusFilter.dispatchEvent(new Event('change', { bubbles: true }));
                    }
                    return;
                }
            });
        });
    }

    document.addEventListener('DOMContentLoaded', bindShell);
})(window, document);
