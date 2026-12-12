(function (window) {
    'use strict';
    var base = window.VTF_API_BASE_URL || '';
    if (!base && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
        base = window.location.protocol + '//' + window.location.hostname + ':3000';
    } else if (!base) {
        base = window.location.origin;
    }

    async function request(method, id, body, publicRead) {
        var options = { method: method, cache: publicRead ? 'default' : 'no-store', credentials: 'include' };
        if (method !== 'GET') {
            options.headers = { 'X-VTF-CSRF': '1' };
            if (body) {
                options.headers['Content-Type'] = 'application/json';
                options.body = JSON.stringify(body);
            }
        }
        var response = await fetch(base.replace(/\/$/, '') + '/api/pricing-packages' + (id ? '/' + encodeURIComponent(id) : '') + (publicRead ? '?public=1' : ''), options);
        var result = await response.json();
        if (!result || typeof result !== 'object' || result.success === false || result.error || !response.ok) throw new Error((result && result.error) || 'Unable to load pricing packages.');
        if (method === 'DELETE' && result.success !== true) throw new Error('The pricing service returned an invalid response.');
        if ((method === 'POST' || method === 'PUT') && (!result.id || result.id !== (id || body.id))) throw new Error('The pricing service returned an invalid response.');
        return result;
    }
    window.VTFPricingAPI = {
        specificationLines: function (specs) {
            if (!Array.isArray(specs)) return [];
            return specs.reduce(function (lines, spec) {
                if (typeof spec !== 'string') return lines;
                spec.split(/\r\n|\r|\n/).forEach(function (line) {
                    var value = line.trim();
                    if (value) lines.push(value);
                });
                return lines;
            }, []);
        },
        list: function (publicRead) { return request('GET', '', null, publicRead === true); },
        create: function (body) { return request('POST', '', body); },
        update: function (id, body) { return request('PUT', id, body); },
        remove: function (id) { return request('DELETE', id); }
    };
})(window);
