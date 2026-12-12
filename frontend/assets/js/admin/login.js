(function () {
    'use strict';
    var form = document.getElementById('adminLoginForm');
    var notice = document.getElementById('loginNotice');
    var button = document.getElementById('adminLoginButton');
    var password = document.getElementById('adminPassword');
    var showPassword = document.getElementById('showAdminPassword');
    var usernameInput = document.getElementById('adminUsername');
    var remember = document.getElementById('rememberAdminUsername');
    var buttonLabel = document.getElementById('adminLoginButtonLabel');
    var rememberKey = 'vtf_admin_remembered_username_v1';
    var busy = false;

    try {
        var savedUsername = localStorage.getItem(rememberKey);
        if (savedUsername) {
            usernameInput.value = savedUsername.slice(0, 256);
            remember.checked = true;
        }
    } catch (error) {
        notice.textContent = 'Browser storage is unavailable. You can still sign in without remembering your username.';
        remember.disabled = true;
    }

    function setBusy(value) {
        busy = value;
        button.disabled = value;
        button.classList.toggle('is-loading', value);
        buttonLabel.textContent = value ? 'Signing in...' : 'Sign In';
        form.setAttribute('aria-busy', String(value));
        usernameInput.readOnly = value;
        password.readOnly = value;
        showPassword.disabled = value;
    }

    showPassword.addEventListener('click', function () {
        var visible = password.type === 'password';
        password.type = visible ? 'text' : 'password';
        showPassword.setAttribute('aria-pressed', String(visible));
        showPassword.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
    });

    remember.addEventListener('change', function () {
        if (remember.checked) return;
        try { localStorage.removeItem(rememberKey); }
        catch (error) { notice.textContent = 'Unable to clear the remembered username. Check your browser storage settings.'; }
    });

    [usernameInput, password].forEach(function (input) {
        input.addEventListener('input', function () {
            input.removeAttribute('aria-invalid');
            notice.textContent = '';
        });
    });

    form.addEventListener('submit', async function (event) {
        event.preventDefault();
        if (busy) return;
        var username = usernameInput.value.trim();
        if (!username || !password.value) {
            notice.textContent = 'Enter your username and password.';
            usernameInput.setAttribute('aria-invalid', String(!username));
            password.setAttribute('aria-invalid', String(!password.value));
            (!username ? usernameInput : password).focus();
            return;
        }
        setBusy(true);
        notice.textContent = '';
        var signedIn = false;
        try {
            var result = await window.VTFAdminAuth.login(username, password.value);
            if (result.status === 200 && result.data.authenticated === true && result.data.success !== false && !result.data.error) {
                signedIn = true;
                try {
                    if (remember.checked) localStorage.setItem(rememberKey, username);
                    else localStorage.removeItem(rememberKey);
                } catch (error) {
                    notice.textContent = 'Signed in. Your browser could not save the username preference.';
                }
                password.value = '';
                buttonLabel.textContent = 'Opening dashboard...';
                try { sessionStorage.setItem('vtf_login_success', '1'); }
                catch (error) { window.VTFNotifications.showSuccess('Signed In!', 'You have signed in successfully.'); }
                window.location.replace('index.html');
                return;
            }
            notice.textContent = result.data.error || 'Unable to sign in. Please try again.';
            window.VTFNotifications.showError('Sign In Failed', 'Unable to sign in. Please check your details and try again.');
            if (result.status === 401) {
                usernameInput.setAttribute('aria-invalid', 'true');
                password.setAttribute('aria-invalid', 'true');
            }
        } catch (error) {
            notice.textContent = 'Unable to reach the authentication service. Please try again.';
            window.VTFNotifications.showError('Sign In Failed', 'Unable to reach the authentication service. Please try again.');
        } finally {
            password.value = '';
            password.type = 'password';
            showPassword.setAttribute('aria-pressed', 'false');
            showPassword.setAttribute('aria-label', 'Show password');
            if (!signedIn) {
                setBusy(false);
                password.focus();
            }
        }
    });

    var brand = document.querySelector('.auth-brand');
    var motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    var pointer = window.matchMedia('(hover: hover) and (pointer: fine)');
    var frame;
    brand.addEventListener('pointermove', function (event) {
        if (motion.matches || !pointer.matches || frame) return;
        frame = window.requestAnimationFrame(function () {
            var rect = brand.getBoundingClientRect();
            brand.style.setProperty('--parallax-x', ((event.clientX - rect.left) / rect.width - .5) * 12 + 'px');
            brand.style.setProperty('--parallax-y', ((event.clientY - rect.top) / rect.height - .5) * 12 + 'px');
            frame = null;
        });
    });
    function resetParallax() {
        window.cancelAnimationFrame(frame);
        frame = null;
        brand.style.removeProperty('--parallax-x');
        brand.style.removeProperty('--parallax-y');
    }
    brand.addEventListener('pointerleave', resetParallax);
    motion.addEventListener('change', resetParallax);
})();
