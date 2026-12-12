(function (window) {
    'use strict';
    var base = window.VTF_API_BASE_URL || '';
    if (!base && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
        base = window.location.protocol + '//' + window.location.hostname + ':3000';
    } else if (!base) base = window.location.origin;

    async function request(path, options) {
        var response = await fetch(base.replace(/\/$/, '') + path, Object.assign({
            cache: 'no-store', credentials: 'include'
        }, options || {}));
        var result;
        try { result = await response.json(); } catch (error) {
            throw new Error('The team service returned an invalid response.');
        }
        if (!result || typeof result !== 'object' || result.success === false || result.error || !response.ok) throw new Error((result && result.error) || 'Team service is unavailable.');
        return result;
    }

    window.VTFTeamAPI = {
        list: function () { return request('/api/team'); },
        adminList: function () { return request('/api/team?admin=1'); },
        save: function (members, version) {
            return request('/api/team', {
                method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-VTF-CSRF': '1' },
                body: JSON.stringify({ members: members, version: version })
            });
        },
        upload: function (blob) {
            if (blob.size > 4 * 1024 * 1024) return Promise.reject(new Error('Image must be 4 MiB or smaller.'));
            return request('/api/team-image', {
                method: 'POST', headers: { 'Content-Type': blob.type, 'X-VTF-CSRF': '1' }, body: blob
            });
        },
        image: async function (id) {
            var response = await fetch(base.replace(/\/$/, '') + '/api/team-image?id=' + encodeURIComponent(id), {
                credentials: 'include', cache: 'no-store'
            });
            if (!response.ok) throw new Error('Unable to load the image for cropping.');
            return response.blob();
        }
    };
})(window);
