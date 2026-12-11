/* =========================================================
   Vision To Future — Admin UI Kit
   Toasts, confirm modal, upload helpers, activity log
   ========================================================= */
(function (window, document) {
    'use strict';

    var ACTIVITY_KEY = 'vtf_admin_activity_v1';
    var toastRoot = null;
    var confirmModalEl = null;
    var confirmTitleEl = null;
    var confirmMessageEl = null;
    var confirmOkBtn = null;
    var confirmInstance = null;
    var confirmResolver = null;
    var cropModalEl = null;
    var cropModalTitleEl = null;
    var cropCanvasEl = null;
    var cropZoomInputEl = null;
    var cropResetBtnEl = null;
    var cropApplyBtnEl = null;
    var cropInstance = null;
    var cropResolver = null;
    var cropState = null;

    function byId(id) { return document.getElementById(id); }
    function escapeHTML(value) {
        return String(value || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function ensureToastRoot() {
        if (toastRoot && document.body.contains(toastRoot)) return toastRoot;
        toastRoot = byId('adminToastRoot');
        if (!toastRoot) {
            toastRoot = document.createElement('div');
            toastRoot.id = 'adminToastRoot';
            toastRoot.className = 'admin-toast-root';
            toastRoot.setAttribute('aria-live', 'polite');
            toastRoot.setAttribute('aria-atomic', 'false');
            document.body.appendChild(toastRoot);
        }
        return toastRoot;
    }

    function notify(message, type) {
        var root = ensureToastRoot();
        var kind = (type === 'success' || type === 'error' || type === 'warning') ? type : 'info';
        var icon = kind === 'success' ? 'fa-check-circle' :
            (kind === 'error' ? 'fa-times-circle' : (kind === 'warning' ? 'fa-exclamation-triangle' : 'fa-info-circle'));

        var toast = document.createElement('div');
        toast.className = 'admin-toast is-' + kind;
        toast.innerHTML = '' +
            '<div class="admin-toast-icon"><i class="fa ' + icon + '" aria-hidden="true"></i></div>' +
            '<div class="admin-toast-body">' +
            '  <p>' + escapeHTML(message || '') + '</p>' +
            '  <span class="admin-toast-progress"><em></em></span>' +
            '</div>' +
            '<button type="button" class="admin-toast-close" aria-label="Close notification"><i class="fa fa-times"></i></button>';

        var timeoutId = window.setTimeout(function () { dismissToast(toast); }, 3000);
        var closeBtn = toast.querySelector('.admin-toast-close');
        if (closeBtn) {
            closeBtn.addEventListener('click', function () {
                window.clearTimeout(timeoutId);
                dismissToast(toast);
            });
        }
        root.appendChild(toast);
        window.requestAnimationFrame(function () {
            toast.classList.add('is-visible');
        });
    }

    function dismissToast(toast) {
        if (!toast || !toast.parentNode) return;
        toast.classList.remove('is-visible');
        toast.classList.add('is-hiding');
        window.setTimeout(function () {
            if (toast.parentNode) toast.parentNode.removeChild(toast);
        }, 220);
    }

    function ensureConfirmModal() {
        if (confirmModalEl) return;
        confirmModalEl = document.createElement('div');
        confirmModalEl.className = 'modal fade';
        confirmModalEl.id = 'adminConfirmModal';
        confirmModalEl.tabIndex = -1;
        confirmModalEl.setAttribute('aria-labelledby', 'adminConfirmModalTitle');
        confirmModalEl.setAttribute('aria-hidden', 'true');
        confirmModalEl.innerHTML = '' +
            '<div class="modal-dialog modal-dialog-centered">' +
            '  <div class="modal-content">' +
            '    <div class="modal-header">' +
            '      <h3 class="modal-title" id="adminConfirmModalTitle">Confirm Action</h3>' +
            '      <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>' +
            '    </div>' +
            '    <div class="modal-body">' +
            '      <p id="adminConfirmModalMessage" class="mb-0">Are you sure you want to continue?</p>' +
            '    </div>' +
            '    <div class="modal-footer">' +
            '      <button type="button" class="btn btn-outline-custom" data-bs-dismiss="modal">Cancel</button>' +
            '      <button type="button" class="btn btn-danger" id="adminConfirmModalOk">Confirm</button>' +
            '    </div>' +
            '  </div>' +
            '</div>';
        document.body.appendChild(confirmModalEl);

        confirmTitleEl = byId('adminConfirmModalTitle');
        confirmMessageEl = byId('adminConfirmModalMessage');
        confirmOkBtn = byId('adminConfirmModalOk');

        if (window.bootstrap && window.bootstrap.Modal) {
            confirmInstance = new window.bootstrap.Modal(confirmModalEl, { backdrop: 'static' });
        }

        confirmModalEl.addEventListener('hidden.bs.modal', function () {
            if (confirmResolver) {
                var resolver = confirmResolver;
                confirmResolver = null;
                resolver(false);
            }
        });
        if (confirmOkBtn) {
            confirmOkBtn.addEventListener('click', function () {
                if (confirmResolver) {
                    var resolver = confirmResolver;
                    confirmResolver = null;
                    resolver(true);
                }
                if (confirmInstance) confirmInstance.hide();
            });
        }
    }

    function confirmAction(options) {
        var opts = options || {};
        if (!window.bootstrap || !window.bootstrap.Modal) {
            return Promise.resolve(window.confirm(opts.message || 'Are you sure you want to continue?'));
        }
        ensureConfirmModal();
        if (confirmTitleEl) confirmTitleEl.textContent = opts.title || 'Confirm Action';
        if (confirmMessageEl) confirmMessageEl.textContent = opts.message || 'Are you sure you want to continue?';
        return new Promise(function (resolve) {
            confirmResolver = resolve;
            confirmInstance.show();
        });
    }

    function toDataURL(file) {
        return new Promise(function (resolve, reject) {
            var reader = new FileReader();
            reader.onload = function () { resolve(String(reader.result || '')); };
            reader.onerror = function () { reject(new Error('Failed to read selected file.')); };
            reader.readAsDataURL(file);
        });
    }

    function estimateDataUrlBytes(dataUrl) {
        var str = String(dataUrl || '');
        var comma = str.indexOf(',');
        if (comma === -1) return 0;
        var b64 = str.slice(comma + 1);
        var padding = 0;
        if (b64.endsWith('==')) padding = 2;
        else if (b64.endsWith('=')) padding = 1;
        return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
    }

    function loadImage(src) {
        return new Promise(function (resolve, reject) {
            var image = new Image();
            image.onload = function () { resolve(image); };
            image.onerror = function () { reject(new Error('Failed to load image.')); };
            image.src = src;
        });
    }

    function optimizeImageDataUrl(dataUrl, options) {
        var source = String(dataUrl || '');
        if (!source) return Promise.resolve({ dataUrl: '', bytes: 0 });
        var opts = options || {};
        var maxDimension = Number(opts.maxDimension || 1600);
        if (!(maxDimension > 0)) maxDimension = 1600;
        var qualityStart = Number(opts.quality || 0.82);
        if (!(qualityStart > 0 && qualityStart <= 1)) qualityStart = 0.82;
        var qualityMin = Number(opts.minQuality || 0.6);
        if (!(qualityMin > 0 && qualityMin <= qualityStart)) qualityMin = 0.6;
        var targetBytes = Number(opts.maxBytes || 900 * 1024);
        if (!(targetBytes > 0)) targetBytes = 900 * 1024;
        var outputType = String(opts.outputType || 'image/webp');

        return loadImage(source).then(function (image) {
            var width = image.naturalWidth || image.width || 1;
            var height = image.naturalHeight || image.height || 1;
            var scale = Math.min(1, maxDimension / Math.max(width, height));
            var canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(width * scale));
            canvas.height = Math.max(1, Math.round(height * scale));
            var ctx = canvas.getContext('2d');
            ctx.drawImage(image, 0, 0, canvas.width, canvas.height);

            var quality = qualityStart;
            var best = canvas.toDataURL(outputType, quality);
            var bestBytes = estimateDataUrlBytes(best);
            while (bestBytes > targetBytes && quality > qualityMin) {
                quality = Math.max(qualityMin, quality - 0.08);
                best = canvas.toDataURL(outputType, quality);
                bestBytes = estimateDataUrlBytes(best);
                if (quality === qualityMin) break;
            }
            return { dataUrl: best || source, bytes: bestBytes || estimateDataUrlBytes(source) };
        }).catch(function () {
            return { dataUrl: source, bytes: estimateDataUrlBytes(source) };
        });
    }

    function optimizeImageFile(file, options) {
        return toDataURL(file).then(function (url) {
            return optimizeImageDataUrl(url, options);
        });
    }

    function ensureCropModal() {
        if (cropModalEl) return;
        cropModalEl = document.createElement('div');
        cropModalEl.className = 'modal fade';
        cropModalEl.id = 'adminCropModal';
        cropModalEl.tabIndex = -1;
        cropModalEl.setAttribute('aria-labelledby', 'adminCropModalTitle');
        cropModalEl.setAttribute('aria-hidden', 'true');
        cropModalEl.innerHTML = '' +
            '<div class="modal-dialog modal-dialog-centered modal-lg">' +
            '  <div class="modal-content admin-crop-modal">' +
            '    <div class="modal-header">' +
            '      <h3 class="modal-title" id="adminCropModalTitle">Edit & Crop Image</h3>' +
            '      <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>' +
            '    </div>' +
            '    <div class="modal-body">' +
            '      <p class="admin-crop-help mb-2">Drag image to reposition. Use zoom to fit crop frame.</p>' +
            '      <div class="admin-crop-canvas-wrap">' +
            '        <canvas id="adminCropCanvas" class="admin-crop-canvas" width="900" height="900"></canvas>' +
            '      </div>' +
            '      <div class="admin-crop-controls">' +
            '        <label for="adminCropZoom" class="form-label mb-1">Zoom</label>' +
            '        <input id="adminCropZoom" class="form-range" type="range" min="1" max="3" step="0.01" value="1">' +
            '      </div>' +
            '    </div>' +
            '    <div class="modal-footer">' +
            '      <button type="button" class="btn btn-outline-custom" id="adminCropResetBtn">Reset</button>' +
            '      <button type="button" class="btn btn-primary-custom" id="adminCropApplyBtn">Apply Crop</button>' +
            '    </div>' +
            '  </div>' +
            '</div>';
        document.body.appendChild(cropModalEl);

        cropModalTitleEl = byId('adminCropModalTitle');
        cropCanvasEl = byId('adminCropCanvas');
        cropZoomInputEl = byId('adminCropZoom');
        cropResetBtnEl = byId('adminCropResetBtn');
        cropApplyBtnEl = byId('adminCropApplyBtn');

        if (window.bootstrap && window.bootstrap.Modal) {
            cropInstance = new window.bootstrap.Modal(cropModalEl, { backdrop: 'static' });
        }

        cropModalEl.addEventListener('hidden.bs.modal', function () {
            if (cropResolver) {
                var resolver = cropResolver;
                cropResolver = null;
                resolver('');
            }
        });

        cropCanvasEl.addEventListener('mousedown', function (event) {
            if (!cropState) return;
            cropState.dragging = true;
            cropState.lastX = event.clientX;
            cropState.lastY = event.clientY;
        });
        document.addEventListener('mousemove', function (event) {
            if (!cropState || !cropState.dragging) return;
            var rect = cropCanvasEl.getBoundingClientRect();
            var scaleX = rect.width > 0 ? (cropCanvasEl.width / rect.width) : 1;
            var scaleY = rect.height > 0 ? (cropCanvasEl.height / rect.height) : 1;
            cropState.offsetX += (event.clientX - cropState.lastX) * scaleX;
            cropState.offsetY += (event.clientY - cropState.lastY) * scaleY;
            cropState.lastX = event.clientX;
            cropState.lastY = event.clientY;
            renderCropCanvas();
        });
        document.addEventListener('mouseup', function () {
            if (!cropState) return;
            cropState.dragging = false;
        });
        cropCanvasEl.addEventListener('mouseleave', function () {
            if (!cropState) return;
            cropState.dragging = false;
        });

        cropZoomInputEl.addEventListener('input', function () {
            if (!cropState) return;
            cropState.zoom = Number(cropZoomInputEl.value || 1);
            renderCropCanvas();
        });
        cropResetBtnEl.addEventListener('click', function () {
            if (!cropState) return;
            cropState.zoom = 1;
            cropState.offsetX = 0;
            cropState.offsetY = 0;
            cropZoomInputEl.value = '1';
            renderCropCanvas();
        });
        cropApplyBtnEl.addEventListener('click', function () {
            if (!cropState) return;
            var output;
            try {
                output = cropCanvasEl.toDataURL('image/jpeg', 0.92);
            } catch (error) {
                notify('Cannot crop this image. Check the image server CORS configuration.', 'error');
                return;
            }
            if (cropResolver) {
                var resolver = cropResolver;
                cropResolver = null;
                resolver(output);
            }
            if (cropInstance) cropInstance.hide();
        });
    }

    function renderCropCanvas() {
        if (!cropState || !cropCanvasEl) return;
        var image = cropState.image;
        if (!image) return;
        var ctx = cropCanvasEl.getContext('2d');
        var canvasWidth = cropCanvasEl.width;
        var canvasHeight = cropCanvasEl.height;
        var baseScale = Math.max(canvasWidth / image.width, canvasHeight / image.height);
        var totalScale = baseScale * cropState.zoom;
        var drawWidth = image.width * totalScale;
        var drawHeight = image.height * totalScale;

        var maxOffsetX = Math.max(0, (drawWidth - canvasWidth) / 2);
        var maxOffsetY = Math.max(0, (drawHeight - canvasHeight) / 2);
        if (cropState.offsetX > maxOffsetX) cropState.offsetX = maxOffsetX;
        if (cropState.offsetX < -maxOffsetX) cropState.offsetX = -maxOffsetX;
        if (cropState.offsetY > maxOffsetY) cropState.offsetY = maxOffsetY;
        if (cropState.offsetY < -maxOffsetY) cropState.offsetY = -maxOffsetY;

        var x = (canvasWidth - drawWidth) / 2 + cropState.offsetX;
        var y = (canvasHeight - drawHeight) / 2 + cropState.offsetY;

        ctx.clearRect(0, 0, canvasWidth, canvasHeight);
        ctx.fillStyle = '#f2f6fc';
        ctx.fillRect(0, 0, canvasWidth, canvasHeight);
        ctx.drawImage(image, x, y, drawWidth, drawHeight);
    }

    function openCropEditor(imageUrl, options) {
        if (!imageUrl) return Promise.resolve('');
        if (!window.bootstrap || !window.bootstrap.Modal) return Promise.resolve(imageUrl);
        ensureCropModal();
        var opts = options || {};
        var aspectRatio = Number(opts.aspectRatio || 1);
        if (!(aspectRatio > 0)) aspectRatio = 1;
        if (cropModalTitleEl) cropModalTitleEl.textContent = opts.title || 'Edit & Crop Image';
        return new Promise(function (resolve) {
            var image = new Image();
            if (opts.crossOrigin && /^https?:\/\//i.test(imageUrl)) image.crossOrigin = 'anonymous';
            image.onload = function () {
                var canvasWidth = 900;
                var canvasHeight = Math.round(canvasWidth / aspectRatio);
                if (canvasHeight > 900) {
                    canvasHeight = 900;
                    canvasWidth = Math.round(canvasHeight * aspectRatio);
                }
                cropCanvasEl.width = canvasWidth;
                cropCanvasEl.height = canvasHeight;
                cropState = {
                    image: image,
                    zoom: 1,
                    offsetX: 0,
                    offsetY: 0,
                    dragging: false,
                    lastX: 0,
                    lastY: 0
                };
                if (cropZoomInputEl) cropZoomInputEl.value = '1';
                renderCropCanvas();
                cropResolver = function (result) { resolve(result || ''); };
                cropInstance.show();
            };
            image.onerror = function () {
                notify('Failed to load image for crop.', 'error');
                resolve('');
            };
            image.src = imageUrl;
        });
    }

    function attachSingleImageUpload(config) {
        var options = config || {};
        var input = byId(options.inputId);
        var dropzone = byId(options.dropZoneId);
        var hidden = byId(options.hiddenFieldId);
        var preview = byId(options.previewId);
        var browseBtn = byId(options.browseButtonId);
        var maxBytes = options.maxMB === null ? Infinity : (Number(options.maxMB || 5) * 1024 * 1024);
        var cropAspectRatio = Number(options.cropAspectRatio || 1);
        var cropTitle = options.cropTitle || 'Edit & Crop Image';
        var lastName = 'Uploaded image';
        var lastSize = 0;
        var processing = false;
        if (!input || !dropzone || !hidden || !preview) return;

        function setPreview(url, name, size) {
            if (!url) {
                preview.innerHTML = '<div class="admin-upload-empty">No image selected.</div>';
                return;
            }
            lastName = name || 'Uploaded image';
            lastSize = Number(size || 0);
            var kb = size ? Math.max(1, Math.round(size / 1024)) : 0;
            preview.innerHTML = '' +
                '<div class="admin-upload-item">' +
                '  <div class="admin-upload-item-media"><img src="' + escapeHTML(url) + '" alt="Selected image preview"></div>' +
                '  <div class="admin-upload-item-meta">' +
                '    <strong>' + escapeHTML(name || 'Uploaded image') + '</strong>' +
                '    <small>' + (kb ? (kb + ' KB') : 'Stored image') + '</small>' +
                '    <div class="admin-upload-item-actions">' +
                '      <button type="button" class="btn btn-outline-custom btn-sm" data-upload-crop>Edit / Crop</button>' +
                '      <button type="button" class="btn btn-outline-custom btn-sm" data-upload-replace>Replace</button>' +
                '      <button type="button" class="btn btn-light-custom btn-sm" data-upload-remove>Remove</button>' +
                '    </div>' +
                '  </div>' +
                '</div>';
            var cropBtn = preview.querySelector('[data-upload-crop]');
            var replaceBtn = preview.querySelector('[data-upload-replace]');
            var removeBtn = preview.querySelector('[data-upload-remove]');
            if (cropBtn) {
                cropBtn.addEventListener('click', function () {
                    if (processing) return;
                    processing = true;
                    if (typeof options.onProcessingChange === 'function') options.onProcessingChange(true);
                    var source = hidden.value || url;
                    Promise.resolve().then(function () {
                        return typeof options.resolveCropSource === 'function' ? options.resolveCropSource(source) : source;
                    }).then(function (cropSource) {
                        return openCropEditor(cropSource, { title: cropTitle, aspectRatio: cropAspectRatio, crossOrigin: options.crossOrigin })
                            .finally(function () { if (cropSource.indexOf('blob:') === 0) URL.revokeObjectURL(cropSource); });
                    }).then(function (croppedUrl) {
                        if (!croppedUrl) return;
                        hidden.value = croppedUrl;
                        setPreview(croppedUrl, lastName + ' (edited)', lastSize);
                        if (typeof options.onValueChange === 'function') options.onValueChange();
                        notify('Image cropped successfully.', 'success');
                    }).catch(function (error) {
                        notify(error.message || 'Unable to load the image for cropping.', 'error');
                    }).finally(function () {
                        processing = false;
                        if (typeof options.onProcessingChange === 'function') options.onProcessingChange(false);
                    });
                });
            }
            if (replaceBtn) replaceBtn.addEventListener('click', function () { input.click(); });
            if (removeBtn) {
                removeBtn.addEventListener('click', function () {
                    confirmAction({ title: 'Remove Image', message: 'Remove the selected image?' }).then(function (ok) {
                        if (!ok) return;
                        hidden.value = '';
                        input.value = '';
                        setPreview('', '', 0);
                        if (typeof options.onValueChange === 'function') options.onValueChange();
                    });
                });
            }
        }

        async function processFile(file) {
            if (!file || processing) return;
            var mime = String(file.type || '').toLowerCase();
            if (mime !== 'image/jpeg' && mime !== 'image/jpg' && mime !== 'image/png' && mime !== 'image/webp') {
                notify('Invalid image format. Please upload JPG, JPEG, PNG or WebP.', 'error');
                return;
            }
            if (file.size > maxBytes) {
                notify('File size exceeds the allowed limit.', 'error');
                return;
            }
            processing = true;
            if (typeof options.onProcessingChange === 'function') options.onProcessingChange(true);
            try {
                var outputType = (mime === 'image/png' || mime === 'image/webp') ? 'image/webp' : 'image/jpeg';
                var optimized = await optimizeImageFile(file, {
                    maxDimension: 1600,
                    outputType: outputType,
                    quality: 0.82,
                    minQuality: 0.6,
                    maxBytes: 900 * 1024
                });
                hidden.value = optimized.dataUrl;
                setPreview(optimized.dataUrl, file.name, optimized.bytes || file.size);
                notify('Image uploaded successfully.', 'success');
            } catch (error) {
                notify('Failed to upload image.', 'error');
            } finally {
                processing = false;
                if (typeof options.onProcessingChange === 'function') options.onProcessingChange(false);
            }
        }

        input.addEventListener('change', function () {
            var file = input.files && input.files[0] ? input.files[0] : null;
            processFile(file);
        });
        hidden.addEventListener('change', function () {
            setPreview(hidden.value || '', 'Stored image', 0);
        });

        if (browseBtn) browseBtn.addEventListener('click', function () { input.click(); });
        dropzone.addEventListener('click', function (event) {
            if (event.target && event.target.closest('button')) return;
            input.click();
        });
        dropzone.addEventListener('dragover', function (event) {
            event.preventDefault();
            dropzone.classList.add('is-dragover');
        });
        dropzone.addEventListener('dragleave', function () {
            dropzone.classList.remove('is-dragover');
        });
        dropzone.addEventListener('drop', function (event) {
            event.preventDefault();
            dropzone.classList.remove('is-dragover');
            var file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0]
                ? event.dataTransfer.files[0]
                : null;
            processFile(file);
        });
        dropzone.addEventListener('keydown', function (event) {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                input.click();
            }
        });

        setPreview(hidden.value || '', 'Stored image', 0);
    }

    function getStore(key, fallback) {
        try {
            var raw = window.localStorage.getItem(key);
            if (!raw) return fallback;
            var parsed = JSON.parse(raw);
            return parsed === null ? fallback : parsed;
        } catch (error) {
            return fallback;
        }
    }

    function setStore(key, value) {
        try {
            window.localStorage.setItem(key, JSON.stringify(value));
            return true;
        } catch (error) {
            return false;
        }
    }

    function logActivity(action, details) {
        var list = getStore(ACTIVITY_KEY, []);
        list.unshift({
            action: String(action || '').trim() || 'Updated record',
            details: String(details || '').trim(),
            at: new Date().toISOString()
        });
        if (list.length > 100) list = list.slice(0, 100);
        setStore(ACTIVITY_KEY, list);
    }

    window.VTFAdminUI = {
        notify: notify,
        confirm: confirmAction,
        attachSingleImageUpload: attachSingleImageUpload,
        openCropEditor: openCropEditor,
        optimizeImageDataUrl: optimizeImageDataUrl,
        optimizeImageFile: optimizeImageFile,
        logActivity: logActivity,
        getActivity: function () { return getStore(ACTIVITY_KEY, []); }
    };
})(window, document);
