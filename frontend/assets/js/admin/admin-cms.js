/* =========================================================
   Vision To Future — Admin CMS Extensions
   Dashboard widgets + Enquiries
   ========================================================= */
(function (window, document) {
    'use strict';

    var ENQUIRIES_KEY = 'vtf_customer_enquiries_v1';

    var enquiriesState = [];
    var enquiryPage = 1;
    var enquiryPageSize = 6;

    function byId(id) { return document.getElementById(id); }
    function notify(message, type) {
        if (window.VTFAdminUI && typeof window.VTFAdminUI.notify === 'function') window.VTFAdminUI.notify(message, type);
    }
    function logActivity(action, details) {
        if (window.VTFAdminUI && typeof window.VTFAdminUI.logActivity === 'function') window.VTFAdminUI.logActivity(action, details);
    }
    function confirmAction(options) {
        if (window.VTFAdminUI && typeof window.VTFAdminUI.confirm === 'function') return window.VTFAdminUI.confirm(options);
        console.error('[admin] Confirmation system is unavailable.');
        return Promise.resolve(false);
    }

    function parseJSON(raw, fallback) {
        if (!raw) return fallback;
        try {
            var parsed = JSON.parse(raw);
            return parsed === null ? fallback : parsed;
        } catch (error) {
            return fallback;
        }
    }

    function getStore(key, fallback) {
        try { return parseJSON(window.localStorage.getItem(key), fallback); } catch (error) { return fallback; }
    }

    function setStore(key, value) {
        try {
            window.localStorage.setItem(key, JSON.stringify(value));
            return true;
        } catch (error) {
            return false;
        }
    }

    function dispatchDataUpdated() {
        document.dispatchEvent(new CustomEvent('vtf-admin-data-updated'));
    }

    function formatDate(value) {
        if (!value) return '—';
        var date = new Date(value);
        if (Number.isNaN(date.getTime())) return '—';
        return date.toLocaleDateString('en-IN', { year: 'numeric', month: 'short', day: 'numeric' });
    }

    function text(value) { return String(value || '').trim(); }

    function loadEnquiries() {
        enquiriesState = getStore(ENQUIRIES_KEY, []);
        if (!Array.isArray(enquiriesState)) enquiriesState = [];
    }

    function filteredEnquiries() {
        var q = text(byId('enquirySearchInput').value).toLowerCase();
        var date = byId('enquiryDateFilter').value;
        var status = byId('enquiryStatusFilter').value;
        return enquiriesState.filter(function (item) {
            var hay = (item.name + ' ' + item.email + ' ' + item.phone + ' ' + item.subject + ' ' + item.message).toLowerCase();
            var matchQ = !q || hay.indexOf(q) !== -1;
            var matchDate = !date || String(item.receivedAt || '').indexOf(date) === 0;
            var matchStatus = !status || item.status === status;
            return matchQ && matchDate && matchStatus;
        });
    }

    function statusLabel(status) {
        if (status === 'contacted') return 'Contacted';
        if (status === 'in_progress') return 'In Progress';
        if (status === 'completed') return 'Completed';
        if (status === 'closed') return 'Closed';
        return 'New';
    }

    function renderEnquiryPagination(total) {
        var root = byId('enquiryPagination');
        if (!root) return;
        var pages = Math.max(1, Math.ceil(total / enquiryPageSize));
        if (enquiryPage > pages) enquiryPage = pages;
        if (pages <= 1) {
            root.innerHTML = '';
            return;
        }
        var html = '';
        for (var i = 1; i <= pages; i += 1) {
            html += '<button type="button" class="btn-admin-action' + (i === enquiryPage ? ' is-active' : '') + '" data-enquiry-page="' + i + '">' + i + '</button>';
        }
        root.innerHTML = html;
    }

    function renderEnquiries() {
        var rows = byId('enquiryRows');
        if (!rows) return;
        var list = filteredEnquiries().sort(function (a, b) {
            return new Date(b.receivedAt || 0).getTime() - new Date(a.receivedAt || 0).getTime();
        });
        var total = list.length;
        renderEnquiryPagination(total);
        var start = (enquiryPage - 1) * enquiryPageSize;
        var pageList = list.slice(start, start + enquiryPageSize);
        if (!pageList.length) {
            rows.innerHTML = '<tr><td colspan="7"><div class="table-empty">No enquiries found.</div></td></tr>';
        } else {
            rows.innerHTML = pageList.map(function (item) {
                var index = enquiriesState.findIndex(function (source) { return source.id === item.id; });
                return '' +
                    '<tr>' +
                    '<td><strong>' + text(item.name) + '</strong></td>' +
                    '<td>' + text(item.email) + '</td>' +
                    '<td>' + text(item.phone) + '</td>' +
                    '<td>' + text(item.subject || 'General Enquiry') + '<br><small>' + text(item.message || '').slice(0, 60) + '</small></td>' +
                    '<td>' + formatDate(item.receivedAt) + '</td>' +
                    '<td><select class="form-select form-select-sm" data-enquiry-status="' + index + '">' +
                    '<option value="new"' + (item.status === 'new' ? ' selected' : '') + '>New</option>' +
                    '<option value="contacted"' + (item.status === 'contacted' ? ' selected' : '') + '>Contacted</option>' +
                    '<option value="in_progress"' + (item.status === 'in_progress' ? ' selected' : '') + '>In Progress</option>' +
                    '<option value="completed"' + (item.status === 'completed' ? ' selected' : '') + '>Completed</option>' +
                    '<option value="closed"' + (item.status === 'closed' ? ' selected' : '') + '>Closed</option>' +
                    '</select></td>' +
                    '<td><div class="table-actions"><button type="button" class="btn-admin-action" data-enquiry-view="' + index + '">View</button><button type="button" class="btn-admin-action is-danger" data-enquiry-delete="' + index + '">Delete</button></div></td>' +
                    '</tr>';
            }).join('');
        }
        var count = byId('enquiryRecordCount');
        if (count) count.textContent = total + ' enquiry record(s)';
    }

    function bindEnquiries() {
        var rows = byId('enquiryRows');
        if (!rows) return;
        byId('enquirySearchInput').addEventListener('input', function () { enquiryPage = 1; renderEnquiries(); });
        byId('enquiryDateFilter').addEventListener('change', function () { enquiryPage = 1; renderEnquiries(); });
        byId('enquiryStatusFilter').addEventListener('change', function () { enquiryPage = 1; renderEnquiries(); });
        byId('enquiryPagination').addEventListener('click', function (event) {
            var button = event.target.closest('[data-enquiry-page]');
            if (!button) return;
            enquiryPage = Number(button.getAttribute('data-enquiry-page')) || 1;
            renderEnquiries();
        });

        rows.addEventListener('change', function (event) {
            var statusField = event.target.closest('[data-enquiry-status]');
            if (!statusField) return;
            var index = Number(statusField.getAttribute('data-enquiry-status'));
            if (Number.isNaN(index) || !enquiriesState[index]) return;
            enquiriesState[index].status = statusField.value;
            enquiriesState[index].updatedAt = new Date().toISOString();
            setStore(ENQUIRIES_KEY, enquiriesState);
            dispatchDataUpdated();
            logActivity('Enquiry status updated', statusLabel(statusField.value));
            notify('Enquiry status updated successfully.', 'success');
        });

        rows.addEventListener('click', function (event) {
            var viewBtn = event.target.closest('[data-enquiry-view]');
            var deleteBtn = event.target.closest('[data-enquiry-delete]');
            if (viewBtn) {
                var viewIndex = Number(viewBtn.getAttribute('data-enquiry-view'));
                var item = enquiriesState[viewIndex];
                if (!item) return;
                notify('Enquiry: ' + text(item.message || 'No message available'), 'info');
                return;
            }
            if (deleteBtn) {
                var deleteIndex = Number(deleteBtn.getAttribute('data-enquiry-delete'));
                if (Number.isNaN(deleteIndex) || !enquiriesState[deleteIndex]) return;
                confirmAction({ title: 'Delete Enquiry', message: 'Delete this enquiry record?' }).then(function (ok) {
                    if (!ok) return;
                    enquiriesState.splice(deleteIndex, 1);
                    setStore(ENQUIRIES_KEY, enquiriesState);
                    renderEnquiries();
                    dispatchDataUpdated();
                    logActivity('Enquiry deleted', '');
                    notify('Enquiry deleted successfully.', 'success');
                });
            }
        });
    }

    function renderDashboardWidgets() {
        var blogs = window.VTFBlogData && typeof window.VTFBlogData.getBlogs === 'function' ? window.VTFBlogData.getBlogs() : [];
        var projects = window.VTFProjectsSnapshot;
        var team = window.VTFTeamSnapshot;

        var projectsAvailable = Array.isArray(projects);
        if (!Array.isArray(projects)) projects = [];

        var activeProjects = projects.filter(function (item) {
            var stage = String(item.lifecycleStatus || '').toLowerCase();
            return stage === 'in_progress' || stage === 'planning' || item.status === 'ongoing';
        }).length;
        var completedProjects = projects.filter(function (item) {
            var stage = String(item.lifecycleStatus || '').toLowerCase();
            return stage === 'completed' || item.status === 'delivered';
        }).length;
        var publishedBlogs = blogs.filter(function (item) { return item.status === 'published'; }).length;
        var draftBlogs = blogs.filter(function (item) { return item.status !== 'published'; }).length;

        if (byId('metricTotalProjects')) byId('metricTotalProjects').textContent = projectsAvailable ? String(projects.length) : '--';
        if (byId('metricActiveProjects')) byId('metricActiveProjects').textContent = projectsAvailable ? String(activeProjects) : '--';
        if (byId('metricCompletedProjects')) byId('metricCompletedProjects').textContent = projectsAvailable ? String(completedProjects) : '--';
        if (byId('metricPublishedBlogs')) byId('metricPublishedBlogs').textContent = String(publishedBlogs);
        if (byId('metricDraftBlogs')) byId('metricDraftBlogs').textContent = String(draftBlogs);
        if (byId('metricTeamMembers')) byId('metricTeamMembers').textContent = Array.isArray(team) ? String(team.length) : '--';

        var projectList = byId('dashboardRecentProjects');
        if (projectList) {
            var recentProjects = projects.slice().sort(function (a, b) { return new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0); }).slice(0, 5);
            projectList.innerHTML = recentProjects.length
                ? recentProjects.map(function (item) {
                    var label = statusLabel(item.lifecycleStatus === 'on_hold' ? 'closed' : (item.lifecycleStatus || (item.status === 'delivered' ? 'completed' : 'in_progress')));
                    return '<div class="admin-dashboard-item"><strong>' + text(item.name || 'Project') + '</strong><small>' + text(item.category || item.type || 'General') + ' • ' + label + '</small></div>';
                }).join('')
                : '<div class="table-empty">' + (projectsAvailable ? 'No projects added yet.' : 'Projects unavailable.') + '</div>';
        }

        var timeline = byId('dashboardActivityTimeline');
        if (timeline) {
            var activity = window.VTFAdminUI && typeof window.VTFAdminUI.getActivity === 'function' ? window.VTFAdminUI.getActivity() : [];
            var recentActivity = Array.isArray(activity) ? activity.slice(0, 8) : [];
            timeline.innerHTML = recentActivity.length
                ? recentActivity.map(function (item) {
                    return '<div class="admin-activity-item"><strong>' + text(item.action) + '</strong><small>' + text(item.details) + ' • ' + formatDate(item.at) + '</small></div>';
                }).join('')
                : '<div class="table-empty">No recent activity yet.</div>';
        }
    }

    function bindMetricNavigation() {
        document.querySelectorAll('[data-metric-action]').forEach(function (card) {
            card.addEventListener('click', function () {
                var action = card.getAttribute('data-metric-action');
                var map = {
                    projects: 'projects',
                    ongoing: 'projects',
                    completed: 'projects',
                    published: 'manage',
                    draft: 'manage',
                    team: 'team'
                };
                var target = map[action];
                if (!target) return;
                var button = document.querySelector('.admin-nav-link[data-admin-section="' + target + '"]');
                if (button) button.click();
            });
        });
    }

    function init() {
        if (!document.body.classList.contains('admin-page')) return;
        renderDashboardWidgets();
        bindMetricNavigation();

        document.addEventListener('vtf-admin-data-updated', renderDashboardWidgets);
        window.addEventListener('storage', renderDashboardWidgets);
    }

    document.addEventListener('DOMContentLoaded', init);
})(window, document);
