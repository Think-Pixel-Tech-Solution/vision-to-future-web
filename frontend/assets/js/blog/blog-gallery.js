(function (window, document) {
    'use strict';

    var viewerSequence = 0;
    var historyPending = false;
    function bindViewerHistory(dialog, onBackClose) {
        var token = 'blog-viewer-' + Date.now() + '-' + (++viewerSequence);
        var ownsEntry = false;
        window.addEventListener('popstate', function () {
            if (!ownsEntry) return;
            ownsEntry = false;
            historyPending = false;
            if (dialog.open) dialog.close();
            if (onBackClose) onBackClose();
        });
        dialog.addEventListener('close', function () {
            if (dialog.open) return;
            if (!ownsEntry) return;
            ownsEntry = false;
            if (window.history.state && window.history.state.blogViewer === token) {
                historyPending = true;
                window.addEventListener('popstate', function () { historyPending = false; }, {once:true});
                window.history.back();
            }
        });
        return function () {
            if (historyPending || dialog.open) return false;
            dialog.showModal();
            window.history.pushState(Object.assign({}, window.history.state, {blogViewer:token}), '', window.location.href);
            ownsEntry = true;
            return true;
        };
    }

    function enhance(root) {
        if (root.dataset.galleryEnhanced) return;
        var images = Array.from(root.querySelectorAll('img'));
        if (!images.length) return;
        root.dataset.galleryEnhanced = 'true';
        var carousel = root.querySelector('.media-3d-carousel');
        var counter = document.createElement('p');
        counter.className = 'blog-gallery-counter';
        counter.setAttribute('aria-label', 'Current image');
        (carousel || root).appendChild(counter);

        function updateCounter() {
            var active = images.findIndex(function (image) {
                return image.closest('.media-3d-item.is-active');
            });
            counter.textContent = (Math.max(0, active) + 1) + ' / ' + images.length;
        }
        updateCounter();
        if (carousel) {
            new MutationObserver(updateCounter).observe(carousel.querySelector('.media-3d-stage'), {
                subtree: true, attributes: true, attributeFilter: ['class']
            });
        }

        var dialog = document.createElement('dialog');
        dialog.className = 'blog-lightbox';
        dialog.setAttribute('aria-label', 'Our Moments image viewer');
        dialog.innerHTML = '<button type="button" class="blog-lightbox-close" aria-label="Close image viewer">&times;</button>' +
            '<button type="button" class="blog-lightbox-prev" aria-label="Previous image">&#8249;</button>' +
            '<img alt=""><p class="blog-lightbox-caption" aria-live="polite"></p>' +
            '<button type="button" class="blog-lightbox-next" aria-label="Next image">&#8250;</button>';
        document.body.appendChild(dialog);
        var openDialog = bindViewerHistory(dialog);
        var current = 0, opener, oldOverflow;
        function show(index) {
            current = (index + images.length) % images.length;
            dialog.querySelector('img').src = images[current].currentSrc || images[current].src;
            dialog.querySelector('img').alt = images[current].alt || 'Project moment ' + (current + 1);
            dialog.querySelector('.blog-lightbox-caption').textContent = (current + 1) + ' / ' + images.length;
        }
        function open(index, trigger) {
            if (!openDialog()) return;
            opener = trigger;
            show(index);
            oldOverflow = document.documentElement.style.overflow;
            document.documentElement.style.overflow = 'hidden';
        }
        dialog.querySelector('.blog-lightbox-close').addEventListener('click', function () { dialog.close(); });
        dialog.querySelector('.blog-lightbox-prev').addEventListener('click', function () { show(current - 1); });
        dialog.querySelector('.blog-lightbox-next').addEventListener('click', function () { show(current + 1); });
        dialog.addEventListener('keydown', function (event) {
            if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                event.preventDefault();
                show(current + (event.key === 'ArrowRight' ? 1 : -1));
            }
        });
        dialog.addEventListener('close', function () {
            document.documentElement.style.overflow = oldOverflow;
            if (opener && opener.isConnected) opener.focus({preventScroll:true});
        });

        var startX = 0, startY = 0, dragged = false, pointerImage = null;
        root.addEventListener('pointerdown', function (event) {
            startX = event.clientX;
            startY = event.clientY;
            dragged = false;
            var item = event.target.closest('.media-3d-item, .blog-detail-image');
            pointerImage = item ? item.querySelector('img') : null;
        }, true);
        root.addEventListener('pointermove', function (event) {
            if (Math.abs(event.clientX - startX) > 10 || Math.abs(event.clientY - startY) > 10) dragged = true;
        }, true);
        root.addEventListener('pointerup', function () {
            if (!dragged && pointerImage) {
                var trigger = pointerImage.closest('.media-3d-item, .blog-detail-image');
                open(images.indexOf(pointerImage), trigger);
            }
            pointerImage = null;
        });
        root.addEventListener('pointercancel', function () { pointerImage = null; });
        images.forEach(function (image, index) {
            var trigger = image.closest('.media-3d-item, .blog-detail-image') || image;
            trigger.tabIndex = 0;
            trigger.setAttribute('role', 'button');
            trigger.setAttribute('aria-label', 'Open image ' + (index + 1) + ' of ' + images.length);
            trigger.addEventListener('click', function (event) {
                if (dragged) return;
                event.preventDefault();
                open(index, trigger);
            });
            trigger.addEventListener('keydown', function (event) {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    open(index, trigger);
                }
            });
        });
    }

    function enhanceVideos(root) {
        root.querySelectorAll('.blog-detail-video').forEach(function (card, index) {
            if (card.querySelector('.blog-video-expand')) return;
            var video = card.querySelector('video');
            if (!video) return;
            var button = document.createElement('button');
            button.type = 'button';
            button.className = 'blog-video-expand';
            button.textContent = 'Expand video';
            button.setAttribute('aria-label', 'Open video ' + (index + 1) + ' in full-screen viewer');
            card.appendChild(button);
            var dialog = document.createElement('dialog');
            dialog.className = 'blog-lightbox blog-video-lightbox';
            dialog.setAttribute('aria-label', 'Video Moments full-screen viewer');
            dialog.innerHTML = '<button type="button" class="blog-lightbox-close" aria-label="Close video viewer">&times;</button>';
            document.body.appendChild(dialog);
            var openDialog = bindViewerHistory(dialog, restoreVideo);
            var oldOverflow;
            function moveVideo(parent, before) {
                var playing = !video.paused && !video.ended;
                parent.insertBefore(video, before || null);
                if (playing) video.play().catch(function (error) {
                    console.error('[blogs] Could not resume expanded video:', error.name);
                    status.textContent = 'Playback paused. Press Play to continue.';
                });
            }
            var status = document.createElement('p');
            status.className = 'blog-lightbox-caption';
            status.setAttribute('role', 'status');
            dialog.appendChild(status);
            button.addEventListener('click', function () {
                if (!openDialog()) return;
                status.textContent = '';
                oldOverflow = document.documentElement.style.overflow;
                document.documentElement.style.overflow = 'hidden';
                moveVideo(dialog, status);
            });
            function restoreVideo() {
                if (dialog.open || video.parentElement === card) return;
                moveVideo(card, button);
                document.documentElement.style.overflow = oldOverflow;
                button.focus({preventScroll:true});
            }
            dialog.querySelector('button').addEventListener('click', function () {
                dialog.close();
                restoreVideo();
            });
            dialog.addEventListener('close', restoreVideo);
        });
    }

    window.VTFBlogGallery = {enhance:enhance, enhanceVideos:enhanceVideos};
})(window, document);
