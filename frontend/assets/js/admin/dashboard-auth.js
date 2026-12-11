(function () {
    'use strict';
    var scripts = [
        '../assets/js/common/bootstrap.bundle.min.js',
        '../assets/js/common/pricing-api.js?v=2',
        '../assets/js/common/homepage-stats-api.js?v=1',
        '../assets/js/common/team-api.js?v=2',
        '../assets/js/common/projects-api.js?v=2',
        '../assets/js/admin/admin-ui-kit.js?v=3',
        '../assets/js/blog/blog-data.js?v=2',
        '../assets/js/blog/blog-api-data.js?v=2',
        '../assets/js/blog/blog-admin.js?v=3',
        '../assets/js/admin/admin-unified.js?v=8',
        '../assets/js/admin/admin-shell.js?v=4',
        '../assets/js/admin/admin-overview.js?v=1'
    ];

    function loadScript(src) {
        return new Promise(function (resolve, reject) {
            var script = document.createElement('script');
            script.src = src;
            script.onload = resolve;
            script.onerror = function () { reject(new Error('Could not load dashboard scripts.')); };
            document.body.appendChild(script);
        });
    }

    async function runCleanup(manual) {
        var button = document.getElementById('retryMediaCleanupBtn');
        var status = document.getElementById('mediaCleanupStatus');
        if (button && button.disabled) return;
        if (button) button.disabled = true;
        if (manual && status) status.textContent = 'Checking cleanup jobs...';
        try {
            var result = await window.VTFAdminAuth.cleanup();
            if (result.status !== 200) throw new Error(result.data.error || 'Cleanup failed.');
            var data = result.data;
            if (!status) {
                if (data.legacyBlocked || data.schemaBlocked || data.failed || data.manualReview)
                    console.warn('[media-cleanup] Cleanup requires administrator review.');
                return;
            }
            if (data.legacyBlocked) {
                status.textContent = 'Cleanup paused: migrate legacy image URLs first. ' +
                    (data.legacyUrls || []).map(function (item) {
                        return item.source + ' (' + item.record_id + '): ' + item.url;
                    }).join(' | ') + ((data.legacyUrls || []).length === 50 ? ' (Showing the first 50.)' : '');
            } else if (data.schemaBlocked) {
                status.textContent = 'Cleanup paused: an unrecognized media reference exists in the database.';
            } else if (manual || data.failed || data.manualReview) {
                status.textContent = 'Cleanup: ' + data.processed + ' completed, ' + data.failed +
                    ' failed, ' + data.waiting + ' waiting, ' + data.manualReview + ' need manual review.';
            }
        } catch (error) {
            if (status) status.textContent = 'Cleanup unavailable: ' + error.message;
            else console.error('[media-cleanup] Cleanup unavailable: ' + error.message);
        } finally {
            if (button) button.disabled = false;
        }
    }

    async function start() {
        try {
            var result = await window.VTFAdminAuth.me();
            if (result.status === 401) {
                window.location.replace('login.html');
                return;
            }
            if (result.status !== 200 || !result.data.authenticated) {
                throw new Error('Authentication service is unavailable.');
            }
            if (document.readyState === 'loading') {
                await new Promise(function (resolve) {
                    document.addEventListener('DOMContentLoaded', resolve, { once: true });
                });
            }
            for (var i = 0; i < scripts.length; i += 1) await loadScript(scripts[i]);
            document.dispatchEvent(new Event('DOMContentLoaded', { bubbles: true }));
            document.getElementById('adminAuthStatus').hidden = true;
            document.getElementById('adminDashboard').hidden = false;
            runCleanup(false);
        } catch (error) {
            var status = document.getElementById('adminAuthStatus');
            status.textContent = 'Unable to verify your session or load the dashboard. Refresh to try again.';
            status.setAttribute('role', 'alert');
        }
    }

    document.getElementById('adminLogout').addEventListener('click', async function () {
        var button = this;
        button.disabled = true;
        try {
            var result = await window.VTFAdminAuth.logout();
            if (result.status !== 200) throw new Error(result.data.error || 'Logout failed.');
            window.location.replace('login.html');
        } catch (error) {
            document.getElementById('adminNotice').textContent =
                error.message || 'Unable to reach the authentication service.';
            button.disabled = false;
        }
    });

    var cleanupButton = document.getElementById('retryMediaCleanupBtn');
    if (cleanupButton) cleanupButton.addEventListener('click', function () { runCleanup(true); });
    start();
})();
