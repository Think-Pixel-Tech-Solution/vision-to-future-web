(function (window, document) {
    'use strict';

    var WHATSAPP_URL = 'https://wa.me/919688171916';
    var INSTAGRAM_URL = 'https://www.instagram.com/vision_to_future_official?bqrl=MTIxdGpyY3FrZG1wYg==';
    var FACEBOOK_URL = 'https://www.facebook.com/share/1BBiVETyfU/?mibextid=wwXIfr';
    var THINKPIXEL_TRACKING_URL = 'https://think-pixel-tech-solution.vercel.app/?utm_source=vision_to_future&utm_medium=website&utm_campaign=client_referral';

    function shouldRender() {
        var path = String(window.location.pathname || '').toLowerCase();
        if (path === '/admin' || path.indexOf('/admin') === 0) return false;
        if (path.indexOf('/admin/') !== -1) return false;
        if (document.body && document.body.classList.contains('admin-page')) return false;
        return true;
    }

    function createLink(href, className, iconClass, label) {
        var anchor = document.createElement('a');
        anchor.className = 'vtf-floating-social__link ' + className;
        anchor.href = href;
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
        anchor.setAttribute('aria-label', label);

        var icon = document.createElement('i');
        icon.className = iconClass;
        icon.setAttribute('aria-hidden', 'true');
        anchor.appendChild(icon);
        return anchor;
    }

    function renderFloatingSocial() {
        if (document.getElementById('vtfFloatingSocial')) return;
        var wrap = document.createElement('div');
        wrap.id = 'vtfFloatingSocial';
        wrap.className = 'vtf-floating-social';
        wrap.setAttribute('aria-label', 'Quick social links');

        wrap.appendChild(createLink(
            WHATSAPP_URL,
            'vtf-floating-social__link--whatsapp',
            'fa fa-whatsapp',
            'Open WhatsApp chat'
        ));

        wrap.appendChild(createLink(
            INSTAGRAM_URL,
            'vtf-floating-social__link--instagram',
            'fa fa-instagram',
            'Open Instagram profile'
        ));

        document.body.appendChild(wrap);
    }

    function renderThinkPixelFloating() {
        if (document.getElementById('vtfThinkPixelFloating')) return;

        var link = document.createElement('a');
        link.id = 'vtfThinkPixelFloating';
        link.className = 'vtf-floating-thinkpixel';
        link.href = THINKPIXEL_TRACKING_URL;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.setAttribute('aria-label', 'Visit ThinkPixel Tech Solution website');
        link.innerHTML = '<i class="fa fa-code" aria-hidden="true"></i><span>Website by ThinkPixel</span>';

        document.body.appendChild(link);
    }

    function renderFooterSocial() {
        var footerAbout = document.querySelector('.site-footer .footer-about');
        if (!footerAbout) return;
        if (footerAbout.parentNode && footerAbout.parentNode.querySelector('.footer-social')) return;

        var wrap = document.createElement('div');
        wrap.className = 'footer-social';
        wrap.setAttribute('aria-label', 'Social links');

        wrap.appendChild(createLink(
            FACEBOOK_URL,
            'footer-social-link footer-social-link--facebook',
            'fa fa-facebook',
            'Open Facebook page'
        ));
        wrap.appendChild(createLink(
            INSTAGRAM_URL,
            'footer-social-link footer-social-link--instagram',
            'fa fa-instagram',
            'Open Instagram profile'
        ));
        wrap.appendChild(createLink(
            WHATSAPP_URL,
            'footer-social-link footer-social-link--whatsapp',
            'fa fa-whatsapp',
            'Open WhatsApp chat'
        ));

        footerAbout.insertAdjacentElement('afterend', wrap);
    }

    function renderFooterCredit() {
        var footerBottom = document.querySelector('.site-footer .footer-bottom .d-flex');
        var fallbackContainer = null;
        if (!footerBottom) {
            fallbackContainer = document.querySelector('.site-footer .footer-bottom .container');
            footerBottom = fallbackContainer;
        }
        if (!footerBottom || footerBottom.querySelector('.footer-dev-credit')) return;

        var credit = document.createElement('p');
        credit.className = 'mb-0 footer-dev-credit';
        credit.innerHTML = 'Designed &amp; Developed by <a href="' + THINKPIXEL_TRACKING_URL + '" target="_blank" rel="noopener noreferrer">ThinkPixel Tech Solution</a>';
        if (fallbackContainer) credit.className += ' footer-dev-credit--stacked';
        footerBottom.appendChild(credit);
    }

    function renderHiddenFooterAdminAccess() {
        var headerAdminAccess = document.querySelector('.header-admin-access');
        var footerMainContainer = document.querySelector('.site-footer .footer-main');
        if (!headerAdminAccess || !footerMainContainer) return;

        headerAdminAccess.style.display = 'none';
        if (footerMainContainer.querySelector('.footer-admin-access')) return;

        var footerAdminAccess = document.createElement('a');
        var adminLabel = headerAdminAccess.getAttribute('aria-label') || 'Admin Dashboard';
        footerAdminAccess.className = 'footer-admin-access';
        footerAdminAccess.href = headerAdminAccess.getAttribute('href') || 'admin/login.html';
        footerAdminAccess.target = headerAdminAccess.getAttribute('target') || '_blank';
        footerAdminAccess.rel = headerAdminAccess.getAttribute('rel') || 'noopener noreferrer';
        footerAdminAccess.title = adminLabel;
        footerAdminAccess.setAttribute('aria-label', adminLabel);

        var icon = document.createElement('i');
        icon.className = 'fa fa-user-secret';
        icon.setAttribute('aria-hidden', 'true');
        footerAdminAccess.appendChild(icon);

        var hiddenText = document.createElement('span');
        hiddenText.className = 'visually-hidden';
        hiddenText.textContent = adminLabel;
        footerAdminAccess.appendChild(hiddenText);

        footerMainContainer.appendChild(footerAdminAccess);
    }

    function promoteThinkPixelOnEntry() {
        var floating = document.getElementById('vtfThinkPixelFloating');
        var credit = document.querySelector('.footer-dev-credit');
        if (floating) floating.classList.add('is-entry-promo');
        if (credit) credit.classList.add('is-entry-promo');

        window.setTimeout(function () {
            if (floating) floating.classList.remove('is-entry-promo');
            if (credit) credit.classList.remove('is-entry-promo');
        }, 7000);
    }

    function render() {
        if (!shouldRender()) return;
        renderFloatingSocial();
        renderThinkPixelFloating();
        renderFooterSocial();
        renderFooterCredit();
        renderHiddenFooterAdminAccess();
        promoteThinkPixelOnEntry();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', render);
    } else {
        render();
    }
})(window, document);
