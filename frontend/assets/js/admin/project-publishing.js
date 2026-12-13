(function (window, document) {
    'use strict';
    var base = window.VTF_API_BASE_URL || '';
    if (!base && (location.hostname === 'localhost' || location.hostname === '127.0.0.1'))
        base = location.protocol + '//' + location.hostname + ':3000';
    else if (!base) base = location.origin;
    var rows = [], projects = [];
    var select = document.getElementById('projectPublishingProject');
    var form = document.getElementById('projectPublishingForm');
    var status = document.getElementById('projectPublishingStatus');
    var reload = document.getElementById('projectPublishingReload');
    function byId(id) { return document.getElementById('projectPublishing' + id); }
    async function request(path, options) {
        var response = await fetch(base.replace(/\/$/, '') + path, Object.assign({ credentials: 'include', cache: 'no-store' }, options || {}));
        var data = await response.json();
        if (!response.ok || !data || data.error) throw new Error(data && data.error || 'Project publishing is unavailable.');
        return data;
    }
    function populate() {
        var project = projects.find(function (item) { return item.id === select.value; });
        var record = rows.find(function (item) { return item.project_id === select.value; });
        byId('Slug').value = record ? record.slug : project ? project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : '';
        byId('Title').value = record ? record.seo_title : '';
        byId('Description').value = record ? record.seo_description : '';
        byId('Published').checked = Boolean(record && record.published);
    }
    async function load() {
        reload.disabled = true;
        status.textContent = 'Loading saved projects...';
        try {
            var result = await Promise.all([window.VTFProjectsAPI.adminList(), request('/api/projects?publication=1&admin=1')]);
            projects = result[0].projects;
            rows = result[1];
            if (!Array.isArray(rows)) throw new Error('Invalid publishing response.');
            select.replaceChildren(new Option('Select a project', ''));
            projects.forEach(function (project) { select.add(new Option(project.name + ' - ' + project.location, project.id)); });
            populate();
            status.textContent = 'Select a saved project. Publishing settings do not change the existing project listing.';
        } catch (error) {
            status.textContent = 'Unable to load project publishing: ' + error.message;
        } finally { reload.disabled = false; }
    }
    reload.addEventListener('click', load);
    select.addEventListener('change', populate);
    form.addEventListener('submit', async function (event) {
        event.preventDefault();
        var button = form.querySelector('button[type="submit"]');
        button.disabled = true;
        try {
            var saved = await request('/api/projects?publication=1', { method: 'PUT',
                headers: { 'Content-Type': 'application/json', 'X-VTF-CSRF': '1' },
                body: JSON.stringify({ project_id: select.value, slug: byId('Slug').value.trim(),
                    seo_title: byId('Title').value.trim(), seo_description: byId('Description').value.trim(),
                    published: byId('Published').checked }) });
            rows = rows.filter(function (item) { return item.project_id !== saved.project_id; });
            rows.push(saved);
            status.textContent = saved.published ? 'Individual project page published.' : 'Individual project page unpublished.';
        } catch (error) {
            status.textContent = 'Unable to save: ' + error.message;
        } finally { button.disabled = false; }
    });
})(window, document);
