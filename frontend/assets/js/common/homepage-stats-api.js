(function (window) {
    'use strict';
    var base = window.VTF_API_BASE_URL || '';
    if (!base && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
        base = window.location.protocol + '//' + window.location.hostname + ':3000';
    } else if (!base) {
        base = window.location.origin;
    }
    async function request(method, stats, publicRead) {
        var options = { method: method, cache: publicRead ? 'default' : 'no-store', credentials: 'include' };
        if (method !== 'GET') {
            options.headers = { 'X-VTF-CSRF': '1' };
            if (stats) {
                options.headers['Content-Type'] = 'application/json';
                options.body = JSON.stringify({ stats: stats });
            }
        }
        var response = await fetch(base.replace(/\/$/, '') + '/api/homepage-stats' + (publicRead ? '?public=1' : ''), options);
        var result = await response.json();
        if (!result || typeof result !== 'object' || result.success === false || result.error || !response.ok) throw new Error((result && result.error) || 'Unable to load website statistics.');
        if (method === 'DELETE' && result.success !== true) throw new Error('The statistics service returned an invalid response.');
        if (method !== 'DELETE' && !Array.isArray(result)) throw new Error('The statistics service returned an invalid response.');
        return result;
    }
    window.VTFHomepageStatsAPI = {
        list: function (publicRead) { return request('GET', null, publicRead === true); },
        save: function (stats) { return request('PUT', stats); },
        clear: function () { return request('DELETE'); }
    };
})(window);
