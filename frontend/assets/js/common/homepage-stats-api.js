(function (window) {
    'use strict';
    var base = window.VTF_API_BASE_URL || '';
    if (!base && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
        base = window.location.protocol + '//' + window.location.hostname + ':3000';
    } else if (!base) {
        base = window.location.origin;
    }
    async function request(method, stats) {
        var options = { method: method, cache: 'no-store', credentials: 'include' };
        if (method !== 'GET') {
            options.headers = { 'X-VTF-CSRF': '1' };
            if (stats) {
                options.headers['Content-Type'] = 'application/json';
                options.body = JSON.stringify({ stats: stats });
            }
        }
        var response = await fetch(base.replace(/\/$/, '') + '/api/homepage-stats', options);
        var result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Unable to load website statistics.');
        return result;
    }
    window.VTFHomepageStatsAPI = {
        list: function () { return request('GET'); },
        save: function (stats) { return request('PUT', stats); },
        clear: function () { return request('DELETE'); }
    };
})(window);
