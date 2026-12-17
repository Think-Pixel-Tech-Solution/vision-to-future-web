/* =========================================================
   Vision To Future — Admin Blog UI (Frontend Demo)
   ========================================================= */
(function (window, document) {
    'use strict';

    var BlogData = window.VTFBlogData;
    if (!BlogData) return;

    var state = {
        editingBlogId: '',
        featuredMedia: null,
        additionalMedia: [],
        videoMedia: [],
        activeSection: 'dashboard',
        mediaPickerTarget: '',
        busy: false,
        editorSnapshot: '',
        pendingUpload: null
    };

    function byId(id) { return document.getElementById(id); }

    function qsa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

    function escapeHTML(value) {
        return String(value || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function formatDate(value) {
        if (!value) return '—';
        var date = new Date(value);
        if (Number.isNaN(date.getTime())) return '—';
        return date.toLocaleDateString('en-IN', { year: 'numeric', month: 'short', day: 'numeric' });
    }

    function statusBadge(status) {
        if (status === 'published') return '<span class="blog-status-pill is-published">Published</span>';
        return '<span class="blog-status-pill is-draft">Draft</span>';
    }

    function mediaPreviewURL(media) {
        if (!media) return Promise.resolve('');
        if (media.source === 'asset') return Promise.resolve(media.url || '');
        if (media.source === 'idb') {
            return BlogData.getMediaById(media.mediaId).then(function (record) {
                return record ? record.dataUrl : '';
            }).catch(function () { return ''; });
        }
        return Promise.resolve('');
    }

    function switchSection(id) {
        if (!id) return;
        state.activeSection = id;
        document.body.setAttribute('data-admin-section', id);
        qsa('.admin-nav-link').forEach(function (item) {
            item.classList.toggle('is-active', item.getAttribute('data-admin-section') === id);
        });
        qsa('.admin-section').forEach(function (section) {
            section.hidden = section.id !== ('admin-section-' + id);
        });
        if (id === 'dashboard') renderDashboard();
        if (id === 'manage') renderManageTable();
        if (id === 'media') renderMediaLibrary();
        if (id === 'categories') renderCategories();
    }

    function setNotice(message, type) {
        var root = byId('adminNotice');
        if (!root) return;
        root.textContent = message || '';
        root.className = 'admin-notice' + (type ? ' is-' + type : '');
        if (window.VTFAdminUI && typeof window.VTFAdminUI.notify === 'function') {
            window.VTFAdminUI.notify(message || '', type || 'info');
        }
    }
    function setBusy(busy) {
        state.busy = busy;
        ['blogEditorForm','categoryForm'].forEach(function (id) {
            qsa('input, textarea, select, button', byId(id)).forEach(function (element) { element.disabled = busy; });
        });
        byId('blogContentEditor').setAttribute('contenteditable', busy ? 'false' : 'true');
        byId('retryBlogUploadBtn').disabled = busy;
        ['manageBlogRows','categoryRows','mediaLibraryGrid'].forEach(function (id) {
            qsa('button',byId(id)).forEach(function (button) { button.disabled = busy; });
        });
    }
    function confirmAction(options) {
        if (window.VTFAdminUI && typeof window.VTFAdminUI.confirm === 'function') {
            return window.VTFAdminUI.confirm(options);
        }
        console.error('[blog] Confirmation system is unavailable.');
        return Promise.resolve(false);
    }

    function collectFormData(status) {
        var title = byId('blogTitle').value.trim();
        var slugInput = byId('blogSlug').value.trim();
        var description = byId('blogShortDescription').value.trim();
        var contentHtml = byId('blogContentEditor').innerHTML.trim();
        var categoryId = byId('blogCategory').value;
        var author = byId('blogAuthor').value.trim();
        var seoTitle = byId('blogSeoTitle').value.trim();
        var seoDescription = byId('blogSeoDescription').value.trim();

        return {
            id: state.editingBlogId || '',
            title: title,
            slug: slugInput || BlogData.slugify(title),
            shortDescription: description,
            contentHtml: contentHtml,
            categoryId: categoryId,
            author: author,
            featuredMedia: state.featuredMedia,
            additionalMedia: state.additionalMedia.slice(),
            videoMedia: state.videoMedia.slice(),
            seoTitle: seoTitle,
            seoDescription: seoDescription,
            status: status
        };
    }

    function updateSlugFromTitle() {
        var title = byId('blogTitle').value.trim();
        var slugEl = byId('blogSlug');
        if (!slugEl.dataset.touched || slugEl.dataset.touched !== '1') {
            slugEl.value = BlogData.slugify(title);
        }
    }

    function clearEditor() {
        state.editingBlogId = '';
        state.featuredMedia = null;
        state.additionalMedia = [];
        state.videoMedia = [];
        state.pendingUpload = null;
        byId('retryBlogUploadBtn').hidden = true;
        byId('blogEditorForm').reset();
        byId('blogContentEditor').innerHTML = '<p>Write your article content here...</p>';
        byId('blogSlug').dataset.touched = '';
        byId('blogEditorHeading').textContent = 'Manage Blog Articles';
        renderSelectedMedia();
        rememberEditor();
    }

    function rememberEditor() {
        state.editorSnapshot = JSON.stringify(collectFormData('draft'));
    }

    function hasUnsavedChanges() {
        return Boolean(state.pendingUpload) || JSON.stringify(collectFormData('draft')) !== state.editorSnapshot;
    }

    function fillCategoryOptions(selectId, includeAllOption) {
        var select = byId(selectId);
        if (!select) return;
        var categories = BlogData.getCategories();
        var options = [];
        if (includeAllOption) options.push('<option value="">All Categories</option>');
        else options.push('<option value="">Select category</option>');
        categories.forEach(function (item) {
            options.push('<option value="' + item.id + '">' + escapeHTML(item.name) + '</option>');
        });
        select.innerHTML = options.join('');
    }

    function renderDashboard() {
        var blogs = BlogData.getBlogs();
        BlogData.listMedia().then(function (media) {
            var totalBlogs = byId('metricTotalBlogs');
            var published = byId('metricPublishedBlogs');
            var draft = byId('metricDraftBlogs');
            var images = byId('metricTotalImages');
            var videos = byId('metricTotalVideos');
            if (totalBlogs) totalBlogs.textContent = blogs.length;
            if (published) published.textContent = blogs.filter(function (item) { return item.status === 'published'; }).length;
            if (draft) draft.textContent = blogs.filter(function (item) { return item.status !== 'published'; }).length;
            if (images) images.textContent = media.filter(function (item) { return item.kind === 'image'; }).length;
            if (videos) videos.textContent = media.filter(function (item) { return item.kind === 'video'; }).length;
        }).catch(function () {
            var totalBlogs = byId('metricTotalBlogs');
            var published = byId('metricPublishedBlogs');
            var draft = byId('metricDraftBlogs');
            var images = byId('metricTotalImages');
            var videos = byId('metricTotalVideos');
            if (totalBlogs) totalBlogs.textContent = blogs.length;
            if (published) published.textContent = blogs.filter(function (item) { return item.status === 'published'; }).length;
            if (draft) draft.textContent = blogs.filter(function (item) { return item.status !== 'published'; }).length;
            if (images) images.textContent = '0';
            if (videos) videos.textContent = '0';
            setNotice('Unable to access media records right now.', 'error');
        });
    }

    function renderManageTable() {
        var tbody = byId('manageBlogRows');
        var search = String(byId('manageSearchInput').value || '').toLowerCase().trim();
        var category = byId('manageCategoryFilter').value;
        var status = byId('manageStatusFilter').value;
        var categories = BlogData.getCategories();
        var categoryMap = {};
        categories.forEach(function (item) { categoryMap[item.id] = item.name; });
        var blogs = BlogData.getBlogs().filter(function (item) {
            var hay = (item.title + ' ' + item.shortDescription + ' ' + item.author).toLowerCase();
            var matchSearch = !search || hay.indexOf(search) !== -1;
            var matchCategory = !category || item.categoryId === category;
            var matchStatus = !status || item.status === status;
            return matchSearch && matchCategory && matchStatus;
        });

        if (!blogs.length) {
            tbody.innerHTML = '<tr><td colspan="5"><div class="table-empty">No blog posts found.</div></td></tr>';
            return;
        }

        tbody.innerHTML = blogs.map(function (blog) {
            return (
                '<tr>' +
                    '<td><strong>' + escapeHTML(blog.title) + '</strong></td>' +
                    '<td>' + escapeHTML(categoryMap[blog.categoryId] || 'General') + '</td>' +
                    '<td>' + statusBadge(blog.status) + '</td>' +
                    '<td>' + formatDate(blog.publishedAt || blog.updatedAt || blog.createdAt) + '</td>' +
                    '<td>' +
                        '<div class="table-actions">' +
                            '<button type="button" class="btn-admin-action" data-action="edit" data-id="' + blog.id + '">Edit</button>' +
                            '<button type="button" class="btn-admin-action" data-action="toggle-status" data-id="' + blog.id + '">' + (blog.status === 'published' ? 'Unpublish' : 'Publish') + '</button>' +
                            (blog.status === 'published'
                                ? '<a class="btn-admin-action" href="../blog-details.html?slug=' + encodeURIComponent(blog.slug) + '" target="_blank" rel="noopener">Preview</a>'
                                : '<button type="button" class="btn-admin-action" data-action="preview" data-id="' + blog.id + '">Preview</button>') +
                            '<button type="button" class="btn-admin-action is-danger" data-action="delete" data-id="' + blog.id + '">Delete</button>' +
                        '</div>' +
                    '</td>' +
                '</tr>'
            );
        }).join('');
    }

    function renderSelectedMedia() {
        var featuredRoot = byId('selectedFeaturedMedia');
        var imageRoot = byId('selectedAdditionalImages');
        var videoRoot = byId('selectedVideos');

        Promise.all([
            mediaPreviewURL(state.featuredMedia),
            Promise.all(state.additionalMedia.map(mediaPreviewURL)),
            Promise.all(state.videoMedia.map(mediaPreviewURL))
        ]).then(function (results) {
            var featuredSrc = results[0];
            var imageSrcList = results[1];
            var videoSrcList = results[2];

            if (!state.featuredMedia || !featuredSrc) {
                featuredRoot.innerHTML = '<p class="media-empty-note">No featured media selected.</p>';
            } else {
                featuredRoot.innerHTML = (
                    '<div class="selected-media-item">' +
                        (state.featuredMedia.type === 'video'
                            ? '<video controls preload="metadata"><source src="' + escapeHTML(featuredSrc) + '"></video>'
                            : '<img src="' + escapeHTML(featuredSrc) + '" alt="Featured media">') +
                        (state.featuredMedia.type !== 'video'
                            ? '<button type="button" class="media-edit-btn" data-crop-type="featured">Edit / Crop</button>'
                            : '') +
                        '<button type="button" class="media-remove-btn" data-remove-type="featured">Remove</button>' +
                    '</div>'
                );
            }

            imageRoot.innerHTML = imageSrcList.length
                ? imageSrcList.map(function (src, index) {
                    if (!src) return '';
                    return (
                        '<div class="selected-media-item selected-media-item--small">' +
                            '<img src="' + escapeHTML(src) + '" alt="Additional image">' +
                            '<button type="button" class="media-edit-btn" data-crop-type="image" data-index="' + index + '">Edit / Crop</button>' +
                            '<button type="button" class="media-remove-btn" data-remove-type="image" data-index="' + index + '">Remove</button>' +
                        '</div>'
                    );
                }).join('')
                : '<p class="media-empty-note">No additional images selected.</p>';

            videoRoot.innerHTML = videoSrcList.length
                ? videoSrcList.map(function (src, index) {
                    if (!src) return '';
                    return (
                        '<div class="selected-media-item selected-media-item--small">' +
                            '<video controls preload="metadata"><source src="' + escapeHTML(src) + '"></video>' +
                            '<button type="button" class="media-remove-btn" data-remove-type="video" data-index="' + index + '">Remove</button>' +
                        '</div>'
                    );
                }).join('')
                : '<p class="media-empty-note">No videos selected.</p>';
        });
    }

    function addMediaToEditor(records, target) {
        var items = (records || []).map(function (item) {
            return { source: 'asset', url: item.dataUrl, mediaId: item.id, type: item.kind };
        });
        if (!items.length) return;
        if (target === 'featured') {
            if (items.some(function (item) { return item.type !== 'image'; })) {
                setNotice('Blog covers must be images. Add videos to the Video Upload section.', 'error');
                return;
            }
            state.featuredMedia = items[0];
        } else if (target === 'images') {
            state.additionalMedia = state.additionalMedia.concat(items.filter(function (item) { return item.type === 'image'; }));
        } else if (target === 'videos') {
            state.videoMedia = state.videoMedia.concat(items.filter(function (item) { return item.type === 'video'; }));
        }
        renderSelectedMedia();
    }

    async function cropBlogImage(target, index, button) {
        if (state.busy) return;
        var original = target === 'featured' ? state.featuredMedia : state.additionalMedia[index];
        if (!original || original.type === 'video') return;
        if (!window.VTFAdminUI || typeof window.VTFAdminUI.openCropEditor !== 'function') {
            setNotice('Image crop editor is unavailable.', 'error');
            return;
        }
        setBusy(true);
        button.disabled = true;
        try {
            var src = await mediaPreviewURL(original);
            if (!src) throw new Error('Unable to load the selected image.');
            var cropped = await window.VTFAdminUI.openCropEditor(src, {
                title: 'Edit & Crop Blog Image',
                aspectRatio: 4 / 3,
                crossOrigin: true
            });
            if (!cropped) return;
            var current = target === 'featured' ? state.featuredMedia : state.additionalMedia[index];
            if (current !== original) {
                setNotice('The selected image changed while editing. Crop was not applied.', 'error');
                return;
            }
            var response = await fetch(cropped);
            if (!response.ok) throw new Error('Unable to read the cropped image.');
            var blob = await response.blob();
            var file = new File([blob], 'blog-image-cropped.jpg', { type: blob.type });
            var records = await BlogData.addMediaFiles([file]);
            if (!records.length) throw new Error('Unable to save the cropped image.');
            current = target === 'featured' ? state.featuredMedia : state.additionalMedia[index];
            if (current !== original) {
                setNotice('The selected image changed while editing. Crop was not applied.', 'error');
                return;
            }
            var replacement = { source: 'asset', url: records[0].dataUrl, mediaId: records[0].id, type: 'image' };
            if (target === 'featured') state.featuredMedia = replacement;
            else state.additionalMedia[index] = replacement;
            renderSelectedMedia();
            setNotice('Image cropped. Save or publish the blog to apply the change.', 'success');
        } catch (error) {
            setNotice(error.message || 'Unable to crop image.', 'error');
        } finally {
            button.disabled = false;
            setBusy(false);
        }
    }

    function bindDropZone(zoneId, inputId) {
        var zone = byId(zoneId);
        var input = byId(inputId);
        if (!zone || !input) return;
        ['dragenter', 'dragover'].forEach(function (eventName) {
            zone.addEventListener(eventName, function (event) {
                event.preventDefault();
                zone.classList.add('is-dragover');
            });
        });
        ['dragleave', 'drop'].forEach(function (eventName) {
            zone.addEventListener(eventName, function (event) {
                event.preventDefault();
                zone.classList.remove('is-dragover');
            });
        });
        zone.addEventListener('drop', function (event) {
            if (event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files.length) {
                input.files = event.dataTransfer.files;
                input.dispatchEvent(new Event('change'));
            }
        });
    }

    function handleUpload(input, target) {
        var files = input.files;
        if (state.busy || !files || !files.length) return;
        if (target === 'featured' && Array.from(files).some(function (file) {
            return !['image/jpeg', 'image/png', 'image/webp'].includes(file.type);
        })) {
            input.value = '';
            setNotice('Blog covers must be JPG, PNG or WebP images. Add videos to the Video Upload section.', 'error');
            return;
        }
        if (state.pendingUpload) {
            input.value = '';
            setNotice('Retry the unfinished upload or reset the blog form before selecting more files.', 'error');
            return;
        }
        state.pendingUpload = {files:Array.from(files),target:target};
        input.value = '';
        runPendingUpload();
    }

    function runPendingUpload() {
        if (state.busy || !state.pendingUpload) return;
        var pending = state.pendingUpload;
        var completed = 0;
        setBusy(true);
        byId('retryBlogUploadBtn').hidden = true;
        BlogData.addMediaFiles(pending.files.slice(), function (record) {
            addMediaToEditor([record], pending.target);
            pending.files.shift();
            completed += 1;
            renderMediaLibrary();
            setNotice(completed + ' file(s) uploaded and attached. Uploading remaining files...', 'info');
        }).then(function () {
            state.pendingUpload = null;
            setNotice('Media uploaded successfully.', 'success');
        }).catch(function (error) {
            byId('retryBlogUploadBtn').hidden = false;
            setNotice((completed ? completed + ' file(s) uploaded and attached. ' : '') +
                (error.message || 'Failed to upload media.') + ' Use Retry Upload to continue with the remaining files.', 'error');
        }).finally(function () {
            setBusy(false);
        });
    }

    function renderMediaLibrary() {
        var tab = byId('mediaTypeTabs').value;
        var root = byId('mediaLibraryGrid');
        BlogData.listMedia(tab === 'all' ? '' : tab).then(function (items) {
            if (!items.length) {
                root.innerHTML = '<p class="media-empty-note">No media uploaded yet.</p>';
                return;
            }
            root.innerHTML = items.map(function (item) {
                var preview = item.kind === 'video'
                    ? '<video controls preload="metadata"><source src="' + escapeHTML(item.dataUrl) + '" type="' + escapeHTML(item.type) + '"></video>'
                    : '<img src="' + escapeHTML(item.dataUrl) + '" alt="' + escapeHTML(item.name) + '">';
                return (
                    '<article class="media-card">' +
                        '<div class="media-card-preview">' + preview + '</div>' +
                        '<div class="media-card-body">' +
                            '<strong class="media-card-name">' + escapeHTML(item.name) + '</strong>' +
                            '<div class="media-card-meta">' + escapeHTML(BlogData.formatBytes(item.size)) + ' &middot; ' + formatDate(item.createdAt) + '</div>' +
                            '<div class="media-card-actions">' +
                                '<button type="button" class="btn-admin-action" data-media-select="' + item.id + '">Select</button>' +
                                '<button type="button" class="btn-admin-action is-danger" data-media-delete="' + item.id + '">Delete</button>' +
                            '</div>' +
                        '</div>' +
                    '</article>'
                );
            }).join('');
        }).catch(function () {
            root.innerHTML = '<p class="media-empty-note">Media library is currently unavailable.</p>';
        });
    }

    function renderCategories() {
        var root = byId('categoryRows');
        var categories = BlogData.getCategories();
        var selectedCategory = byId('blogCategory').value;
        var selectedFilter = byId('manageCategoryFilter').value;
        fillCategoryOptions('blogCategory', false);
        fillCategoryOptions('manageCategoryFilter', true);
        byId('blogCategory').value = selectedCategory;
        byId('manageCategoryFilter').value = selectedFilter;
        if (!categories.length) {
            root.innerHTML = '<tr><td colspan="3"><div class="table-empty">No categories available.</div></td></tr>';
            return;
        }
        root.innerHTML = categories.map(function (category, index) {
            return (
                '<tr>' +
                    '<td>' + (index + 1) + '</td>' +
                    '<td><strong>' + escapeHTML(category.name) + '</strong></td>' +
                    '<td>' +
                        '<div class="table-actions">' +
                            '<button type="button" class="btn-admin-action" data-category-edit="' + category.id + '">Edit</button>' +
                            '<button type="button" class="btn-admin-action is-danger" data-category-delete="' + category.id + '">Delete</button>' +
                        '</div>' +
                    '</td>' +
                '</tr>'
            );
        }).join('');
    }

    function loadBlogIntoEditor(id) {
        var blog = BlogData.getBlogById(id);
        if (!blog) return;
        state.editingBlogId = blog.id;
        state.featuredMedia = blog.featuredMedia || null;
        state.additionalMedia = Array.isArray(blog.additionalMedia) ? blog.additionalMedia.slice() : [];
        state.videoMedia = Array.isArray(blog.videoMedia) ? blog.videoMedia.slice() : [];

        byId('blogTitle').value = blog.title || '';
        byId('blogSlug').value = blog.slug || '';
        byId('blogSlug').dataset.touched = '1';
        byId('blogShortDescription').value = blog.shortDescription || '';
        byId('blogContentEditor').innerHTML = blog.contentHtml || '';
        byId('blogCategory').value = blog.categoryId || '';
        byId('blogAuthor').value = blog.author || '';
        byId('blogSeoTitle').value = blog.seoTitle || '';
        byId('blogSeoDescription').value = blog.seoDescription || '';
        byId('blogEditorHeading').textContent = 'Edit Blog';
        renderSelectedMedia();
        rememberEditor();
        switchSection('add');
    }

    function openBlogPreview(payload) {
        try {
            localStorage.setItem('vtf_blog_preview_v1', JSON.stringify(payload));
            window.open('../blog-preview.html', '_blank', 'noopener');
        } catch (error) {
            setNotice(error.message || 'Unable to open preview.', 'error');
        }
    }

    function previewCurrentBlog() {
        openBlogPreview(collectFormData('draft'));
    }

    function bindToolbar() {
        qsa('[data-editor-cmd]').forEach(function (button) {
            button.addEventListener('click', function () {
                var cmd = button.getAttribute('data-editor-cmd');
                var value = button.getAttribute('data-editor-value') || null;
                byId('blogContentEditor').focus();
                if (cmd === 'createLink') {
                    var url = window.prompt('Enter URL');
                    if (url) document.execCommand('createLink', false, url);
                    return;
                }
                if (cmd === 'insertImageUrl') {
                    var imageUrl = window.prompt('Enter image URL');
                    if (imageUrl) document.execCommand('insertImage', false, imageUrl);
                    return;
                }
                if (cmd === 'insertVideoUrl') {
                    var videoUrl = window.prompt('Enter video URL');
                    if (videoUrl) {
                        document.execCommand(
                            'insertHTML',
                            false,
                            '<video controls preload="metadata"><source src="' + videoUrl.replace(/"/g, '&quot;') + '"></video>'
                        );
                    }
                    return;
                }
                if (cmd === 'insertUnorderedList') {
                    document.execCommand('insertUnorderedList', false, null);
                    return;
                }
                if (cmd === 'insertOrderedList') {
                    document.execCommand('insertOrderedList', false, null);
                    return;
                }
                if (cmd === 'formatBlock' && value) {
                    document.execCommand('formatBlock', false, value);
                    return;
                }
                document.execCommand(cmd, false, value);
            });
        });
    }

    function bindActions() {
        window.addEventListener('beforeunload', function (event) {
            if (!hasUnsavedChanges()) return;
            event.preventDefault();
            event.returnValue = '';
        });
        qsa('.admin-nav-link[data-admin-section]').forEach(function (link) {
            link.addEventListener('click', function () {
                switchSection(link.getAttribute('data-admin-section'));
            });
        });

        byId('blogTitle').addEventListener('input', updateSlugFromTitle);
        byId('blogSlug').addEventListener('input', function () { byId('blogSlug').dataset.touched = '1'; });
        byId('clearBlogFormBtn').addEventListener('click', function () {
            confirmAction({ title: 'Reset Blog Form', message: 'Clear all current blog form values?' }).then(function (ok) {
                if (!ok) return;
                clearEditor();
            });
        });
        byId('previewBlogBtn').addEventListener('click', previewCurrentBlog);
        byId('retryBlogUploadBtn').addEventListener('click', runPendingUpload);

        byId('saveDraftBtn').addEventListener('click', async function () {
            if (state.busy) return;
            if (state.featuredMedia && state.featuredMedia.type !== 'image') {
                setNotice('Replace or remove the video cover before saving. Blog covers must be images.', 'error');
                return;
            }
            if (state.pendingUpload) { setNotice('Retry the unfinished upload or reset the blog form before saving.', 'error'); return; }
            setBusy(true);
            window.VTFNotifications.setLoading(byId('saveDraftBtn'), true);
            try {
                await BlogData.saveBlog(collectFormData('draft'));
                setNotice('Blog saved as draft.', 'success');
                if (window.VTFAdminUI && typeof window.VTFAdminUI.logActivity === 'function') window.VTFAdminUI.logActivity('Blog saved as draft', byId('blogTitle').value.trim());
                clearEditor();
                renderDashboard();
                renderManageTable();
                document.dispatchEvent(new CustomEvent('vtf-admin-data-updated'));
            } catch (error) {
                setNotice(error.message || 'Unable to save draft.', 'error');
            } finally { window.VTFNotifications.setLoading(byId('saveDraftBtn'), false); setBusy(false); }
        });

        byId('publishBlogBtn').addEventListener('click', async function () {
            if (state.busy) return;
            if (state.featuredMedia && state.featuredMedia.type !== 'image') {
                setNotice('Replace or remove the video cover before publishing. Blog covers must be images.', 'error');
                return;
            }
            if (state.pendingUpload) { setNotice('Retry the unfinished upload or reset the blog form before publishing.', 'error'); return; }
            setBusy(true);
            window.VTFNotifications.setLoading(byId('publishBlogBtn'), true);
            try {
                await BlogData.saveBlog(collectFormData('published'));
                setNotice('Blog published successfully.', 'success');
                if (window.VTFAdminUI && typeof window.VTFAdminUI.logActivity === 'function') window.VTFAdminUI.logActivity('Blog published', byId('blogTitle').value.trim());
                clearEditor();
                renderDashboard();
                renderManageTable();
                document.dispatchEvent(new CustomEvent('vtf-admin-data-updated'));
            } catch (error) {
                setNotice(error.message || 'Unable to publish blog.', 'error');
            } finally { window.VTFNotifications.setLoading(byId('publishBlogBtn'), false); setBusy(false); }
        });

        byId('manageSearchInput').addEventListener('input', renderManageTable);
        byId('manageCategoryFilter').addEventListener('change', renderManageTable);
        byId('manageStatusFilter').addEventListener('change', renderManageTable);
        byId('manageBlogRows').addEventListener('click', async function (event) {
            if (state.busy) return;
            var btn = event.target.closest('[data-action]');
            if (!btn) return;
            var action = btn.getAttribute('data-action');
            var id = btn.getAttribute('data-id');
            if (action === 'edit') {
                if (id === state.editingBlogId) { switchSection('add'); return; }
                setBusy(true);
                try {
                    if (hasUnsavedChanges() && !await confirmAction({
                        title:'Unsaved Blog Changes',
                        message:'Discard the current unsaved blog changes and unfinished uploads to edit another article?'
                    })) return;
                    state.pendingUpload = null;
                    byId('retryBlogUploadBtn').hidden = true;
                    loadBlogIntoEditor(id);
                } finally { setBusy(false); }
                return;
            }
            if (action === 'preview') {
                var preview = BlogData.getBlogById(id);
                if (preview) openBlogPreview(preview);
                return;
            }
            if (action === 'toggle-status') {
                var blog = BlogData.getBlogById(id);
                if (!blog) return;
                var wasPublished = blog.status === 'published';
                setBusy(true);
                try {
                    await BlogData.setBlogStatus(id, wasPublished ? 'draft' : 'published');
                    setNotice(wasPublished ? 'Blog moved to draft.' : 'Blog published successfully.', 'success');
                    renderDashboard();
                    renderManageTable();
                    document.dispatchEvent(new CustomEvent('vtf-admin-data-updated'));
                } catch (error) { setNotice(error.message || 'Unable to update blog.', 'error'); }
                finally { setBusy(false); }
                return;
            }
            if (action === 'delete') {
                setBusy(true);
                confirmAction({
                    title: 'Delete Blog Post?',
                    message: 'Delete this blog post permanently? This action cannot be undone.',
                    confirmLabel: 'Delete',
                    onConfirm: function () { return BlogData.deleteBlog(id); },
                    successMessage: 'The blog post has been deleted successfully.'
                }).then(function (ok) {
                    if (!ok) return;
                    if (id === state.editingBlogId) clearEditor();
                    renderDashboard();
                    renderManageTable();
                    document.dispatchEvent(new CustomEvent('vtf-admin-data-updated'));
                }).catch(function () { console.error('[blog] Could not update the page after deletion.'); setNotice('Unable to refresh the blog list.', 'error'); })
                    .finally(function () { setBusy(false); });
            }
        });

        byId('selectedFeaturedMedia').addEventListener('click', function (event) {
            if (state.busy) return;
            var cropBtn = event.target.closest('[data-crop-type="featured"]');
            if (cropBtn) {
                cropBlogImage('featured', 0, cropBtn);
                return;
            }
            if (event.target.matches('[data-remove-type="featured"]')) {
                setBusy(true);
                confirmAction({ title: 'Remove Featured Media', message: 'Remove the selected featured media?' }).then(function (ok) {
                    if (!ok) return;
                    state.featuredMedia = null;
                    renderSelectedMedia();
                }).finally(function () { setBusy(false); });
            }
        });
        byId('selectedAdditionalImages').addEventListener('click', function (event) {
            if (state.busy) return;
            var cropBtn = event.target.closest('[data-crop-type="image"]');
            if (cropBtn) {
                cropBlogImage('image', Number(cropBtn.getAttribute('data-index')), cropBtn);
                return;
            }
            var btn = event.target.closest('[data-remove-type="image"]');
            if (!btn) return;
            var index = Number(btn.getAttribute('data-index'));
            if (!Number.isNaN(index)) {
                setBusy(true);
                confirmAction({ title: 'Remove Image', message: 'Remove this additional image?' }).then(function (ok) {
                    if (!ok) return;
                    state.additionalMedia.splice(index, 1);
                    renderSelectedMedia();
                }).finally(function () { setBusy(false); });
            }
        });
        byId('selectedVideos').addEventListener('click', function (event) {
            if (state.busy) return;
            var btn = event.target.closest('[data-remove-type="video"]');
            if (!btn) return;
            var index = Number(btn.getAttribute('data-index'));
            if (!Number.isNaN(index)) {
                setBusy(true);
                confirmAction({ title: 'Remove Video', message: 'Remove this video from the blog?' }).then(function (ok) {
                    if (!ok) return;
                    state.videoMedia.splice(index, 1);
                    renderSelectedMedia();
                }).finally(function () { setBusy(false); });
            }
        });

        byId('featuredFileInput').addEventListener('change', function () { handleUpload(byId('featuredFileInput'), 'featured'); });
        byId('additionalImagesInput').addEventListener('change', function () { handleUpload(byId('additionalImagesInput'), 'images'); });
        byId('videoUploadInput').addEventListener('change', function () { handleUpload(byId('videoUploadInput'), 'videos'); });

        bindDropZone('featuredDropZone', 'featuredFileInput');
        bindDropZone('imagesDropZone', 'additionalImagesInput');
        bindDropZone('videosDropZone', 'videoUploadInput');

        byId('openMediaPickerFeatured').addEventListener('click', function () {
            state.mediaPickerTarget = 'featured';
            switchSection('media');
            byId('mediaTypeTabs').value = 'image';
            renderMediaLibrary();
            setNotice('Select one image for the blog cover.', 'info');
        });
        byId('openMediaPickerImages').addEventListener('click', function () {
            state.mediaPickerTarget = 'images';
            switchSection('media');
            setNotice('Select image items to add to additional images.', 'info');
        });
        byId('openMediaPickerVideos').addEventListener('click', function () {
            state.mediaPickerTarget = 'videos';
            switchSection('media');
            setNotice('Select video items to add to embedded videos.', 'info');
        });

        byId('mediaTypeTabs').addEventListener('change', renderMediaLibrary);
        byId('mediaLibraryGrid').addEventListener('click', function (event) {
            if (state.busy) return;
            var selectBtn = event.target.closest('[data-media-select]');
            var deleteBtn = event.target.closest('[data-media-delete]');
            if (deleteBtn) {
                var deleteId = deleteBtn.getAttribute('data-media-delete');
                setBusy(true);
                confirmAction({
                    title: 'Delete Media Item?',
                    message: 'Queue this media for removal? Files referenced by saved blogs are protected.',
                    confirmLabel: 'Delete',
                    onConfirm: function () { return BlogData.deleteMedia(deleteId); },
                    successMessage: 'The media item has been queued for cleanup.'
                }).then(function (ok) {
                    if (!ok) return;
                        renderMediaLibrary();
                        renderDashboard();
                        document.dispatchEvent(new CustomEvent('vtf-admin-data-updated'));
                }).catch(function () { console.error('[blog] Could not update the media list.'); setNotice('Unable to refresh the media list.', 'error'); })
                    .finally(function () { setBusy(false); });
                return;
            }
            if (!selectBtn) return;
            var mediaId = selectBtn.getAttribute('data-media-select');
            BlogData.getMediaById(mediaId).then(function (media) {
                if (!media) return;
                if (!state.mediaPickerTarget) {
                    setNotice('Use Add New Blog > Select from Library to choose destination.', 'info');
                    return;
                }
                if (state.mediaPickerTarget === 'featured') {
                    if (media.kind !== 'image') {
                        setNotice('Blog covers must be images. Add videos to the Video Upload section.', 'error');
                        return;
                    }
                    state.featuredMedia = { source: 'asset', url: media.dataUrl, mediaId: media.id, type: media.kind };
                }
                if (state.mediaPickerTarget === 'images' && media.kind === 'image') {
                    state.additionalMedia.push({ source: 'asset', url: media.dataUrl, mediaId: media.id, type: media.kind });
                }
                if (state.mediaPickerTarget === 'videos' && media.kind === 'video') {
                    state.videoMedia.push({ source: 'asset', url: media.dataUrl, mediaId: media.id, type: media.kind });
                }
                renderSelectedMedia();
                switchSection('add');
                setNotice('Media selected for blog editor.', 'success');
            });
        });

        byId('categoryForm').addEventListener('submit', async function (event) {
            event.preventDefault();
            if (state.busy) return;
            var name = byId('categoryNameInput').value.trim();
            var id = byId('categoryEditId').value.trim();
            if (!name) return;
            setBusy(true);
            window.VTFNotifications.setLoading(byId('saveCategoryBtn'), true);
            try {
            await BlogData.saveCategory({ id: id, name: name });
            byId('categoryNameInput').value = '';
            byId('categoryEditId').value = '';
            byId('saveCategoryBtn').textContent = 'Add Category';
            renderCategories();
            setNotice('Category saved.', 'success');
            document.dispatchEvent(new CustomEvent('vtf-admin-data-updated'));
            } catch (error) { setNotice(error.message || 'Unable to save category.', 'error'); }
            finally { window.VTFNotifications.setLoading(byId('saveCategoryBtn'), false); setBusy(false); }
        });

        byId('categoryRows').addEventListener('click', function (event) {
            if (state.busy) return;
            var editBtn = event.target.closest('[data-category-edit]');
            var deleteBtn = event.target.closest('[data-category-delete]');
            if (editBtn) {
                var editId = editBtn.getAttribute('data-category-edit');
                var category = BlogData.getCategories().find(function (item) { return item.id === editId; });
                if (!category) return;
                byId('categoryNameInput').value = category.name;
                byId('categoryEditId').value = category.id;
                byId('saveCategoryBtn').textContent = 'Update Category';
                return;
            }
            if (deleteBtn) {
                var deleteId = deleteBtn.getAttribute('data-category-delete');
                setBusy(true);
                confirmAction({
                    title: 'Delete Category?',
                    message: 'Delete this category? Blogs in this category will become uncategorized.',
                    confirmLabel: 'Delete',
                    onConfirm: function () { return BlogData.deleteCategory(deleteId); },
                    successMessage: 'The category has been deleted successfully.'
                }).then(async function (ok) {
                    if (!ok) return;
                    renderCategories();
                    try {
                        await BlogData.refreshBlogs();
                        renderManageTable();
                    } catch (error) {
                        setNotice('The category was deleted, but blogs could not be refreshed. Reload the page.', 'warning');
                    }
                    document.dispatchEvent(new CustomEvent('vtf-admin-data-updated'));
                }).catch(function () { console.error('[blog] Could not update the category list.'); setNotice('Unable to refresh the category list.', 'error'); })
                    .finally(function () { setBusy(false); });
            }
        });
    }

    async function boot() {
        try {
            setBusy(true);
            await BlogData.load(true);
            fillCategoryOptions('blogCategory', false);
            fillCategoryOptions('manageCategoryFilter', true);
            bindToolbar();
            bindActions();
            clearEditor();
            renderDashboard();
            renderManageTable();
            renderMediaLibrary();
            renderCategories();
            switchSection('dashboard');
            document.dispatchEvent(new CustomEvent('vtf-admin-data-updated'));
            setBusy(false);
        } catch (error) {
            setNotice((error && error.message) ? error.message : 'Failed to initialize admin dashboard.', 'error');
            byId('blogLoadStatus').textContent = 'Blog data could not be loaded. Refresh the dashboard to retry.';
        }
    }

    document.addEventListener('DOMContentLoaded', boot);
})(window, document);
