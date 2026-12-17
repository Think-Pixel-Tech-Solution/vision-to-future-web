/* =========================================================
   Vision To Future — Public Blog UI
   ========================================================= */
(function (window, document) {
    'use strict';

    var BlogData = window.VTFBlogData;
    if (!BlogData) return;

    function formatDate(value) {
        if (!value) return '—';
        var date = new Date(value);
        if (Number.isNaN(date.getTime())) return '—';
        return date.toLocaleDateString('en-IN', { year: 'numeric', month: 'short', day: 'numeric' });
    }

    function escapeHTML(value) {
        return String(value || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function getCategoryName(categoryId, categories) {
        var found = (categories || []).find(function (item) { return item.id === categoryId; });
        return found ? found.name : 'General';
    }

    function mediaURL(media) {
        if (!media) return Promise.resolve('');
        if (media.source === 'asset') return Promise.resolve(media.url || '');
        if (media.source === 'idb' && media.mediaId) {
            return BlogData.getMediaById(media.mediaId).then(function (record) {
                return record ? (record.dataUrl || '') : '';
            }).catch(function () { return ''; });
        }
        return Promise.resolve('');
    }

    var cardPreviewObserver;
    function loadCardPreviews(root) {
        var videos = root.querySelectorAll('video[data-card-preview]');
        if (cardPreviewObserver) cardPreviewObserver.disconnect();
        if (!('IntersectionObserver' in window)) {
            videos.forEach(function (video) { video.preload = 'metadata'; });
            return;
        }
        var observer = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (!entry.isIntersecting) return;
                entry.target.preload = 'metadata';
                observer.unobserve(entry.target);
            });
        }, { rootMargin: '250px 0px' });
        cardPreviewObserver = observer;
        videos.forEach(function (video) { observer.observe(video); });
    }

    function renderCard(post, mediaSrc, categoryName) {
        var imageCount = Array.isArray(post.additionalMedia) ? post.additionalMedia.length : 0;
        var videoCount = Array.isArray(post.videoMedia) ? post.videoMedia.length : 0;
        var mediaHTML = mediaSrc && post.featuredMedia && post.featuredMedia.type === 'image'
            ? '<img class="blog-card-media" src="' + escapeHTML(mediaSrc) + '" alt="' + escapeHTML(post.title) + '">'
            : '<div class="blog-card-media blog-card-media--empty"><i class="fa fa-newspaper-o" aria-hidden="true"></i></div>';

        return (
            '<a class="blog-card-link" href="blog-details.html?slug=' + encodeURIComponent(post.slug) + '" aria-label="Open ' + escapeHTML(post.title) + '">' +
                '<article class="blog-card">' +
                    mediaHTML +
                    '<div class="blog-card-body">' +
                        '<div class="blog-meta">' +
                            '<span class="blog-chip">' + escapeHTML(categoryName) + '</span>' +
                            '<time datetime="' + escapeHTML(post.publishedAt || post.updatedAt || post.createdAt || '') + '">' + formatDate(post.publishedAt || post.updatedAt || post.createdAt) + '</time>' +
                        '</div>' +
                        '<h3 class="blog-card-title">' + escapeHTML(post.title) + '</h3>' +
                        (post.shortDescription ? '<p class="blog-card-text">' + escapeHTML(post.shortDescription) + '</p>' : '') +
                        '<p class="blog-card-media-meta"><i class="fa fa-picture-o" aria-hidden="true"></i> ' + imageCount + ' photos <span>&middot;</span> <i class="fa fa-video-camera" aria-hidden="true"></i> ' + videoCount + ' videos</p>' +
                    '</div>' +
                '</article>' +
            '</a>'
        );
    }

    function renderLatestSection() {
        var grid = document.getElementById('latestBlogsGrid');
        if (!grid) return;
        var categories = BlogData.getCategories();
        var posts = BlogData.getPublishedBlogs().slice(0, 3);
        if (!posts.length) {
            grid.innerHTML = '<div class="blog-empty">No published blogs yet. Please publish blogs from the admin panel.</div>';
            return;
        }
        Promise.all(posts.map(function (post) {
            return mediaURL(post.featuredMedia).then(function (src) {
                return renderCard(post, src, getCategoryName(post.categoryId, categories));
            });
        })).then(function (cards) {
            grid.innerHTML = cards.map(function (markup) {
                return '<div class="col-lg-4 col-md-6">' + markup + '</div>';
            }).join('');
            loadCardPreviews(grid);
        });
    }

    function renderListingPage() {
        var grid = document.getElementById('blogsListingGrid');
        if (!grid) return;
        var searchInput = document.getElementById('blogSearchInput');

        var categories = BlogData.getCategories();
        var posts = BlogData.getPublishedBlogs();

        function paint() {
            var search = searchInput ? String(searchInput.value || '').toLowerCase().trim() : '';
            var filtered = posts.filter(function (post) {
                var hay = (post.title + ' ' + post.shortDescription + ' ' + post.author).toLowerCase();
                var matchSearch = !search || hay.indexOf(search) !== -1;
                return matchSearch;
            });
            if (!filtered.length) {
                if (cardPreviewObserver) cardPreviewObserver.disconnect();
                grid.innerHTML = '<div class="blog-empty">No gallery updates match your search.</div>';
                return;
            }
            Promise.all(filtered.map(function (post) {
                return mediaURL(post.featuredMedia).then(function (src) {
                    return renderCard(post, src, getCategoryName(post.categoryId, categories));
                });
            })).then(function (cards) {
                grid.innerHTML = cards.map(function (markup) {
                    return '<div class="col-lg-4 col-md-6">' + markup + '</div>';
                }).join('');
                loadCardPreviews(grid);
            }).catch(function (error) {
                console.error('[blogs] Unable to render blog cards:', error);
                grid.textContent = 'Blogs are temporarily unavailable.';
            });
        }

        if (searchInput) searchInput.addEventListener('input', paint);
        return paint();
    }

    function blogFromQuery() {
        var params = new URLSearchParams(window.location.search);
        var slug = params.get('slug');
        if (!slug) return null;
        return BlogData.getBlogBySlug(slug);
    }

    function setHeadAttribute(tag, attribute, name, value) {
        var element = document.head.querySelector(tag + '[' + attribute + '="' + name + '"]');
        if (!element) {
            element = document.createElement(tag);
            element.setAttribute(attribute, name);
            document.head.appendChild(element);
        }
        element.setAttribute(tag === 'link' ? 'href' : 'content', value);
    }

    function updateDetailSEO(blog) {
        var canonical = 'https://vfassociates.com/blog-details?slug=' + encodeURIComponent(blog.slug);
        var title = (blog.seoTitle || '').trim() || blog.title + ' | Vision To Future';
        var description = (blog.seoDescription || '').trim() || (blog.shortDescription || '').trim() ||
            'Read ' + blog.title + ' from Vision To Future.';
        var image = 'https://vfassociates.com/assets/images/header-banner.720.webp';
        if (blog.featuredMedia && blog.featuredMedia.type === 'image' && blog.featuredMedia.url) {
            try {
                var media = new URL(blog.featuredMedia.url);
                if (media.protocol === 'https:') image = media.href;
            } catch (error) {
                console.warn('[blogs] Featured image URL is invalid.');
            }
        }
        document.title = title;
        setHeadAttribute('meta', 'name', 'description', description);
        setHeadAttribute('link', 'rel', 'canonical', canonical);
        setHeadAttribute('meta', 'name', 'robots', 'index, follow');
        setHeadAttribute('meta', 'property', 'og:type', 'article');
        setHeadAttribute('meta', 'property', 'og:site_name', 'Vision To Future');
        setHeadAttribute('meta', 'property', 'og:title', title);
        setHeadAttribute('meta', 'property', 'og:description', description);
        setHeadAttribute('meta', 'property', 'og:url', canonical);
        setHeadAttribute('meta', 'property', 'og:image', image);
        setHeadAttribute('meta', 'name', 'twitter:card', 'summary_large_image');
        setHeadAttribute('meta', 'name', 'twitter:title', title);
        setHeadAttribute('meta', 'name', 'twitter:description', description);
        setHeadAttribute('meta', 'name', 'twitter:image', image);

        var article = {
            '@context': 'https://schema.org',
            '@type': 'BlogPosting',
            headline: blog.title,
            description: description,
            mainEntityOfPage: canonical,
            publisher: { '@type': 'Organization', name: 'Vision To Future', url: 'https://vfassociates.com/' }
        };
        if (blog.author && blog.author.trim()) article.author = { '@type': 'Person', name: blog.author.trim() };
        if (blog.publishedAt && !Number.isNaN(new Date(blog.publishedAt).getTime())) article.datePublished = blog.publishedAt;
        if (blog.updatedAt && !Number.isNaN(new Date(blog.updatedAt).getTime())) article.dateModified = blog.updatedAt;
        if (image !== 'https://vfassociates.com/assets/images/header-banner.720.webp') article.image = image;
        var structuredData = document.getElementById('blogStructuredData');
        if (!structuredData) {
            structuredData = document.createElement('script');
            structuredData.id = 'blogStructuredData';
            structuredData.type = 'application/ld+json';
            document.head.appendChild(structuredData);
        }
        structuredData.textContent = JSON.stringify(article).replace(/</g, '\\u003c');
    }

    function setupMedia3DCarousel(root, type) {
        var stage = root.querySelector('.media-3d-stage');
        if (!stage) return;
        var items = Array.prototype.slice.call(stage.querySelectorAll('.media-3d-item'));
        if (!items.length) return;

        var activeIndex = 0;
        var autoplay = null;
        var dragStartX = 0;
        var dragDeltaX = 0;
        var isDragging = false;
        var navPrev = root.querySelector('[data-carousel-nav="prev"]');
        var navNext = root.querySelector('[data-carousel-nav="next"]');

        function normalizedOffset(index, current, total) {
            var diff = index - current;
            if (diff > total / 2) diff -= total;
            if (diff < -total / 2) diff += total;
            return diff;
        }

        function itemStyleForOffset(offset) {
            var key = Math.max(-2, Math.min(2, offset));
            if (key === 0) return { x: 0, scale: 1, opacity: 1, z: 10, y: 0, rotate: 0, blur: 0, bright: 1 };
            if (key === -1) return { x: -56, scale: 0.9, opacity: 1, z: 7, y: 8, rotate: 8, blur: 0, bright: 1 };
            if (key === 1) return { x: 56, scale: 0.9, opacity: 1, z: 7, y: 8, rotate: -8, blur: 0, bright: 1 };
            if (key === -2) return { x: -106, scale: 0.78, opacity: 1, z: 4, y: 14, rotate: 12, blur: 0, bright: 1 };
            return { x: 106, scale: 0.78, opacity: 1, z: 4, y: 14, rotate: -12, blur: 0, bright: 1 };
        }

        function syncVideoState() {
            if (type !== 'video') return;
            items.forEach(function (item, index) {
                var video = item.querySelector('video');
                if (!video) return;
                var isActive = index === activeIndex;
                video.controls = isActive;
                if (!isActive) {
                    try { video.pause(); } catch (error) { /* ignore */ }
                }
            });
        }

        function update() {
            var total = items.length;
            items.forEach(function (item, index) {
                var offset = normalizedOffset(index, activeIndex, total);
                var visible = Math.abs(offset) <= 2;
                var style = itemStyleForOffset(offset);
                item.classList.toggle('is-active', offset === 0);
                item.classList.toggle('is-visible', visible);
                item.style.setProperty('--media-x', style.x + '%');
                item.style.setProperty('--media-scale', style.scale);
                item.style.setProperty('--media-opacity', style.opacity);
                item.style.setProperty('--media-z', style.z);
                item.style.setProperty('--media-y', style.y + 'px');
                item.style.setProperty('--media-rotate', style.rotate + 'deg');
                item.style.setProperty('--media-blur', style.blur + 'px');
                item.style.setProperty('--media-brightness', style.bright);
            });
            syncVideoState();
        }

        function next(step) {
            var total = items.length;
            activeIndex = (activeIndex + step + total) % total;
            update();
        }

        function startAutoplay() {
            if (items.length <= 1 || autoplay) return;
            autoplay = window.setInterval(function () { next(1); }, 4200);
        }

        function stopAutoplay() {
            if (!autoplay) return;
            window.clearInterval(autoplay);
            autoplay = null;
        }

        if (navPrev) navPrev.addEventListener('click', function () { next(-1); });
        if (navNext) navNext.addEventListener('click', function () { next(1); });

        items.forEach(function (item, index) {
            item.addEventListener('click', function () {
                if (index !== activeIndex) {
                    activeIndex = index;
                    update();
                }
            });
        });

        stage.addEventListener('pointerdown', function (event) {
            isDragging = true;
            dragStartX = event.clientX;
            dragDeltaX = 0;
            stage.setPointerCapture(event.pointerId);
            stopAutoplay();
        });
        stage.addEventListener('pointermove', function (event) {
            if (!isDragging) return;
            dragDeltaX = event.clientX - dragStartX;
        });
        function finishDrag(event) {
            if (!isDragging) return;
            isDragging = false;
            if (event && typeof event.pointerId !== 'undefined') {
                try { stage.releasePointerCapture(event.pointerId); } catch (error) { /* ignore */ }
            }
            if (Math.abs(dragDeltaX) > 40) next(dragDeltaX < 0 ? 1 : -1);
            dragDeltaX = 0;
            startAutoplay();
        }
        stage.addEventListener('pointerup', finishDrag);
        stage.addEventListener('pointercancel', finishDrag);
        stage.addEventListener('pointerleave', function (event) {
            if (isDragging) finishDrag(event);
        });

        root.addEventListener('mouseenter', stopAutoplay);
        root.addEventListener('mouseleave', startAutoplay);
        root.addEventListener('focusin', stopAutoplay);
        root.addEventListener('focusout', startAutoplay);

        update();
        startAutoplay();
    }

    function renderDetailMedia(containerId, mediaList, type, inlineMedia) {
        var root = document.getElementById(containerId);
        if (!root) return Promise.resolve();
        inlineMedia = inlineMedia || [];
        if (!mediaList.length && !inlineMedia.length) {
            root.innerHTML = '';
            return Promise.resolve();
        }
        return Promise.all(mediaList.map(function (media) {
            return mediaURL(media).then(function (src) {
                if (!src) return '';
                if (type === 'video') {
                    return '<div class="blog-detail-video"><video controls playsinline preload="metadata"><source src="' + escapeHTML(src) + '"></video></div>';
                }
                return '<article class="media-3d-item"><img src="' + escapeHTML(src) + '" alt=""></article>';
            });
        })).then(function (items) {
            inlineMedia.forEach(function (element) {
                if (type === 'video') {
                    element.controls = true;
                    element.removeAttribute('muted');
                    element.setAttribute('playsinline', '');
                    element.removeAttribute('autoplay');
                    element.removeAttribute('loop');
                }
                items.push('<div class="' + (type === 'video' ? 'blog-detail-video' : 'media-3d-item') + '">' +
                    element.outerHTML + '</div>');
            });
            var validItems = items.filter(Boolean);
            if (!validItems.length) {
                root.innerHTML = '';
                return;
            }
            if (type === 'video') {
                root.innerHTML = '<h2 class="blog-detail-moments-title">Video Moments</h2>' +
                    '<div class="blog-video-grid">' + validItems.join('') + '</div>';
                root.querySelectorAll('video').forEach(function (video) {
                    video.muted = false;
                    video.volume = 1;
                });
                if (window.VTFBlogGallery) window.VTFBlogGallery.enhanceVideos(root);
                return;
            }
            root.innerHTML =
                (type === 'image' ? '<h2 class="blog-detail-moments-title">Our Moments</h2>' : '') +
                '<div class="media-3d-carousel" data-carousel-type="' + type + '">' +
                    '<button type="button" class="media-3d-nav media-3d-nav--prev" data-carousel-nav="prev" aria-label="Previous media"><i class="fa fa-angle-left" aria-hidden="true"></i></button>' +
                    '<div class="media-3d-stage">' + validItems.join('') + '</div>' +
                    '<button type="button" class="media-3d-nav media-3d-nav--next" data-carousel-nav="next" aria-label="Next media"><i class="fa fa-angle-right" aria-hidden="true"></i></button>' +
                '</div>';
            setupMedia3DCarousel(root.querySelector('.media-3d-carousel'), type);
            if (window.VTFBlogGallery) window.VTFBlogGallery.enhance(root);
        });
    }

    function renderDetailPage() {
        var titleEl = document.getElementById('blogDetailTitle');
        if (!titleEl) return;
        var blog = blogFromQuery();
        var categories = BlogData.getCategories();
        if (!blog || blog.status !== 'published') {
            titleEl.textContent = 'Blog not found';
            document.getElementById('blogDetailMeta').innerHTML = '';
            document.getElementById('blogDetailContent').innerHTML = '<p class="blog-empty">This blog is unavailable or not published.</p>';
            return;
        }

        updateDetailSEO(blog);
        titleEl.textContent = blog.title;
        var description = document.getElementById('blogDetailDescription');
        if (description) {
            description.textContent = blog.shortDescription || '';
            description.hidden = !blog.shortDescription;
        }
        document.getElementById('blogDetailMeta').innerHTML =
            '<span class="blog-chip">' + escapeHTML(getCategoryName(blog.categoryId, categories)) + '</span>' +
            '<span><i class="fa fa-user-o" aria-hidden="true"></i> ' + escapeHTML(blog.author || 'Vision To Future Team') + '</span>' +
            '<span><i class="fa fa-calendar" aria-hidden="true"></i> ' + formatDate(blog.publishedAt || blog.updatedAt || blog.createdAt) + '</span>';
        var content = document.getElementById('blogDetailContent');
        content.innerHTML = blog.contentHtml || '';
        var inlineImages = Array.prototype.slice.call(content.querySelectorAll('img'));
        var inlineVideos = Array.prototype.slice.call(content.querySelectorAll('video'));
        inlineImages.concat(inlineVideos).forEach(function (element) { element.remove(); });

        var featured = mediaURL(blog.featuredMedia).then(function (src) {
            var root = document.getElementById('blogDetailFeaturedMedia');
            if (!root) return;
            if (!src || !blog.featuredMedia || blog.featuredMedia.type !== 'image') {
                root.innerHTML = '';
                root.hidden = true;
                return;
            }
            root.innerHTML = '<img src="' + escapeHTML(src) + '" alt="' + escapeHTML(blog.title) + '">';
            root.hidden = false;
            document.getElementById('blogDetailIntro').classList.add('has-featured');
        });

        var videos = (blog.videoMedia || []).slice();
        if (blog.featuredMedia && blog.featuredMedia.type === 'video') videos.unshift(blog.featuredMedia);
        return Promise.all([
            featured,
            renderDetailMedia('blogDetailImageGallery', blog.additionalMedia || [], 'image', inlineImages),
            renderDetailMedia('blogDetailVideos', videos, 'video', inlineVideos)
        ]);
    }

    document.addEventListener('DOMContentLoaded', function () {
        function loadBlogs() {
            (window.VTFHomepageInitialData
                ? window.VTFHomepageInitialData.take('blogs', function () { return BlogData.load(false); })
                : BlogData.load(false)).then(function () {
                return Promise.all([renderLatestSection(), renderListingPage(), renderDetailPage()]);
            }).then(function () {
                if (window.VTFPageLoader) window.VTFPageLoader.dataReady('blogs');
            }).catch(function (error) {
                console.error('[blogs] Unable to load blogs:', error.message);
                ['latestBlogsGrid','blogsListingGrid','blogDetailContent'].forEach(function (id) {
                    var root = document.getElementById(id);
                    if (root && !(id === 'blogDetailContent' && document.getElementById('blogStructuredData')))
                        root.textContent = 'Blogs are temporarily unavailable.';
                });
                if (window.VTFPageLoader) window.VTFPageLoader.dataReady('blogs');
            });
        }
        var latest = document.getElementById('latestBlogsGrid');
        if (latest && window.VTFWhenNear) window.VTFWhenNear(latest.closest('section') || latest, loadBlogs);
        else loadBlogs();
    });
})(window, document);
