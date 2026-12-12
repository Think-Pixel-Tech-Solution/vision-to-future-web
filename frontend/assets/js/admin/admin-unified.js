/* =========================================================
   Vision To Future — Unified Admin Controls
   Team + Pricing + Projects (frontend storage)
   ========================================================= */
(function (window, document) {
    'use strict';

    var pricingSlots = ['basic', 'modern', 'premium'];

    var teamState = [];
    var teamVersion = '';
    var teamBusy = false;
    var teamLoaded = false;
    var teamImageProcessing = false;
    var projectState = [];
    var projectsVersion = '';
    var projectsLoaded = false;
    var projectsBusy = false;
    var projectImageProcessing = false;
    var projectFormDirty = false;
    var projectGalleryDraft = [];

    function byId(id) { return document.getElementById(id); }
    function clone(obj) { return JSON.parse(JSON.stringify(obj)); }
    function refreshUploadPreview(hiddenFieldId) {
        var field = byId(hiddenFieldId);
        if (!field) return;
        field.dispatchEvent(new Event('change', { bubbles: true }));
    }
    function parseDraftIndex(value) {
        var raw = String(value == null ? '' : value).trim();
        if (!raw) return -1;
        var index = Number(raw);
        if (!Number.isInteger(index) || index < 0) return -1;
        return index;
    }

    function parseJSON(raw, fallback) {
        if (!raw) return fallback;
        try {
            var parsed = JSON.parse(raw);
            return parsed === null ? fallback : parsed;
        } catch (error) {
            return fallback;
        }
    }

    function getStore(key, fallback) {
        try {
            return parseJSON(window.localStorage.getItem(key), fallback);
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

    function removeStore(key) {
        try {
            window.localStorage.removeItem(key);
        } catch (error) {
            // ignore
        }
    }

    function setGlobalNotice(message, type) {
        var root = byId('adminNotice');
        if (!root) return;
        root.textContent = message || '';
        root.className = 'admin-notice' + (type ? ' is-' + type : '');
        if (window.VTFAdminUI && typeof window.VTFAdminUI.notify === 'function') {
            window.VTFAdminUI.notify(message || '', type || 'info');
        }
    }
    function notify(message, type) {
        if (window.VTFAdminUI && typeof window.VTFAdminUI.notify === 'function') {
            window.VTFAdminUI.notify(message || '', type || 'info');
        }
    }
    function confirmAction(options) {
        if (window.VTFAdminUI && typeof window.VTFAdminUI.confirm === 'function') {
            return window.VTFAdminUI.confirm(options);
        }
        console.error('[admin] Confirmation system is unavailable.');
        return Promise.resolve(false);
    }
    function toDataURL(file) {
        return new Promise(function (resolve, reject) {
            var reader = new FileReader();
            reader.onload = function () { resolve(String(reader.result || '')); };
            reader.onerror = function () { reject(new Error('Failed to read selected file.')); };
            reader.readAsDataURL(file);
        });
    }
    function optimizeProjectImageFile(file) {
        if (window.VTFAdminUI && typeof window.VTFAdminUI.optimizeImageFile === 'function') {
            var mime = String((file && file.type) || '').toLowerCase();
            var outputType = (mime === 'image/png' || mime === 'image/webp') ? 'image/webp' : 'image/jpeg';
            return window.VTFAdminUI.optimizeImageFile(file, {
                maxDimension: 1600,
                outputType: outputType,
                quality: 0.82,
                minQuality: 0.6,
                maxBytes: 900 * 1024
            }).then(function (result) {
                return result && result.dataUrl ? String(result.dataUrl) : '';
            });
        }
        return toDataURL(file);
    }
    function optimizeProjectImageDataUrl(dataUrl) {
        var source = String(dataUrl || '').trim();
        if (!source) return Promise.resolve('');
        if (window.VTFAdminUI && typeof window.VTFAdminUI.optimizeImageDataUrl === 'function') {
            return window.VTFAdminUI.optimizeImageDataUrl(source, {
                maxDimension: 1600,
                outputType: 'image/webp',
                quality: 0.82,
                minQuality: 0.6,
                maxBytes: 900 * 1024
            }).then(function (result) {
                return result && result.dataUrl ? String(result.dataUrl) : source;
            });
        }
        return Promise.resolve(source);
    }
    function escapeHTML(value) {
        return String(value || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }
    function setProjectGalleryDraft(images) {
        projectGalleryDraft = Array.isArray(images)
            ? images.map(function (item) { return String(item || '').trim(); }).filter(function (item) { return item.length > 0; })
            : [];
        var hidden = byId('projectGalleryImages');
        if (hidden) hidden.value = JSON.stringify(projectGalleryDraft);
    }
    function renderProjectGalleryPreview() {
        var root = byId('projectGalleryPreview');
        if (!root) return;
        if (!projectGalleryDraft.length) {
            root.innerHTML = '<div class="admin-upload-empty">No gallery images selected.</div>';
            return;
        }
        root.innerHTML = projectGalleryDraft.map(function (image, index) {
            return '' +
                '<div class="admin-upload-item" data-gallery-item="' + index + '">' +
                '  <div class="admin-upload-item-media"><img src="' + escapeHTML(image) + '" alt="Gallery image preview"></div>' +
                '  <div class="admin-upload-item-meta">' +
                '    <strong>Gallery Image ' + (index + 1) + '</strong>' +
                '    <small>Ready to save</small>' +
                '    <div class="admin-upload-item-actions">' +
                '      <button type="button" class="btn btn-light-custom btn-sm" data-gallery-remove="' + index + '">Remove</button>' +
                '    </div>' +
                '  </div>' +
                '</div>';
        }).join('');
    }
    function bindProjectGalleryUpload() {
        var input = byId('projectGalleryInput');
        var dropzone = byId('projectGalleryDropZone');
        var browseBtn = byId('projectGalleryBrowseBtn');
        var preview = byId('projectGalleryPreview');
        if (!input || !dropzone || !browseBtn || !preview) return;
        var maxBytes = 8 * 1024 * 1024;
        var acceptedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];

        function preventDefaults(event) {
            event.preventDefault();
            event.stopPropagation();
        }

        async function appendFiles(files) {
            if (projectsBusy || projectImageProcessing || !projectsLoaded || !files || !files.length) return;
            var accepted = [];
            var hasInvalidType = false;
            var hasInvalidSize = false;
            for (var i = 0; i < files.length; i += 1) {
                var file = files[i];
                var type = String(file.type || '').toLowerCase();
                if (acceptedTypes.indexOf(type) === -1) {
                    hasInvalidType = true;
                    continue;
                }
                if (file.size > maxBytes) {
                    hasInvalidSize = true;
                    continue;
                }
                accepted.push(file);
            }
            if (!accepted.length) {
                if (hasInvalidType) notify('Invalid image format. Please upload JPG, JPEG, PNG or WebP.', 'error');
                else if (hasInvalidSize) notify('File size exceeds the allowed limit.', 'error');
                return;
            }
            projectImageProcessing = true;
            setProjectsBusy(false);
            try {
                for (var j = 0; j < accepted.length; j += 1) {
                    var optimized = await optimizeProjectImageFile(accepted[j]);
                    if (optimized) projectGalleryDraft.push(optimized);
                }
                setProjectGalleryDraft(projectGalleryDraft);
                renderProjectGalleryPreview();
                projectFormDirty = true;
                notify('Gallery images uploaded successfully.', 'success');
                if (hasInvalidType) notify('Some files were skipped due to invalid format.', 'warning');
                if (hasInvalidSize) notify('Some files were skipped due to file size limits.', 'warning');
            } catch (error) {
                notify('Failed to upload image.', 'error');
            } finally {
                input.value = '';
                projectImageProcessing = false;
                setProjectsBusy(false);
            }
        }

        browseBtn.addEventListener('click', function (event) {
            event.preventDefault();
            input.click();
        });
        input.addEventListener('change', function () {
            var files = input.files ? Array.prototype.slice.call(input.files) : [];
            appendFiles(files);
        });
        dropzone.addEventListener('dragenter', function (event) { preventDefaults(event); dropzone.classList.add('is-dragover'); });
        dropzone.addEventListener('dragover', function (event) { preventDefaults(event); dropzone.classList.add('is-dragover'); });
        dropzone.addEventListener('dragleave', function (event) { preventDefaults(event); dropzone.classList.remove('is-dragover'); });
        dropzone.addEventListener('drop', function (event) {
            preventDefaults(event);
            dropzone.classList.remove('is-dragover');
            var files = event.dataTransfer && event.dataTransfer.files ? Array.prototype.slice.call(event.dataTransfer.files) : [];
            appendFiles(files);
        });
        dropzone.addEventListener('click', function (event) {
            if (projectsBusy || projectImageProcessing || !projectsLoaded) return;
            if (event.target.closest('button')) return;
            input.click();
        });
        dropzone.addEventListener('keydown', function (event) {
            if (projectsBusy || projectImageProcessing || !projectsLoaded) return;
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                input.click();
            }
        });
        preview.addEventListener('click', function (event) {
            if (projectsBusy || projectImageProcessing || !projectsLoaded) return;
            var removeBtn = event.target.closest('[data-gallery-remove]');
            if (!removeBtn) return;
            var index = Number(removeBtn.getAttribute('data-gallery-remove'));
            if (Number.isNaN(index) || index < 0 || index >= projectGalleryDraft.length) return;
            setProjectsBusy(true);
            confirmAction({ title: 'Remove Gallery Image', message: 'Remove this gallery image?' }).then(function (ok) {
                if (ok) {
                    projectGalleryDraft.splice(index, 1);
                    projectFormDirty = true;
                    setProjectGalleryDraft(projectGalleryDraft);
                    renderProjectGalleryPreview();
                }
            }).finally(function () {
                setProjectsBusy(false);
            });
        });
    }

    /* ---------- Team ---------- */
    function setTeamBusy(value) {
        teamBusy = value;
        var section = byId('admin-section-team');
        if (section) section.querySelectorAll('input, textarea, button').forEach(function (element) {
            element.disabled = value || !teamLoaded || teamImageProcessing;
        });
        var retry = byId('retryTeamLoadBtn');
        if (retry) {
            retry.disabled = value || teamLoaded;
            retry.hidden = teamLoaded;
        }
    }

    function applyTeamSnapshot(snapshot) {
        teamVersion = snapshot.version;
        teamState = snapshot.members.map(function (item) {
            return {
                id: item.id, name: item.name, role: item.role, experience: item.experience || '',
                bio: item.bio || '', skills: item.skills || '', displayOrder: item.display_order || 0,
                status: item.status, director: item.director, mediaId: item.media_asset_id,
                image: item.public_url || item.legacy_image_url || '',
                savedImage: item.public_url || item.legacy_image_url || '',
                preserveLegacy: Boolean(item.legacy_image_url)
            };
        });
        teamLoaded = true;
        window.VTFTeamSnapshot = teamState.slice();
        renderTeamRows();
        document.dispatchEvent(new CustomEvent('vtf-admin-data-updated'));
    }

    async function loadTeam() {
        setTeamBusy(true);
        byId('teamStatus').textContent = 'Loading team members...';
        try {
            applyTeamSnapshot(await window.VTFTeamAPI.adminList());
            byId('teamStatus').textContent = teamState.length ? '' : 'No team members saved yet.';
        } catch (error) {
            teamLoaded = false;
            window.VTFTeamSnapshot = null;
            document.dispatchEvent(new CustomEvent('vtf-admin-data-updated'));
            byId('teamStatus').textContent = 'Unable to load team members. ' + error.message;
        } finally { setTeamBusy(false); }
    }

    function renderTeamRows() {
        var body = byId('teamAdminRows');
        if (!body) return;
        if (!teamState.length) {
            body.innerHTML = '<tr><td colspan="5"><div class="table-empty">No team members added.</div></td></tr>';
            return;
        }
        body.innerHTML = teamState.map(function (member, index) {
            return '' +
                '<tr>' +
                '  <td>' + (index + 1) + '</td>' +
                '  <td><strong>' + escapeHTML(member.name || '') + '</strong></td>' +
                '  <td>' + escapeHTML(member.role || '') + '</td>' +
                '  <td>' + escapeHTML(member.experience || '') + '</td>' +
                '  <td>' +
                '    <div class="table-actions">' +
                '      <button type="button" class="btn-admin-action" data-team-edit="' + index + '">Edit</button>' +
                '      <button type="button" class="btn-admin-action is-danger" data-team-delete="' + index + '">Delete</button>' +
                '    </div>' +
                '  </td>' +
                '</tr>';
        }).join('');
    }

    function clearTeamForm() {
        byId('teamEditIndex').value = '';
        byId('teamName').value = '';
        byId('teamRole').value = '';
        byId('teamExperience').value = '';
        byId('teamBio').value = '';
        if (byId('teamSkills')) byId('teamSkills').value = '';
        if (byId('teamDisplayOrder')) byId('teamDisplayOrder').value = '';
        byId('teamImage').value = '';
        refreshUploadPreview('teamImage');
        byId('teamDirector').checked = false;
        byId('saveTeamMemberBtn').textContent = 'Add Team Member';
    }

    function bindTeam() {
        var form = byId('teamMemberForm');
        var rows = byId('teamAdminRows');
        var saveAllBtn = byId('saveTeamChangesBtn');
        var resetBtn = byId('resetTeamChangesBtn');
        if (!form || !rows || !saveAllBtn || !resetBtn) return;
        byId('retryTeamLoadBtn').addEventListener('click', function () { if (!teamBusy) loadTeam(); });

        form.addEventListener('submit', function (event) {
            event.preventDefault();
            if (teamBusy || teamImageProcessing || !teamLoaded) return;
            var editIndex = parseDraftIndex(byId('teamEditIndex').value);
            var oldMember = editIndex >= 0 ? teamState[editIndex] : null;
            var member = Object.assign({}, editIndex >= 0 ? teamState[editIndex] : {}, {
                name: byId('teamName').value.trim(),
                role: byId('teamRole').value.trim(),
                experience: byId('teamExperience').value.trim(),
                bio: byId('teamBio').value.trim(),
                skills: byId('teamSkills') ? byId('teamSkills').value.trim() : '',
                displayOrder: byId('teamDisplayOrder') && Number(byId('teamDisplayOrder').value) > 0 ? Number(byId('teamDisplayOrder').value) : 0,
                image: byId('teamImage').value.trim(),
                director: byId('teamDirector').checked
            });
            if (oldMember && member.image !== oldMember.image) {
                member.mediaId = null;
                member.savedImage = '';
                member.preserveLegacy = false;
            }
            if (!member.name || !member.role) {
                setGlobalNotice('Please fill name and role for team member.', 'error');
                return;
            }
            if (member.director) {
                teamState = teamState.map(function (item, index) {
                    if (index === editIndex) return item;
                    item.director = false;
                    return item;
                });
            }
            if (editIndex === -1) teamState.push(member);
            else teamState[editIndex] = member;
            renderTeamRows();
            clearTeamForm();
            setGlobalNotice('Team member updated in admin draft. Click "Save Team Changes".', 'info');
        });

        rows.addEventListener('click', function (event) {
            if (teamBusy || teamImageProcessing || !teamLoaded) return;
            var editBtn = event.target.closest('[data-team-edit]');
            var deleteBtn = event.target.closest('[data-team-delete]');
            if (editBtn) {
                var index = Number(editBtn.getAttribute('data-team-edit'));
                var member = teamState[index];
                if (!member) return;
                byId('teamEditIndex').value = String(index);
                byId('teamName').value = member.name || '';
                byId('teamRole').value = member.role || '';
                byId('teamExperience').value = member.experience || '';
                byId('teamBio').value = member.bio || '';
                if (byId('teamSkills')) byId('teamSkills').value = member.skills || '';
                if (byId('teamDisplayOrder')) byId('teamDisplayOrder').value = member.displayOrder || '';
                byId('teamImage').value = member.image || '';
                refreshUploadPreview('teamImage');
                byId('teamDirector').checked = Boolean(member.director);
                byId('saveTeamMemberBtn').textContent = 'Update Team Member';
                return;
            }
            if (deleteBtn) {
                var removeIndex = Number(deleteBtn.getAttribute('data-team-delete'));
                if (!Number.isNaN(removeIndex)) {
                    setTeamBusy(true);
                    confirmAction({ title: 'Delete Team Member', message: 'Delete this team member from draft list?' }).then(function (ok) {
                        if (!ok) return;
                        teamState.splice(removeIndex, 1);
                        renderTeamRows();
                        setGlobalNotice('Team member removed in admin draft. Click "Save Team Changes".', 'info');
                    }).finally(function () { setTeamBusy(false); });
                }
            }
        });

        saveAllBtn.addEventListener('click', async function () {
            if (teamBusy || teamImageProcessing || !teamLoaded) return;
            if (byId('teamName').value.trim() || byId('teamRole').value.trim() ||
                byId('teamExperience').value.trim() || byId('teamBio').value.trim() ||
                byId('teamSkills').value.trim() || byId('teamDisplayOrder').value ||
                byId('teamImage').value || byId('teamDirector').checked || byId('teamEditIndex').value) {
                byId('teamStatus').textContent = 'Add or update the member in the form before saving the team.';
                return;
            }
            if (teamState.length > 100 || teamState.filter(function (m) { return m.director; }).length > 1 || teamState.some(function (m) {
                return !m.name.trim() || m.name.trim().length > 160 || !m.role.trim() || m.role.trim().length > 160 ||
                    m.experience.length > 200 || m.bio.length > 2000 || m.skills.length > 500 ||
                    !Number.isInteger(m.displayOrder) || m.displayOrder < 0 || m.displayOrder > 999999999 ||
                    (m.status && m.status !== 'active' && m.status !== 'inactive');
            })) {
                byId('teamStatus').textContent = 'Check all team entries: names and roles are required, and field limits must be respected.';
                return;
            }
            setTeamBusy(true);
            window.VTFNotifications.setLoading(saveAllBtn, true);
            byId('teamStatus').textContent = 'Saving team changes...';
            try {
                for (var i = 0; i < teamState.length; i++) {
                    var member = teamState[i];
                    if (member.image && member.image !== member.savedImage) {
                        if (!/^data:image\/(jpeg|png|webp);base64,/i.test(member.image)) throw new Error('Select a valid image for ' + member.name + '.');
                        var blob = await (await fetch(member.image)).blob();
                        var uploaded = await window.VTFTeamAPI.upload(blob);
                        member.mediaId = uploaded.id;
                        member.savedImage = member.image;
                        member.preserveLegacy = false;
                    }
                }
                var payload = teamState.map(function (m) {
                    return { id: m.id || null, name: m.name, role: m.role, experience: m.experience,
                        bio: m.bio, skills: m.skills, display_order: m.displayOrder, status: m.status || 'active',
                        director: Boolean(m.director), media_asset_id: m.mediaId || null,
                        preserve_legacy: Boolean(m.preserveLegacy) };
                });
                applyTeamSnapshot(await window.VTFTeamAPI.save(payload, teamVersion));
                document.dispatchEvent(new CustomEvent('vtf-admin-data-updated'));
                byId('teamStatus').textContent = 'Team changes saved successfully.';
                notify('Team changes saved successfully.', 'success');
            } catch (error) {
                console.error('[team] Save failed.');
                byId('teamStatus').textContent = 'Unable to save team changes. Please try again.';
                notify('Unable to save team changes.', 'error');
            } finally { window.VTFNotifications.setLoading(saveAllBtn, false); setTeamBusy(false); }
        });

        resetBtn.addEventListener('click', async function () {
            if (teamBusy || teamImageProcessing || !teamLoaded) return;
            setTeamBusy(true);
            try {
                var ok = await confirmAction({ title: 'Clear Team Data', message: 'Remove all team members from the draft? Click Save Team Changes to publish.' });
                if (!ok) return;
                teamState = [];
                renderTeamRows();
                clearTeamForm();
                byId('teamStatus').textContent = 'Team draft cleared. Save Team Changes to publish.';
            } finally { setTeamBusy(false); }
        });
    }

    /* ---------- Pricing ---------- */
    function pricingSpecificationRow(spec) {
        return '<div class="pricing-spec-row d-flex gap-2 mb-2" data-pricing-spec-row>' +
            '<button type="button" class="pricing-spec-drag" data-pricing-drag aria-label="Drag to reorder specification" title="Drag to reorder"><i class="fa fa-bars" aria-hidden="true"></i></button>' +
            '<input class="form-control" aria-label="Specification" data-pricing-spec value="' + escapeHTML(spec) + '">' +
            '<div class="pricing-spec-moves"><button type="button" data-pricing-move="up" aria-label="Move specification up" title="Move up">&uarr;</button>' +
            '<button type="button" data-pricing-move="down" aria-label="Move specification down" title="Move down">&darr;</button></div>' +
            '<button type="button" class="btn btn-light-custom btn-sm" data-pricing-remove-spec aria-label="Remove specification">Remove</button></div>';
    }

    function renderPricingAdminForm(pricing, refreshedSlot) {
        var root = byId('adminUnifiedPricingForm');
        if (!root) return;
        var markup = pricingSlots.map(function (slot) {
            var pkg = pricing.find(function (item) { return item.id === slot; });
            var specs = pkg ? window.VTFPricingAPI.specificationLines(pkg.specs) : [];
            if (!specs.length) specs = [''];
            return '' +
                '<div class="admin-package" data-pricing-slot="' + slot + '" data-existing="' + Boolean(pkg) + '">' +
                '  <h4 class="admin-package-title">Package ' + slot.charAt(0).toUpperCase() + slot.slice(1) + '</h4>' +
                '  <label class="form-label" for="pricing-' + slot + '-name">Package Name</label>' +
                '  <input id="pricing-' + slot + '-name" class="form-control" data-pricing-field="name" value="' + escapeHTML(pkg ? pkg.name : '') + '">' +
                '  <label class="form-label" for="pricing-' + slot + '-price">Price (₹ per Sq. Ft.)</label>' +
                '  <input id="pricing-' + slot + '-price" class="form-control" type="number" min="0" max="999999999999" step="1" data-pricing-field="price" value="' + (pkg ? Number(pkg.price) : 0) + '">' +
                '  <div id="pricing-' + slot + '-specs-label" class="form-label">Specifications</div>' +
                '  <div data-pricing-specs role="group" aria-labelledby="pricing-' + slot + '-specs-label">' + specs.map(function (spec) {
                    return pricingSpecificationRow(spec);
                }).join('') + '</div>' +
                '  <div class="d-flex gap-2 flex-wrap"><button type="button" class="btn btn-outline-custom btn-sm" data-pricing-add-spec>Add specification</button>' +
                '  <button type="button" class="btn btn-primary-custom btn-sm" data-pricing-save>' + (pkg ? 'Save Changes' : 'Add Package') + '</button>' +
                (pkg ? '  <button type="button" class="btn btn-light-custom btn-sm" data-pricing-delete>Delete</button>' : '') + '</div>' +
                '</div>';
        }).join('');
        if (!refreshedSlot) {
            root.innerHTML = markup;
        } else {
            var container = document.createElement('div');
            container.innerHTML = markup;
            var current = root.querySelector('[data-pricing-slot="' + refreshedSlot + '"]');
            var replacement = container.querySelector('[data-pricing-slot="' + refreshedSlot + '"]');
            if (current && replacement) current.replaceWith(replacement);
        }
    }

    function bindPricing() {
        var form = byId('adminUnifiedPricingForm');
        var notice = byId('pricingAdminNotice');
        if (!form || !notice) return;
        var busy = false;
        var loaded = false;
        var pendingRefresh = '';
        var dragging = null;
        function status(message) { notice.textContent = message; }
        function endDrag() {
            if (!dragging) return;
            var current = dragging;
            dragging = null;
            current.row.classList.remove('is-dragging');
            if (form.hasPointerCapture(current.id)) form.releasePointerCapture(current.id);
            status('Specification order updated in the draft. Select Save Changes to publish.');
        }
        form.addEventListener('pointerdown', function (event) {
            var handle = event.target.closest('[data-pricing-drag]');
            if (!handle || busy || dragging || !event.isPrimary || event.button !== 0) return;
            event.preventDefault();
            var row = handle.closest('[data-pricing-spec-row]');
            dragging = {handle: handle, row: row, list: row.parentElement, id: event.pointerId};
            form.setPointerCapture(event.pointerId);
            row.classList.add('is-dragging');
            handle.focus({preventScroll: true});
        });
        form.addEventListener('pointermove', function (event) {
            if (!dragging || dragging.id !== event.pointerId) return;
            var hit = document.elementFromPoint(event.clientX, event.clientY);
            var target = hit && hit.closest('[data-pricing-spec-row]');
            if (!target || target === dragging.row || target.parentElement !== dragging.list) return;
            var rect = target.getBoundingClientRect();
            dragging.list.insertBefore(dragging.row, event.clientY < rect.top + rect.height / 2 ? target : target.nextSibling);
        });
        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (type) {
            form.addEventListener(type, function (event) {
                if (dragging && dragging.id === event.pointerId) endDrag();
            });
        });
        function lock(value) {
            if (value) endDrag();
            busy = value;
            form.querySelectorAll('input, button').forEach(function (element) { element.disabled = value; });
        }
        async function reload(refreshedSlot) {
            status('Loading pricing packages...');
            try {
                var packages = await window.VTFPricingAPI.list();
                renderPricingAdminForm(packages, refreshedSlot);
                loaded = true;
                status(packages.length ? '' : 'No pricing packages yet. Add one below.');
            } catch (error) {
                status('Unable to load pricing packages. ' + error.message);
                if (!loaded) form.innerHTML = '<button type="button" class="btn btn-outline-custom" data-pricing-retry>Retry</button>';
                throw error;
            }
        }
        form.addEventListener('submit', function (event) { event.preventDefault(); });
        form.addEventListener('click', async function (event) {
            var button = event.target.closest('button');
            if (!button || busy) return;
            if (button.hasAttribute('data-pricing-retry')) {
                lock(true);
                try {
                    await reload(pendingRefresh);
                    if (pendingRefresh) button.remove();
                    pendingRefresh = '';
                } catch (error) { console.error('[pricing] Load failed:', error.message); }
                finally {
                    if (pendingRefresh) button.disabled = false;
                    else lock(false);
                    busy = false;
                }
                return;
            }
            var card = button.closest('[data-pricing-slot]');
            if (!card) return;
            if (button.hasAttribute('data-pricing-drag')) return;
            if (button.hasAttribute('data-pricing-move')) {
                var moving = button.closest('[data-pricing-spec-row]');
                var up = button.getAttribute('data-pricing-move') === 'up';
                var adjacent = up ? moving.previousElementSibling : moving.nextElementSibling;
                if (adjacent) {
                    moving.parentElement.insertBefore(moving, up ? adjacent : adjacent.nextSibling);
                    button.focus({preventScroll: true});
                    status('Specification order updated in the draft. Select Save Changes to publish.');
                }
                return;
            }
            if (button.hasAttribute('data-pricing-add-spec')) {
                var list = card.querySelector('[data-pricing-specs]');
                list.insertAdjacentHTML('beforeend', pricingSpecificationRow(''));
                var row = list.lastElementChild;
                row.querySelector('input').focus();
                return;
            }
            if (button.hasAttribute('data-pricing-remove-spec')) {
                button.parentElement.remove();
                return;
            }
            var deleting = button.hasAttribute('data-pricing-delete');
            if (!deleting && !button.hasAttribute('data-pricing-save')) return;
            var id = card.getAttribute('data-pricing-slot');
            var existing = card.getAttribute('data-existing') === 'true';
            var priceText = card.querySelector('[data-pricing-field="price"]').value.trim();
            var name = card.querySelector('[data-pricing-field="name"]').value.trim();
            var specs = Array.prototype.map.call(card.querySelectorAll('[data-pricing-spec]'), function (field) { return field.value.trim(); });
            var price = Number(priceText);
            if (!deleting && (!name || !priceText || !Number.isSafeInteger(price) || price < 0 || price > 999999999999 || !specs.length || specs.some(function (spec) { return !spec; }))) {
                status('Enter a name, a non-negative whole-number price and at least one non-empty specification.');
                return;
            }
            lock(true);
            try {
                if (deleting && !await confirmAction({
                    title: 'Delete Pricing Package?',
                    message: 'Delete this pricing package? This action cannot be undone.',
                    confirmLabel: 'Delete',
                    onConfirm: function () { return window.VTFPricingAPI.remove(id); },
                    successMessage: 'The pricing package has been deleted successfully.'
                })) return;
                status(deleting ? 'Deleting package...' : 'Saving package...');
                if (!deleting) {
                    window.VTFNotifications.setLoading(button, true);
                    if (existing) await window.VTFPricingAPI.update(id, { name: name, price: price, specs: specs });
                    else await window.VTFPricingAPI.create({ id: id, name: name, price: price, specs: specs });
                    notify('Pricing package saved successfully.', 'success');
                }
                try {
                    await reload(id);
                    status(deleting ? 'Pricing package deleted.' : 'Pricing package saved.');
                } catch (error) {
                    status('The change was saved, but the list could not be refreshed. Select Retry.');
                    notify('The change was saved, but the list could not be refreshed. Select Retry.', 'warning');
                    pendingRefresh = id;
                    form.insertAdjacentHTML('beforeend', '<button type="button" class="btn btn-outline-custom" data-pricing-retry>Retry</button>');
                }
            } catch (error) {
                console.error('[pricing] Save failed.');
                status('Unable to save pricing changes. Please try again.');
                notify('Unable to save pricing changes.', 'error');
            } finally {
                window.VTFNotifications.setLoading(button, false);
                if (pendingRefresh) {
                    form.querySelector('[data-pricing-retry]').disabled = false;
                    busy = false;
                } else lock(false);
            }
        });
        reload().catch(function (error) { console.error('[pricing] Load failed:', error.message); });
    }

    /* ---------- Homepage hero stats ---------- */
    function fillHeroStatsForm(stats) {
        [1, 2, 3, 4].forEach(function (position) {
            var item = stats.find(function (stat) { return stat.position === position; }) || {};
            var valueInput = byId('heroStat' + position + 'Value');
            var labelInput = byId('heroStat' + position + 'Label');
            if (valueInput) valueInput.value = item.value || '';
            if (labelInput) labelInput.value = item.label || '';
        });
    }

    function bindHeroStats() {
        var saveBtn = byId('saveHeroStatsBtn');
        var resetBtn = byId('resetHeroStatsBtn');
        var form = byId('heroStatsForm');
        var notice = byId('heroStatsNotice');
        if (!saveBtn || !resetBtn || !form || !notice) return;
        var busy = false;
        var loaded = false;
        function setBusy(value) {
            busy = value;
            form.querySelectorAll('input').forEach(function (field) { field.disabled = value || !loaded; });
            saveBtn.disabled = value || !loaded;
            resetBtn.disabled = value || !loaded;
        }
        async function load() {
            notice.textContent = 'Loading website statistics...';
            setBusy(true);
            try {
                var stats = await window.VTFHomepageStatsAPI.list();
                fillHeroStatsForm(stats);
                loaded = true;
                notice.textContent = stats.length ? '' : 'No statistics saved yet. Enter all four values and labels.';
            } catch (error) {
                notice.textContent = 'Unable to load statistics. ' + error.message;
                loaded = false;
                resetBtn.textContent = 'Retry Loading';
            } finally { setBusy(false); if (!loaded) resetBtn.disabled = false; }
        }
        form.addEventListener('submit', function (event) { event.preventDefault(); });
        saveBtn.addEventListener('click', async function () {
            if (busy || !loaded) return;
            var next = [0, 1, 2, 3].map(function (index) {
                var position = index + 1;
                var valueInput = byId('heroStat' + position + 'Value');
                var labelInput = byId('heroStat' + position + 'Label');
                var value = valueInput && valueInput.value.trim() ? valueInput.value.trim() : '';
                var label = labelInput && labelInput.value.trim() ? labelInput.value.trim() : '';
                return { position: position, value: value, label: label };
            });
            if (next.some(function (item) { return !item.value || !item.label || item.value.length > 120 || item.label.length > 120; })) {
                notice.textContent = 'Fill all four values and labels (maximum 120 characters each).';
                return;
            }
            setBusy(true);
            window.VTFNotifications.setLoading(saveBtn, true);
            notice.textContent = 'Saving website statistics...';
            try {
                var saved = await window.VTFHomepageStatsAPI.save(next);
                fillHeroStatsForm(saved);
                notice.textContent = 'Website statistics saved successfully.';
                notify('Website statistics saved successfully.', 'success');
                if (window.VTFAdminUI && typeof window.VTFAdminUI.logActivity === 'function') window.VTFAdminUI.logActivity('Website content updated', 'Homepage hero stats saved');
            } catch (error) {
                console.error('[statistics] Save failed.');
                notice.textContent = 'Unable to save statistics. Please try again.';
                notify('Unable to save statistics.', 'error');
            } finally {
                window.VTFNotifications.setLoading(saveBtn, false);
                setBusy(false);
            }
        });

        resetBtn.addEventListener('click', async function () {
            if (busy) return;
            if (!loaded) {
                resetBtn.textContent = 'Clear Hero Stats';
                await load();
                return;
            }
            setBusy(true);
            try {
                if (!await confirmAction({
                    title: 'Clear Hero Stats?',
                    message: 'Clear all homepage statistics for everyone?',
                    confirmLabel: 'Clear',
                    onConfirm: function () { return window.VTFHomepageStatsAPI.clear(); },
                    successMessage: 'Website statistics cleared.'
                })) return;
                notice.textContent = 'Clearing website statistics...';
                fillHeroStatsForm([]);
                notice.textContent = 'Website statistics cleared.';
            } catch (error) {
                console.error('[statistics] Could not update the form.');
                notice.textContent = 'Unable to update statistics. Please try again.';
                notify('Unable to update statistics.', 'error');
            } finally { setBusy(false); }
        });
        load();
    }

    /* ---------- Projects ---------- */
    function loadProjects() {
        setProjectsBusy(true);
        byId('projectsStatus').textContent = 'Loading projects...';
        return window.VTFProjectsAPI.adminList().then(function (snapshot) {
            projectsVersion = snapshot.version;
            projectState = snapshot.projects;
            projectsLoaded = true;
            window.VTFProjectsSnapshot = projectState.slice();
            renderProjectList();
            document.dispatchEvent(new CustomEvent('vtf-admin-data-updated'));
            byId('projectsStatus').textContent = projectState.length ? '' : 'No projects saved yet.';
        }).catch(function (error) {
            projectsLoaded = false;
            window.VTFProjectsSnapshot = null;
            document.dispatchEvent(new CustomEvent('vtf-admin-data-updated'));
            byId('projectsStatus').textContent = 'Unable to load projects. ' + error.message;
        }).finally(function () { setProjectsBusy(false); });
    }

    function setProjectsBusy(value) {
        projectsBusy = value;
        byId('admin-section-projects').querySelectorAll('input, textarea, select, button').forEach(function (el) {
            el.disabled = value || projectImageProcessing || !projectsLoaded;
        });
        var retry = byId('retryProjectsLoadBtn');
        retry.hidden = projectsLoaded;
        retry.disabled = value || projectsLoaded;
    }

    function renderProjectList() {
        var root = byId('adminProjectsRows');
        if (!root) return;
        if (!projectState.length) {
            root.innerHTML = '<tr><td colspan="6"><div class="table-empty">No projects added.</div></td></tr>';
            return;
        }
        root.innerHTML = projectState.map(function (project, index) {
            var lifecycle = String(project.lifecycleStatus || '').toLowerCase();
            var statusClass = project.status === 'ongoing' ? 'is-ongoing' : 'is-delivered';
            var statusLabel = lifecycle === 'planning' ? 'Planning' :
                (lifecycle === 'in_progress' ? 'In Progress' :
                    (lifecycle === 'on_hold' ? 'On Hold' : (lifecycle === 'completed' ? 'Completed' : (project.status === 'ongoing' ? 'In Progress' : 'Completed'))));
            var progressValue = Number(project.progressPercent || 0);
            return '' +
                '<tr>' +
                '  <td><strong>' + escapeHTML(project.name || '') + '</strong></td>' +
                '  <td>' + escapeHTML(project.location || '') + '</td>' +
                '  <td>' + escapeHTML(project.category || project.type || '') + '</td>' +
                '  <td><span class="admin-status-badge ' + statusClass + '">' + statusLabel + '</span></td>' +
                '  <td>' +
                '    <div class="admin-progress-wrap">' +
                '      <span>' + progressValue + '%</span>' +
                '      <div class="admin-progress-bar"><em style="width:' + progressValue + '%"></em></div>' +
                '    </div>' +
                '  </td>' +
                '  <td><div class="table-actions"><button type="button" class="btn-admin-action" data-project-edit="' + index + '">Edit</button><button type="button" class="btn-admin-action is-danger" data-project-delete="' + index + '">Delete</button></div></td>' +
                '</tr>';
        }).join('');
    }

    function clearProjectForm() {
        byId('projectEditIndex').value = '';
        byId('projectName').value = '';
        if (byId('projectCategory')) byId('projectCategory').value = '';
        byId('projectLocation').value = '';
        if (byId('projectLifecycleStatus')) byId('projectLifecycleStatus').value = 'planning';
        byId('projectProgressPercent').value = '100';
        byId('projectProgressLabel').value = '';
        byId('projectImage').value = '';
        refreshUploadPreview('projectImage');
        setProjectGalleryDraft([]);
        renderProjectGalleryPreview();
        if (byId('projectGalleryInput')) byId('projectGalleryInput').value = '';
        if (byId('projectBuiltUpArea')) byId('projectBuiltUpArea').value = '';
        if (byId('projectDescription')) byId('projectDescription').value = '';
        if (byId('projectFeatured')) byId('projectFeatured').checked = false;
        byId('saveProjectItemBtn').textContent = 'Add Project';
        projectFormDirty = false;
    }

    function bindProjects() {
        var form = byId('projectItemForm');
        var rows = byId('adminProjectsRows');
        var saveAllBtn = byId('saveProjectsAllBtn');
        var resetBtn = byId('resetProjectsAllBtn');
        if (!form || !rows || !saveAllBtn || !resetBtn) return;

        byId('retryProjectsLoadBtn').addEventListener('click', function () { if (!projectsBusy) loadProjects(); });
        form.addEventListener('input', function () { projectFormDirty = true; });
        form.addEventListener('change', function () { projectFormDirty = true; });

        form.addEventListener('submit', async function (event) {
            event.preventDefault();
            if (projectsBusy || projectImageProcessing || !projectsLoaded) return;
            var index = parseDraftIndex(byId('projectEditIndex').value);
            var lifecycleStatus = byId('projectLifecycleStatus') ? byId('projectLifecycleStatus').value : 'planning';
            var status = lifecycleStatus === 'completed' ? 'delivered' : 'ongoing';
            var percent = Math.max(0, Math.min(100, Number(byId('projectProgressPercent').value || 0)));
            var item = Object.assign({}, index >= 0 ? projectState[index] : {}, {
                name: byId('projectName').value.trim(),
                category: byId('projectCategory') ? byId('projectCategory').value.trim() : '',
                location: byId('projectLocation').value.trim(),
                status: status,
                lifecycleStatus: lifecycleStatus,
                progress: byId('projectProgressLabel').value.trim(),
                progressPercent: status === 'ongoing' ? percent : 100,
                image: byId('projectImage').value.trim(),
                builtUpArea: byId('projectBuiltUpArea') ? byId('projectBuiltUpArea').value.trim() : '',
                featured: byId('projectFeatured') ? Boolean(byId('projectFeatured').checked) : false,
                description: byId('projectDescription') ? byId('projectDescription').value.trim() : '',
                galleryImages: clone(projectGalleryDraft)
            });
            if (!item.name || !item.location) {
                setGlobalNotice('Please fill project name and location.', 'error');
                return;
            }
            if (index === -1) {
                item.id = null;
                item.media = [];
                projectState.push(item);
            } else {
                item.id = projectState[index].id;
                projectState[index] = item;
            }
            renderProjectList();
            clearProjectForm();
            byId('projectsStatus').textContent = 'Project updated in draft. Click Save Project Changes.';
        });

        rows.addEventListener('click', function (event) {
            if (projectsBusy || projectImageProcessing || !projectsLoaded) return;
            var editBtn = event.target.closest('[data-project-edit]');
            var deleteBtn = event.target.closest('[data-project-delete]');
            if ((editBtn || deleteBtn) && (projectFormDirty || byId('projectEditIndex').value)) {
                byId('projectsStatus').textContent = 'Add or update the project in the form before editing another project.';
                return;
            }
            if (editBtn) {
                var editIndex = Number(editBtn.getAttribute('data-project-edit'));
                var item = projectState[editIndex];
                if (!item) return;
                byId('projectEditIndex').value = String(editIndex);
                byId('projectName').value = item.name || '';
                if (byId('projectCategory')) byId('projectCategory').value = item.category || '';
                byId('projectLocation').value = item.location || '';
                if (byId('projectLifecycleStatus')) byId('projectLifecycleStatus').value = item.lifecycleStatus || (item.status === 'delivered' ? 'completed' : 'in_progress');
                byId('projectProgressPercent').value = String(item.progressPercent || 0);
                byId('projectProgressLabel').value = item.progress || '';
                byId('projectImage').value = item.image || '';
                refreshUploadPreview('projectImage');
                setProjectGalleryDraft(Array.isArray(item.galleryImages) ? item.galleryImages : []);
                renderProjectGalleryPreview();
                if (byId('projectBuiltUpArea')) byId('projectBuiltUpArea').value = item.builtUpArea || '';
                if (byId('projectDescription')) byId('projectDescription').value = item.description || '';
                if (byId('projectFeatured')) byId('projectFeatured').checked = Boolean(item.featured);
                byId('saveProjectItemBtn').textContent = 'Update Project';
                return;
            }
            if (deleteBtn) {
                var removeIndex = Number(deleteBtn.getAttribute('data-project-delete'));
                if (!Number.isNaN(removeIndex)) {
                    setProjectsBusy(true);
                    confirmAction({ title: 'Delete Project', message: 'Delete this project from draft list?' }).then(function (ok) {
                        if (!ok) return;
                        projectState.splice(removeIndex, 1);
                        renderProjectList();
                        byId('projectsStatus').textContent = 'Project removed from draft. Click Save Project Changes.';
                    }).finally(function () {
                        setProjectsBusy(false);
                    });
                }
            }
        });

        saveAllBtn.addEventListener('click', async function () {
            if (projectsBusy || projectImageProcessing || !projectsLoaded) return;
            if (projectFormDirty || byId('projectName').value.trim() || byId('projectLocation').value.trim() ||
                byId('projectEditIndex').value || byId('projectImage').value || projectGalleryDraft.length) {
                byId('projectsStatus').textContent = 'Add or update the project in the form before saving.';
                return;
            }
            if (projectState.some(function (p) {
                var media = p.media || [];
                return media.filter(function (m) { return m.media_role === 'cover'; }).length > 1 ||
                    media.some(function (m) {
                        return (m.media_role === 'cover' || m.media_role === 'gallery') && !(m.public_url || m.legacy_url);
                    });
            })) {
                byId('projectsStatus').textContent = 'Some existing project images are invalid or have multiple covers. Resolve the database records before saving.';
                return;
            }
            if (projectState.length > 100 || projectState.some(function (p) {
                return !p.name.trim() || p.name.length > 160 || !p.location.trim() || p.location.length > 200 ||
                    (p.category || '').length > 160 || (p.description || '').length > 4000 ||
                    (p.builtUpArea || '').length > 200 || (p.progress || '').length > 200 ||
                    !Number.isInteger(p.progressPercent) || p.progressPercent < 0 || p.progressPercent > 100 ||
                    (p.galleryImages || []).length > 49 ||
                    !['planning','in_progress','completed','on_hold'].includes(p.lifecycleStatus) ||
                    (p.image ? [{ url: p.image, role: 'cover' }] : [])
                        .concat((p.galleryImages || []).map(function (url) { return { url: url, role: 'gallery' }; }))
                        .some(function (img) {
                            return !/^data:image\/(jpeg|png|webp);base64,/i.test(img.url) &&
                                !(p.media || []).some(function (m) {
                                    return m.media_role === img.role && (m.public_url || m.legacy_url) === img.url;
                                });
                        });
            })) {
                byId('projectsStatus').textContent = 'Check all project entries and field limits before saving.';
                return;
            }
            setProjectsBusy(true);
            window.VTFNotifications.setLoading(saveAllBtn, true);
            byId('projectsStatus').textContent = 'Saving project changes...';
            try {
                var payload = [];
                for (var i = 0; i < projectState.length; i++) {
                    var p = projectState[i];
                    var saved = (p.media || []).slice();
                    var next = [];
                    var images = (p.image ? [{ url: p.image, role: 'cover' }] : [])
                        .concat((p.galleryImages || []).map(function (url) { return { url: url, role: 'gallery' }; }));
                    for (var j = 0; j < images.length; j++) {
                        var img = images[j];
                        var match = saved.findIndex(function (m) {
                            return m.media_role === img.role && (m.public_url || m.legacy_url || '') === img.url;
                        });
                        if (match >= 0) {
                            var existing = saved.splice(match, 1)[0];
                            next.push({ id: existing.id, media_asset_id: existing.media_asset_id, role: img.role });
                        } else {
                            if (!/^data:image\/(jpeg|png|webp);base64,/i.test(img.url)) throw new Error('Invalid image in ' + p.name + '.');
                            p.uploadedImages = p.uploadedImages || {};
                            if (!p.uploadedImages[img.url]) {
                                var blob = await (await fetch(img.url)).blob();
                                p.uploadedImages[img.url] = await window.VTFProjectsAPI.upload(blob);
                            }
                            next.push({ id: null, media_asset_id: p.uploadedImages[img.url].id, role: img.role });
                        }
                    }
                    payload.push({ id: p.id || null, name: p.name, location: p.location,
                        category: p.category || '', description: p.description || '', built_up_area: p.builtUpArea || '',
                        progress: p.progress || '', featured: Boolean(p.featured), lifecycle_status: p.lifecycleStatus,
                        progress_percent: p.progressPercent, media: next });
                }
                var snapshot = await window.VTFProjectsAPI.save(payload, projectsVersion);
                projectsVersion = snapshot.version;
                projectState = snapshot.projects.map(window.VTFProjectsAPI.normalize);
                window.VTFProjectsSnapshot = projectState.slice();
                renderProjectList();
                document.dispatchEvent(new CustomEvent('vtf-admin-data-updated'));
                byId('projectsStatus').textContent = 'Project changes saved successfully.';
                notify('Project changes saved successfully.', 'success');
            } catch (error) {
                console.error('[projects] Save failed.');
                byId('projectsStatus').textContent = 'Unable to save project changes. Please try again.';
                notify('Unable to save project changes.', 'error');
            } finally { window.VTFNotifications.setLoading(saveAllBtn, false); setProjectsBusy(false); }
        });

        resetBtn.addEventListener('click', async function () {
            if (projectsBusy || projectImageProcessing || !projectsLoaded) return;
            setProjectsBusy(true);
            try {
                var ok = await confirmAction({ title: 'Clear Project Data', message: 'Remove all projects and their updates from the draft? Save Project Changes to publish.' });
                if (!ok) return;
                projectState = [];
                renderProjectList();
                clearProjectForm();
                byId('projectsStatus').textContent = 'Project draft cleared. Save Project Changes to publish.';
            } finally { setProjectsBusy(false); }
        });
    }

    function initUnifiedAdmin() {
        if (!document.body.classList.contains('admin-page')) return;
        clearTeamForm();
        bindTeam();
        loadTeam();

        if (window.VTFAdminUI && typeof window.VTFAdminUI.attachSingleImageUpload === 'function') {
            window.VTFAdminUI.attachSingleImageUpload({
                inputId: 'teamImageInput',
                dropZoneId: 'teamImageDropZone',
                hiddenFieldId: 'teamImage',
                previewId: 'teamImagePreview',
                browseButtonId: 'teamImageBrowseBtn',
                maxMB: null,
                crossOrigin: true,
                resolveCropSource: async function (source) {
                    var index = parseDraftIndex(byId('teamEditIndex').value);
                    var member = index >= 0 ? teamState[index] : null;
                    if (member && member.mediaId && source === member.image && /^https?:\/\//i.test(source)) {
                        return URL.createObjectURL(await window.VTFTeamAPI.image(member.mediaId));
                    }
                    return source;
                },
                onProcessingChange: function (processing) {
                    teamImageProcessing = processing;
                    setTeamBusy(teamBusy);
                },
                cropAspectRatio: 1,
                cropTitle: 'Edit & Crop Team Image'
            });
            window.VTFAdminUI.attachSingleImageUpload({
                inputId: 'projectImageInput',
                dropZoneId: 'projectImageDropZone',
                hiddenFieldId: 'projectImage',
                previewId: 'projectImagePreview',
                browseButtonId: 'projectImageBrowseBtn',
                maxMB: 8,
                cropAspectRatio: 4 / 3,
                cropTitle: 'Edit & Crop Project Cover',
                resolveCropSource: async function (source) {
                    var index = parseDraftIndex(byId('projectEditIndex').value);
                    var p = index >= 0 ? projectState[index] : null;
                    var media = p && (p.media || []).find(function (m) {
                        return m.media_role === 'cover' && m.media_asset_id && m.public_url === source;
                    });
                    return media ? URL.createObjectURL(await window.VTFProjectsAPI.image(media.media_asset_id)) : source;
                },
                onProcessingChange: function (processing) {
                    projectImageProcessing = processing;
                    setProjectsBusy(projectsBusy);
                },
                onValueChange: function () { projectFormDirty = true; }
            });
        }
        refreshUploadPreview('teamImage');
        refreshUploadPreview('projectImage');

        bindPricing();

        bindHeroStats();

        loadProjects();
        renderProjectList();
        clearProjectForm();
        setProjectGalleryDraft([]);
        renderProjectGalleryPreview();
        bindProjectGalleryUpload();
        bindProjects();

        var targetSection = String(window.location.hash || '').replace('#', '').trim().toLowerCase();
        if (targetSection) {
            window.setTimeout(function () {
                var button = document.querySelector('.admin-nav-link[data-admin-section="' + targetSection + '"]');
                if (button) button.click();
            }, 0);
        }
    }

    document.addEventListener('DOMContentLoaded', initUnifiedAdmin);
})(window, document);
