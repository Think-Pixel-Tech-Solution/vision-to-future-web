(function (window, document) {
    'use strict';

    var root;
    var active = new Map();
    var currentConfirm = null;
    var queue = [];
    var titles = {
        success: 'Successfully Saved!',
        error: 'Something Went Wrong!',
        warning: 'Please Check',
        info: 'Information'
    };

    function toastRoot() {
        if (root && root.isConnected) return root;
        root = document.createElement('div');
        root.className = 'vtf-notifications';
        root.setAttribute('aria-live', 'polite');
        root.setAttribute('aria-relevant', 'additions');
        document.body.appendChild(root);
        return root;
    }

    function show(kind, title, message, options) {
        var opts = options || {};
        var key = kind + '\n' + title + '\n' + message;
        if (active.has(key)) return;
        var toast = document.createElement('div');
        toast.className = 'vtf-notification vtf-notification--' + kind;
        toast.setAttribute('role', kind === 'error' ? 'alert' : 'status');
        var icon = document.createElement('span');
        icon.className = 'vtf-notification__icon';
        icon.setAttribute('aria-hidden', 'true');
        icon.innerHTML = kind === 'success' ?
            '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7"/></svg>' :
            (kind === 'error' ? '<svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17"/></svg>' :
                '<span>' + (kind === 'warning' ? '!' : 'i') + '</span>');
        var content = document.createElement('div');
        content.className = 'vtf-notification__content';
        var heading = document.createElement('strong');
        heading.textContent = title || titles[kind];
        var description = document.createElement('p');
        description.textContent = message || '';
        content.appendChild(heading);
        content.appendChild(description);
        var close = document.createElement('button');
        close.type = 'button';
        close.className = 'vtf-notification__close';
        close.setAttribute('aria-label', 'Dismiss notification');
        close.textContent = '\u00d7';
        toast.appendChild(icon);
        toast.appendChild(content);
        toast.appendChild(close);
        var duration = opts.persistent ? 0 : (kind === 'error' ? 6000 : 3000);
        if (duration) {
            var progress = document.createElement('span');
            progress.className = 'vtf-notification__progress';
            progress.style.animationDuration = duration + 'ms';
            toast.appendChild(progress);
        }
        toastRoot().appendChild(toast);
        var timer;
        var removal;
        var closed = false;
        function dismiss() {
            if (closed) return;
            closed = true;
            window.clearTimeout(timer);
            toast.classList.add('is-leaving');
            removal = window.setTimeout(function () { toast.remove(); active.delete(key); }, 220);
        }
        close.addEventListener('click', dismiss);
        active.set(key, { dismiss: dismiss, cleanup: function () {
            window.clearTimeout(timer);
            window.clearTimeout(removal);
            toast.remove();
        } });
        if (duration) timer = window.setTimeout(dismiss, duration);
    }

    function runNextConfirm() {
        if (currentConfirm || !queue.length) return;
        var request = queue.shift();
        var opts = request.options;
        var previousFocus = document.activeElement;
        var overlay = document.createElement('div');
        overlay.className = 'vtf-confirm-overlay';
        overlay.innerHTML = '<div class="vtf-confirm" role="dialog" aria-modal="true" aria-labelledby="vtf-confirm-title" aria-describedby="vtf-confirm-description" tabindex="-1">' +
            '<div class="vtf-confirm__icon" aria-hidden="true">!</div>' +
            '<h2 id="vtf-confirm-title"></h2><p id="vtf-confirm-description"></p>' +
            '<div class="vtf-confirm__actions"><button type="button" class="vtf-confirm__cancel"></button>' +
            '<button type="button" class="vtf-confirm__ok"></button></div></div>';
        var dialog = overlay.querySelector('.vtf-confirm');
        var cancel = overlay.querySelector('.vtf-confirm__cancel');
        var ok = overlay.querySelector('.vtf-confirm__ok');
        var destructive = opts.actionType === 'destructive' || opts.destructive || /delete|remove|clear|revoke/i.test(opts.title || '');
        if (destructive) dialog.classList.add('is-destructive');
        dialog.querySelector('h2').textContent = opts.title || 'Confirm Action';
        dialog.querySelector('p').textContent = opts.description || opts.message || 'Are you sure you want to continue?';
        cancel.textContent = opts.cancelLabel || 'Cancel';
        var defaultLabel = /delete/i.test(opts.title || '') ? 'Delete' :
            (/remove/i.test(opts.title || '') ? 'Remove' : (/clear/i.test(opts.title || '') ? 'Clear' : 'Confirm'));
        ok.textContent = opts.confirmLabel || defaultLabel;
        var pending = false;
        function close(value) {
            document.removeEventListener('keydown', onKey, true);
            overlay.remove();
            currentConfirm = null;
            if (previousFocus && previousFocus.isConnected && typeof previousFocus.focus === 'function') previousFocus.focus();
            request.resolve(value);
            runNextConfirm();
        }
        function onKey(event) {
            if (event.key === 'Escape' && !pending) { event.preventDefault(); close(false); }
            if (event.key === 'Tab') {
                var buttons = [cancel, ok].filter(function (button) { return !button.disabled; });
                if (!buttons.length) { event.preventDefault(); dialog.focus(); return; }
                if (event.shiftKey && (document.activeElement === buttons[0] || !dialog.contains(document.activeElement))) {
                    event.preventDefault(); buttons[buttons.length - 1].focus();
                } else if (!event.shiftKey && (document.activeElement === buttons[buttons.length - 1] || !dialog.contains(document.activeElement))) {
                    event.preventDefault(); buttons[0].focus();
                }
            }
        }
        cancel.addEventListener('click', function () { if (!pending) close(false); });
        ok.addEventListener('click', async function () {
            if (pending) return;
            if (typeof opts.onConfirm !== 'function') { close(true); return; }
            pending = true;
            cancel.disabled = true;
            ok.disabled = true;
            dialog.setAttribute('aria-busy', 'true');
            ok.textContent = 'Please wait...';
            try {
                var result = await opts.onConfirm();
                if (result && typeof result === 'object' && result.success === false) throw new Error('Operation failed.');
                close(true);
                if (opts.successMessage) show('success', opts.successTitle || titles.success, opts.successMessage);
            } catch (error) {
                console.error('[confirmation] Operation failed.');
                show('error', opts.errorTitle || titles.error, opts.errorMessage || 'Your request could not be completed. Please try again.');
                pending = false;
                cancel.disabled = false;
                ok.disabled = false;
                dialog.removeAttribute('aria-busy');
                ok.textContent = opts.confirmLabel || defaultLabel;
                ok.focus();
            }
        });
        currentConfirm = overlay;
        document.body.appendChild(overlay);
        document.addEventListener('keydown', onKey, true);
        cancel.focus();
    }

    function confirm(options) {
        return new Promise(function (resolve) {
            queue.push({ options: options || {}, resolve: resolve });
            runNextConfirm();
        });
    }

    window.VTFNotifications = {
        showSuccess: function (title, message, options) { show('success', title, message, options); },
        showError: function (title, message, options) { show('error', title, message, options); },
        showWarning: function (title, message, options) { show('warning', title, message, options); },
        showInfo: function (title, message, options) { show('info', title, message, options); },
        showConfirm: confirm,
        setLoading: function (button, loading) {
            if (!button) return;
            button.classList.toggle('vtf-action-loading', loading);
            if (loading) button.setAttribute('aria-busy', 'true');
            else button.removeAttribute('aria-busy');
        }
    };
    window.addEventListener('pagehide', function () {
        active.forEach(function (item) { item.cleanup(); });
        active.clear();
    });
})(window, document);
