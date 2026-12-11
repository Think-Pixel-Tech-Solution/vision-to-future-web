/* =========================================================
   Vision To Future — Blog Data Layer (Frontend Demo)
   localStorage + IndexedDB only (no backend)
   ========================================================= */
(function (window) {
    'use strict';

    var BLOGS_KEY = 'vtf_blog_posts_v1';
    var CATEGORIES_KEY = 'vtf_blog_categories_v1';
    var DB_NAME = 'vtf_blog_media_v1';
    var DB_VERSION = 1;
    var MEDIA_STORE = 'media';

    var memoryStore = {};

    function uid(prefix) {
        return (prefix || 'id') + '-' + Date.now() + '-' + Math.floor(Math.random() * 100000);
    }

    function slugify(value) {
        return String(value || '')
            .toLowerCase()
            .trim()
            .replace(/[^a-z0-9\s-]/g, '')
            .replace(/\s+/g, '-')
            .replace(/-+/g, '-')
            .replace(/^-|-$/g, '');
    }

    function parseJSON(raw, fallback) {
        if (raw === null || raw === undefined || raw === '') return fallback;
        try {
            var parsed = JSON.parse(raw);
            return parsed === null ? fallback : parsed;
        } catch (error) {
            return fallback;
        }
    }

    function storageGet(key) {
        try {
            return localStorage.getItem(key);
        } catch (error) {
            return Object.prototype.hasOwnProperty.call(memoryStore, key) ? memoryStore[key] : null;
        }
    }

    function storageSet(key, value) {
        try {
            localStorage.setItem(key, value);
        } catch (error) {
            memoryStore[key] = String(value);
        }
    }

    function getBlogs() {
        return parseJSON(storageGet(BLOGS_KEY), []);
    }

    function saveBlogs(items) {
        storageSet(BLOGS_KEY, JSON.stringify(items || []));
    }

    function getCategories() {
        return parseJSON(storageGet(CATEGORIES_KEY), []);
    }

    function saveCategories(items) {
        storageSet(CATEGORIES_KEY, JSON.stringify(items || []));
    }

    function ensureUniqueSlug(desired, exceptId) {
        var source = slugify(desired || 'blog-post') || 'blog-post';
        var blogs = getBlogs();
        var test = source;
        var i = 2;
        while (blogs.some(function (post) { return post.slug === test && post.id !== exceptId; })) {
            test = source + '-' + i;
            i += 1;
        }
        return test;
    }

    function openDB() {
        return new Promise(function (resolve, reject) {
            var request = indexedDB.open(DB_NAME, DB_VERSION);
            request.onupgradeneeded = function (event) {
                var db = event.target.result;
                if (!db.objectStoreNames.contains(MEDIA_STORE)) {
                    var store = db.createObjectStore(MEDIA_STORE, { keyPath: 'id' });
                    store.createIndex('kind', 'kind', { unique: false });
                    store.createIndex('createdAt', 'createdAt', { unique: false });
                }
            };
            request.onsuccess = function () { resolve(request.result); };
            request.onerror = function () { reject(request.error || new Error('Failed to open media DB')); };
        });
    }

    function putMediaRecord(record) {
        return openDB().then(function (db) {
            return new Promise(function (resolve, reject) {
                var tx = db.transaction(MEDIA_STORE, 'readwrite');
                tx.objectStore(MEDIA_STORE).put(record);
                tx.oncomplete = function () { db.close(); resolve(record); };
                tx.onerror = function () { db.close(); reject(tx.error || new Error('Unable to save media')); };
            });
        });
    }

    function readFileAsDataURL(file, onProgress) {
        return new Promise(function (resolve, reject) {
            var reader = new FileReader();
            reader.onload = function () { resolve(reader.result); };
            reader.onerror = function () { reject(reader.error || new Error('Unable to read file')); };
            reader.onprogress = function (event) {
                if (onProgress && event.lengthComputable) {
                    onProgress(Math.max(3, Math.min(98, Math.round((event.loaded / event.total) * 100))));
                }
            };
            reader.readAsDataURL(file);
        });
    }

    function inferMediaKind(type) {
        if (String(type || '').indexOf('video/') === 0) return 'video';
        return 'image';
    }

    function validFile(file) {
        if (!file || !file.type) return false;
        var t = file.type.toLowerCase();
        return (
            t === 'image/jpeg' ||
            t === 'image/jpg' ||
            t === 'image/png' ||
            t === 'image/webp' ||
            t === 'video/mp4' ||
            t === 'video/webm' ||
            t === 'video/quicktime'
        );
    }

    function formatBytes(bytes) {
        if (!bytes) return '0 B';
        var units = ['B', 'KB', 'MB', 'GB'];
        var value = bytes;
        var idx = 0;
        while (value >= 1024 && idx < units.length - 1) {
            value = value / 1024;
            idx += 1;
        }
        return value.toFixed(idx === 0 ? 0 : 1) + ' ' + units[idx];
    }

    function seedInitialData() {
        var categories = getCategories();
        if (!Array.isArray(categories)) saveCategories([]);

        var blogs = getBlogs();
        if (!Array.isArray(blogs)) saveBlogs([]);
    }

    var API = {
        initDemoData: function () {
            seedInitialData();
        },
        slugify: slugify,
        formatBytes: formatBytes,
        ensureUniqueSlug: ensureUniqueSlug,
        getCategories: function () {
            return getCategories();
        },
        saveCategory: function (payload) {
            var categories = getCategories();
            var isEdit = payload && payload.id && categories.some(function (item) { return item.id === payload.id; });
            var name = String((payload && payload.name) || '').trim();
            if (!name) throw new Error('Category name is required');
            var id = isEdit ? payload.id : slugify(name);
            var exists = categories.some(function (item) { return item.id === id && item.id !== payload.id; });
            if (exists) id = id + '-' + Math.floor(Math.random() * 1000);
            if (isEdit) {
                categories = categories.map(function (item) {
                    return item.id === payload.id ? { id: payload.id, name: name } : item;
                });
            } else {
                categories.push({ id: id, name: name });
            }
            saveCategories(categories);
            return categories;
        },
        deleteCategory: function (id) {
            var categories = getCategories().filter(function (item) { return item.id !== id; });
            saveCategories(categories);
            var blogs = getBlogs().map(function (post) {
                if (post.categoryId === id) post.categoryId = '';
                return post;
            });
            saveBlogs(blogs);
            return categories;
        },
        getBlogs: function () {
            return getBlogs().sort(function (a, b) {
                return new Date(b.updatedAt || b.createdAt || 0).getTime() - new Date(a.updatedAt || a.createdAt || 0).getTime();
            });
        },
        getPublishedBlogs: function () {
            return API.getBlogs()
                .filter(function (post) { return post.status === 'published'; })
                .sort(function (a, b) {
                    return new Date(b.publishedAt || b.updatedAt || b.createdAt || 0).getTime() - new Date(a.publishedAt || a.updatedAt || a.createdAt || 0).getTime();
                });
        },
        getBlogById: function (id) {
            return API.getBlogs().find(function (post) { return post.id === id; }) || null;
        },
        getBlogBySlug: function (slug) {
            return API.getBlogs().find(function (post) { return post.slug === slug; }) || null;
        },
        saveBlog: function (payload) {
            var blogs = getBlogs();
            var existing = payload.id ? blogs.find(function (item) { return item.id === payload.id; }) : null;
            var now = new Date().toISOString();
            var status = payload.status === 'published' ? 'published' : 'draft';
            var slug = ensureUniqueSlug(payload.slug || payload.title, payload.id);
            var blog = {
                id: payload.id || uid('blog'),
                title: String(payload.title || '').trim(),
                slug: slug,
                shortDescription: String(payload.shortDescription || '').trim(),
                contentHtml: String(payload.contentHtml || '').trim(),
                categoryId: String(payload.categoryId || ''),
                author: String(payload.author || '').trim(),
                status: status,
                publishedAt: status === 'published' ? (existing && existing.publishedAt ? existing.publishedAt : now) : '',
                createdAt: existing ? existing.createdAt : now,
                updatedAt: now,
                featuredMedia: payload.featuredMedia || null,
                additionalMedia: Array.isArray(payload.additionalMedia) ? payload.additionalMedia : [],
                videoMedia: Array.isArray(payload.videoMedia) ? payload.videoMedia : [],
                seoTitle: String(payload.seoTitle || '').trim(),
                seoDescription: String(payload.seoDescription || '').trim()
            };
            if (!blog.title) throw new Error('Blog title is required');
            if (!blog.contentHtml) throw new Error('Blog content is required');
            if (!blog.author) throw new Error('Author name is required');

            var updated = existing
                ? blogs.map(function (item) { return item.id === blog.id ? blog : item; })
                : blogs.concat([blog]);

            saveBlogs(updated);
            return blog;
        },
        deleteBlog: function (id) {
            var blogs = getBlogs().filter(function (item) { return item.id !== id; });
            saveBlogs(blogs);
            return blogs;
        },
        setBlogStatus: function (id, status) {
            var blogs = getBlogs();
            var now = new Date().toISOString();
            var updated = blogs.map(function (item) {
                if (item.id !== id) return item;
                var next = Object.assign({}, item, {
                    status: status === 'published' ? 'published' : 'draft',
                    updatedAt: now
                });
                next.publishedAt = next.status === 'published' ? (next.publishedAt || now) : '';
                return next;
            });
            saveBlogs(updated);
            return updated;
        },
        addMediaFiles: function (files, onProgress) {
            var queue = Array.prototype.slice.call(files || []).filter(validFile);
            if (!queue.length) return Promise.resolve([]);

            var chain = Promise.resolve([]);
            queue.forEach(function (file) {
                chain = chain.then(function (collected) {
                    var progressTick = 0;
                    var fakeTimer = window.setInterval(function () {
                        progressTick = Math.min(progressTick + 9, 88);
                        if (onProgress) onProgress(file.name, progressTick, false);
                    }, 140);
                    return readFileAsDataURL(file, function (realProgress) {
                        if (onProgress) onProgress(file.name, Math.max(progressTick, realProgress), false);
                    }).then(function (dataUrl) {
                        window.clearInterval(fakeTimer);
                        var record = {
                            id: uid('media'),
                            name: file.name,
                            size: file.size || 0,
                            type: file.type || '',
                            kind: inferMediaKind(file.type),
                            dataUrl: dataUrl,
                            createdAt: new Date().toISOString()
                        };
                        return putMediaRecord(record).then(function () {
                            collected.push(record);
                            if (onProgress) onProgress(file.name, 100, true);
                            return collected;
                        });
                    });
                });
            });
            return chain;
        },
        listMedia: function (kind) {
            return openDB().then(function (db) {
                return new Promise(function (resolve, reject) {
                    var tx = db.transaction(MEDIA_STORE, 'readonly');
                    var store = tx.objectStore(MEDIA_STORE);
                    var request = store.getAll();
                    request.onsuccess = function () {
                        var all = request.result || [];
                        var filtered = kind ? all.filter(function (item) { return item.kind === kind; }) : all;
                        filtered.sort(function (a, b) { return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(); });
                        resolve(filtered);
                    };
                    request.onerror = function () { reject(request.error || new Error('Unable to list media')); };
                    tx.oncomplete = function () { db.close(); };
                    tx.onerror = function () { db.close(); };
                });
            });
        },
        getMediaById: function (id) {
            if (!id) return Promise.resolve(null);
            return openDB().then(function (db) {
                return new Promise(function (resolve, reject) {
                    var tx = db.transaction(MEDIA_STORE, 'readonly');
                    var store = tx.objectStore(MEDIA_STORE);
                    var request = store.get(id);
                    request.onsuccess = function () { resolve(request.result || null); };
                    request.onerror = function () { reject(request.error || new Error('Unable to fetch media')); };
                    tx.oncomplete = function () { db.close(); };
                    tx.onerror = function () { db.close(); };
                });
            });
        },
        deleteMedia: function (id) {
            return openDB().then(function (db) {
                return new Promise(function (resolve, reject) {
                    var tx = db.transaction(MEDIA_STORE, 'readwrite');
                    tx.objectStore(MEDIA_STORE).delete(id);
                    tx.oncomplete = function () { db.close(); resolve(); };
                    tx.onerror = function () { db.close(); reject(tx.error || new Error('Unable to delete media')); };
                });
            });
        }
    };

    window.VTFBlogData = API;
})(window);
