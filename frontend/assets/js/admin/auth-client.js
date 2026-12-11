(function (window) {
    'use strict';

    var base = window.VTF_API_BASE_URL || '';
    if (!base && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
        base = window.location.protocol + '//' + window.location.hostname + ':3000';
    } else if (!base) {
        base = window.location.origin;
    }

    async function request(path, options) {
        var response = await fetch(base.replace(/\/$/, '') + path, Object.assign({
            credentials: 'include',
            cache: 'no-store'
        }, options || {}));
        var data = await response.json();
        return { status: response.status, data: data };
    }

    window.VTFAdminAuth = {
        me: function () { return request('/api/auth/me'); },
        login: function (username, password) {
            return request('/api/auth/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-VTF-CSRF': '1' },
                body: JSON.stringify({ username: username, password: password })
            });
        },
        logout: function () {
            return request('/api/auth/logout', {
                method: 'POST',
                headers: { 'X-VTF-CSRF': '1' }
            });
        },
        cleanup: function () {
            return request('/api/internal/media-cleanup', {
                method: 'POST',
                headers: { 'X-VTF-CSRF': '1' }
            });
        }
    };
})(window);
