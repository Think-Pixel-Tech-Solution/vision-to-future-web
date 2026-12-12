(function (window) {
    'use strict';
    var base = window.VTF_API_BASE_URL || '';
    if (!base && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'))
        base = window.location.protocol + '//' + window.location.hostname + ':3000';
    else if (!base) base = window.location.origin;
    async function request(path, options) {
        var response = await fetch(base.replace(/\/$/, '') + path, Object.assign({ credentials: 'include', cache: 'no-store' }, options || {}));
        var data;
        try { data = await response.json(); } catch (error) { throw new Error('The project service returned an invalid response.'); }
        if (!data || typeof data !== 'object' || data.success === false || data.error || !response.ok) throw new Error((data && data.error) || 'Project service unavailable.');
        return data;
    }
    function normalize(p) {
        var media = Array.isArray(p.media) ? p.media : [];
        function url(m) { return m.public_url || m.legacy_url || ''; }
        var cover = media.find(function (m) { return m.media_role === 'cover'; });
        return {
            id: p.id, name: p.name, location: p.location, category: p.category, type: p.type,
            createdAt: p.created_at, updatedAt: p.updated_at,
            status: p.status, lifecycleStatus: p.lifecycle_status, progress: p.progress,
            progressPercent: Number(p.progress_percent), description: p.description,
            builtUpArea: p.built_up_area, featured: p.featured, image: cover ? url(cover) : '',
            galleryImages: media.filter(function (m) { return m.media_role === 'gallery'; }).map(url),
            finalImages: media.filter(function (m) { return m.media_role === 'final'; }).map(url),
            media: media, completionDate: p.completion_date, overview: p.overview,
            workDescription: p.work_description, objectives: p.objectives, designFeatures: p.design_features,
            highlights: p.highlights, plotArea: p.plot_area, floors: p.floors, constructionType: p.construction_type,
            keyMaterials: p.key_materials, latestUpdate: p.latest_update, handoverInfo: p.handover_info,
            progressUpdates: (p.updates || []).map(function (u) {
                return { date: u.update_date, text: u.update_text, image: u.public_url || u.legacy_image_url || '' };
            })
        };
    }
    window.VTFProjectsAPI = {
        list: async function () { return (await request('/api/projects?public=1', { cache: 'default' })).map(normalize); },
        adminList: async function () { var r = await request('/api/projects?admin=1'); return { version: r.version, projects: r.projects.map(normalize) }; },
        save: function (projects, version) { return request('/api/projects', { method: 'PUT',
            headers: { 'Content-Type': 'application/json', 'X-VTF-CSRF': '1' }, body: JSON.stringify({ projects: projects, version: version }) }); },
        upload: function (blob) {
            if (blob.size > 4 * 1024 * 1024) return Promise.reject(new Error('Image must be 4 MiB or smaller.'));
            return request('/api/project-image', { method: 'POST',
            headers: { 'Content-Type': blob.type, 'X-VTF-CSRF': '1' }, body: blob }); },
        image: async function (id) {
            var r = await fetch(base.replace(/\/$/, '') + '/api/project-image?id=' + encodeURIComponent(id), { credentials: 'include', cache: 'no-store' });
            if (!r.ok) throw new Error('Unable to load the image for cropping.');
            return r.blob();
        },
        normalize: normalize
    };
})(window);
