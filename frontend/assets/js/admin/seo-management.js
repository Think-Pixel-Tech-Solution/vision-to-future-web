(function (window, document) {
    'use strict';
    var base = window.VTF_API_BASE_URL || '';
    if (!base && (location.hostname === 'localhost' || location.hostname === '127.0.0.1'))
        base = location.protocol + '//' + location.hostname + ':3000';
    else if (!base) base = location.origin;
    var rows = [], loaded = false;
    function el(name) { return document.getElementById('seo' + name); }
    async function request(path, options) {
        var response = await fetch(base.replace(/\/$/, '') + path, Object.assign({ credentials: 'include', cache: 'no-store' }, options || {}));
        var data = await response.json();
        if (!response.ok || !data || data.error) throw new Error(data && data.error || 'SEO service unavailable.');
        return data;
    }
    function preview() {
        var title = el('Title').value.trim(), description = el('Description').value.trim();
        el('TitleCount').textContent = title.length + ' characters';
        el('DescriptionCount').textContent = description.length + ' characters';
        el('PreviewUrl').textContent = el('Canonical').value;
        el('PreviewTitle').textContent = title || 'Missing title';
        el('PreviewDescription').textContent = description || 'Missing description';
        var warnings = [];
        if (!title || !description) warnings.push('Title and description are required.');
        else if (title.length > 60 || description.length > 160) warnings.push('Long metadata may be truncated in search results.');
        if (el('Index').value === 'noindex') warnings.push('No index can remove this page from search results.');
        if (!el('Published').checked) warnings.push('These settings are not published; the default metadata remains active.');
        el('Warnings').textContent = warnings.join(' ');
    }
    function populate() {
        var row = rows.find(function (item) { return item.page_path === el('Path').value; });
        el('Canonical').value = 'https://vfassociates.com' + el('Path').value;
        el('Title').value = row ? row.seo_title : '';
        el('Description').value = row ? row.meta_description : '';
        var robots = row ? row.robots_directive.split(', ') : ['index', 'follow'];
        el('Index').value = robots[0]; el('Follow').value = robots[1];
        el('OgTitle').value = row ? row.og_title : '';
        el('OgDescription').value = row ? row.og_description : '';
        el('OgImage').value = row ? row.og_image : '';
        el('Twitter').value = row ? row.twitter_card : 'summary';
        el('Published').checked = Boolean(row && row.published);
        el('Media').value = '';
        preview();
    }
    el('Reload').addEventListener('click', async function () {
        this.disabled = true;
        try {
            var result = await request('/api/homepage-stats?seo=1&admin=1');
            if (!Array.isArray(result)) throw new Error('Invalid SEO settings response.');
            rows = result;
            loaded = true;
            populate();
            el('Status').textContent = 'Settings loaded. Pages without saved settings use their original metadata.';
        } catch (error) {
            loaded = false;
            el('Status').textContent = 'Unable to load settings: ' + error.message;
        } finally { this.disabled = false; }
    });
    el('Path').addEventListener('change', populate);
    el('Form').addEventListener('input', preview);
    el('Form').addEventListener('change', preview);
    el('Media').addEventListener('change', function () { if (this.value) el('OgImage').value = this.value; });
    el('MediaLoad').addEventListener('click', async function () {
        this.disabled = true;
        try {
            var media = await request('/api/blog-media');
            if (!Array.isArray(media)) throw new Error('Invalid media response.');
            el('Media').replaceChildren(new Option('Use the URL above or the default logo', ''));
            media.filter(function (item) {
                return typeof item.content_type === 'string' && item.content_type.indexOf('image/') === 0 &&
                    typeof item.public_url === 'string' && item.public_url.indexOf('https://') === 0;
            }).forEach(function (item) { el('Media').add(new Option(item.file_name, item.public_url)); });
            el('Status').textContent = 'Existing blog images loaded.';
        } catch (error) { el('Status').textContent = 'Unable to load media: ' + error.message; }
        finally { this.disabled = false; }
    });
    el('Form').addEventListener('submit', async function (event) {
        event.preventDefault();
        if (!loaded) { el('Status').textContent = 'Load settings before saving.'; return; }
        var button = this.querySelector('button[type="submit"]');
        button.disabled = true;
        try {
            var data = await request('/api/homepage-stats?seo=1', { method: 'PUT',
                headers: { 'Content-Type': 'application/json', 'X-VTF-CSRF': '1' },
                body: JSON.stringify({ page_path: el('Path').value, seo_title: el('Title').value.trim(),
                    meta_description: el('Description').value.trim(), robots_directive: el('Index').value + ', ' + el('Follow').value,
                    og_title: el('OgTitle').value.trim(), og_description: el('OgDescription').value.trim(),
                    og_image: el('OgImage').value.trim(), twitter_card: el('Twitter').value, published: el('Published').checked }) });
            rows = rows.filter(function (item) { return item.page_path !== data.page_path; });
            rows.push(data); populate();
            el('Status').textContent = data.published ? 'SEO settings saved and published.' : 'SEO settings saved as unpublished.';
        } catch (error) { el('Status').textContent = 'Unable to save: ' + error.message; }
        finally { button.disabled = false; }
    });
    populate();
})(window, document);
