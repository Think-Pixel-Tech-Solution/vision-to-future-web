(function (window) {
    'use strict';
    var base = window.VTF_API_BASE_URL || '';
    if (!base && (location.hostname === 'localhost' || location.hostname === '127.0.0.1'))
        base = location.protocol + '//' + location.hostname + ':3000';
    else if (!base) base = location.origin;
    var posts = [], categories = [], media = [], version = '', categoryVersion = '';
    var helper = window.VTFBlogData;
    var pendingFinalizations = new WeakMap();
    async function uploadContentType(file) {
        if (!file.type.startsWith('image/')) return file.type;
        var bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
        if (bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
        if (bytes.length >= 8 && [137,80,78,71,13,10,26,10].every(function (value, index) {
            return bytes[index] === value;
        })) return 'image/png';
        if (bytes.length >= 12 && String.fromCharCode.apply(null, bytes.subarray(0,4)) === 'RIFF' &&
            String.fromCharCode.apply(null, bytes.subarray(8,12)) === 'WEBP') return 'image/webp';
        throw new Error('The image contents are not a supported JPG, PNG or WebP file. Export the image in a supported format and select it again.');
    }
    async function request(path, options) {
        var r = await fetch(base.replace(/\/$/, '') + path, Object.assign({ credentials:'include', cache:'no-store' }, options || {}));
        var data;
        try { data = await r.json(); } catch (error) { throw new Error('The blog service returned an invalid response.'); }
        if (!data || typeof data !== 'object' || data.success === false || data.error || !r.ok) {
            var error = new Error((data && data.error) || 'Blog service is unavailable.');
            error.status = r.status;
            throw error;
        }
        return data;
    }
    function write(path, data) {
        return request(path, { method:'POST', headers:{ 'Content-Type':'application/json', 'X-VTF-CSRF':'1' }, body:JSON.stringify(data) });
    }
    function normalize(p) {
        var items = (p.media || []).map(function (m) {
            return { source:'asset', url:m.public_url || m.legacy_url || '', mediaId:m.media_asset_id || null,
                rowId:m.id || null, type:m.media_type, role:m.media_role, contentType:m.content_type };
        });
        return { id:p.id, title:p.title, slug:p.slug, shortDescription:p.short_description || '', contentHtml:p.content_html || '',
            categoryId:p.category_id || '', author:p.author || '', status:p.status, publishedAt:p.published_at,
            createdAt:p.created_at, updatedAt:p.updated_at, seoTitle:p.seo_title || '', seoDescription:p.seo_description || '',
            featuredMedia:items.find(function (m) { return m.role === 'featured'; }) || null,
            additionalMedia:items.filter(function (m) { return m.role === 'image'; }),
            videoMedia:items.filter(function (m) { return m.role === 'video'; }),
            unsupportedMedia:items.some(function (m) {
                return !['featured','image','video'].includes(m.role) || !m.url ||
                    (m.role === 'image' && m.type !== 'image') || (m.role === 'video' && m.type !== 'video');
            }) || items.filter(function (m) { return m.role === 'featured'; }).length > 1 };
    }
    function takeSnapshot(snapshot) {
        if (!snapshot || typeof snapshot.version !== 'string' || !Array.isArray(snapshot.posts)) throw new Error('The blog service returned an invalid response.');
        version = snapshot.version;
        posts = snapshot.posts.map(normalize);
    }
    function takeCategorySnapshot(snapshot) {
        if (!snapshot || typeof snapshot.version !== 'string' || !Array.isArray(snapshot.categories)) throw new Error('The category service returned an invalid response.');
        categories = snapshot.categories;
        categoryVersion = snapshot.version;
    }
    function asset(m) {
        return { id:m.id, name:m.file_name, dataUrl:m.public_url, type:m.content_type,
            kind:m.content_type.indexOf('video/') === 0 ? 'video' : 'image', size:m.file_size, createdAt:m.created_at };
    }
    function payload(p) {
        if (p.featuredMedia && p.featuredMedia.type !== 'image') {
            throw new Error('Replace or remove the video cover before saving. Blog covers must be images.');
        }
        var existing = p.id && posts.find(function (item) { return item.id === p.id; });
        if (existing && existing.unsupportedMedia) throw new Error('This blog has unsupported or missing media records; resolve them before saving.');
        var list = [];
        function add(m, role) {
            if (!m) return;
            list.push({ id:m.rowId || null, media_asset_id:m.mediaId || null, role:role, type:m.type });
        }
        add(p.featuredMedia,'featured');
        (p.additionalMedia || []).forEach(function (m) { add(m,'image'); });
        (p.videoMedia || []).forEach(function (m) { add(m,'video'); });
        return { id:p.id || null, title:p.title, slug:helper.slugify(p.slug || p.title),
            short_description:p.shortDescription || '', content_html:p.contentHtml, category_id:p.categoryId || null,
            author:p.author, status:p.status, seo_title:p.seoTitle || '', seo_description:p.seoDescription || '', media:list };
    }
    var api = {
        slugify:helper.slugify, formatBytes:helper.formatBytes,
        initDemoData:function () {},
        load:async function (admin) {
            if (!admin) {
                var publicResults = await Promise.allSettled([
                    request('/api/blogs?public=1', { cache:'default' }),
                    request('/api/blog-categories?public=1', { cache:'default' })
                ]);
                if (publicResults[1].status === 'fulfilled') categories = publicResults[1].value;
                else console.error('[blogs] Unable to load categories:', publicResults[1].reason);
                if (publicResults[0].status === 'rejected') throw publicResults[0].reason;
                posts = publicResults[0].value.map(normalize);
                media = [];
                return;
            }
            var result = await Promise.all([request('/api/blogs' + (admin ? '?admin=1' : '?public=1'), admin ? {} : { cache:'default' }),
                request('/api/blog-categories' + (admin ? '?admin=1' : '?public=1'), admin ? {} : { cache:'default' }),
                admin ? request('/api/blog-media') : Promise.resolve([])]);
            if (admin) { takeSnapshot(result[0]); takeCategorySnapshot(result[1]); }
            else { posts = result[0].map(normalize); categories = result[1]; }
            media = result[2].map(asset);
        },
        getBlogs:function () { return posts.slice().sort(function (a,b) { return new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt); }); },
        getPublishedBlogs:function () { return api.getBlogs().filter(function (p) { return p.status === 'published'; }); },
        getBlogById:function (id) { return posts.find(function (p) { return p.id === id; }) || null; },
        getBlogBySlug:function (slug) { return posts.find(function (p) { return p.slug === slug; }) || null; },
        getCategories:function () { return categories.slice(); },
        saveBlog:async function (post) { takeSnapshot(await write('/api/blogs',{action:'save',post:payload(post),version:version})); },
        deleteBlog:async function (id) { takeSnapshot(await write('/api/blogs',{action:'delete',post:{id:id},version:version})); },
        setBlogStatus:async function (id,status) {
            var post = api.getBlogById(id);
            if (!post) throw new Error('Blog not found.');
            await api.saveBlog(Object.assign({},post,{status:status}));
        },
        saveCategory:async function (p) {
            var snap = await write('/api/blog-categories',{action:p.id ? 'update' : 'create',id:p.id || null,name:p.name,version:categoryVersion});
            takeCategorySnapshot(snap);
        },
        deleteCategory:async function (id) {
            var snap = await write('/api/blog-categories',{action:'delete',id:id,name:null,version:categoryVersion});
            takeCategorySnapshot(snap);
        },
        refreshBlogs:async function () { takeSnapshot(await request('/api/blogs?admin=1')); },
        listMedia:function (kind) { return Promise.resolve(media.filter(function (m) { return !kind || m.kind === kind; })); },
        getMediaById:function (id) { return Promise.resolve(media.find(function (m) { return m.id === id; }) || null); },
        deleteMedia:async function (id) {
            var result = await write('/api/blog-media',{action:'delete',id:id});
            if (result.queued !== true) throw new Error('The media service returned an invalid response.');
            media = media.filter(function (m) { return m.id !== id; });
        },
        addMediaFiles:async function (files, onUploaded) {
            var records = [];
            for (var file of Array.from(files)) {
                var contentType = await uploadContentType(file);
                var prepared = pendingFinalizations.get(file);
                if (!prepared) {
                    prepared = await write('/api/blog-media',{action:'prepare',type:contentType,size:file.size});
                    var uploaded;
                    try { uploaded = await fetch(prepared.url,{method:'PUT',headers:{'Content-Type':contentType},body:file}); }
                    catch (error) { throw new Error('R2 upload failed. Check your connection and bucket CORS configuration.'); }
                    if (!uploaded.ok) throw new Error('R2 upload failed. Check your connection and bucket CORS configuration.');
                    pendingFinalizations.set(file,prepared);
                }
                var details = {action:'complete',id:prepared.id,type:contentType,size:file.size};
                var result;
                try { result = await write('/api/blog-media',details); }
                catch (error) {
                    if (error.status && error.status < 500) throw error;
                    result = await write('/api/blog-media',details);
                }
                pendingFinalizations.delete(file);
                var record = asset(result);
                if (!media.some(function (item) { return item.id === record.id; })) media.unshift(record);
                records.push(record);
                if (onUploaded) onUploaded(record);
            }
            return records;
        }
    };
    window.VTFBlogData = api;
})(window);
