(function () {
    'use strict';
    var services = {
        'Planning & Design': ['2D Plan', '3D Elevation', 'Structural Drawing', 'Estimation', 'Other'],
        'Approval Works': ['Municipal Corporation Approvals', 'Town Panchayat Approvals', 'Rural Approvals', 'DTCP Layout & Plan Approvals', 'Other'],
        'Construction Works': ['Residential Building', 'Commercial Building', 'Renovation Works', 'Consulting', 'Other'],
        'Renovation Works': ['Residential Renovation', 'Commercial Renovation', 'Interior Renovation', 'Structural Renovation', 'Other'],
        Consulting: ['Construction Consultation', 'Architectural Consultation', 'Structural Consultation', 'Project Estimation', 'Other'],
        Other: ['General Requirement', 'Other']
    };
    function meaningful(value) { return (value.match(/[\p{L}\p{N}]/gu) || []).length; }
    function normalizePhone(value) {
        if (!/^\+?[\d\s()-]+$/.test(value)) return null;
        var digits = value.replace(/[\s()-]/g, '');
        if (digits.startsWith('+91')) digits = digits.slice(3);
        else if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
        return /^[6-9]\d{9}$/.test(digits) && !/^(\d)\1{9}$/.test(digits) ? '+91' + digits : null;
    }
    function errors(data) {
        var result = {};
        if (meaningful(data.name.trim()) < 2 || data.name.length > 120 || !/\p{L}/u.test(data.name) ||
            !/^[\p{L}\p{M} .'\u2019-]+$/u.test(data.name)) result.name = 'Enter your full name using at least 2 letters.';
        if (meaningful(data.city.trim()) < 2 || data.city.length > 120) result.city = 'Enter a city or project location with at least 2 meaningful characters.';
        if (data.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email.trim())) result.email = 'Enter a valid email address, such as customer@gmail.com.';
        if (!normalizePhone(data.phone.trim())) result.phone = 'Enter a valid 10-digit Indian mobile number, optionally starting with +91.';
        if (!Object.prototype.hasOwnProperty.call(services, data.mainService)) result.mainService = 'Please select a main service.';
        if (data.mainService === 'Other' && (meaningful(data.customMainService.trim()) < 3 || data.customMainService.length > 200))
            result.customMainService = 'Describe your service using at least 3 meaningful characters.';
        if (!services[data.mainService] || !services[data.mainService].includes(data.subService)) result.subService = 'Please select a specific service.';
        if (data.subService === 'Other' && (meaningful(data.customSubService.trim()) < 3 || data.customSubService.length > 200))
            result.customSubService = 'Describe your specific service using at least 3 meaningful characters.';
        if (data.message.length > 2000) result.message = 'Please keep additional details within 2,000 characters.';
        return result;
    }
    if (typeof module !== 'undefined' && module.exports) module.exports = {services: services, errors: errors, normalizePhone: normalizePhone};
    if (typeof document === 'undefined') return;
    var scriptUrl = new URL(document.currentScript.src);
    var assets = new URL('../../', scriptUrl);
    function init() {
        if (window.VTFEnquiryPopup || document.body.classList.contains('admin-page')) return;
        var stylesheet = document.createElement('link');
        stylesheet.rel = 'stylesheet';
        stylesheet.href = new URL('css/enquiry-popup.css?v=7', assets).href;
        document.head.appendChild(stylesheet);
        var dialog = document.createElement('dialog');
        dialog.id = 'vtf-project-enquiry';
        dialog.className = 'vtf-ep';
        dialog.setAttribute('aria-labelledby', 'ep-title');
        dialog.innerHTML = '<div class="ep-close-wrap"><button class="ep-close" type="button" aria-label="Close enquiry">&times;</button></div>' +
            '<div class="ep-layout"><section class="ep-panel">' +
            '<header class="ep-header"><p class="ep-eyebrow">BUILD SOMETHING EXTRAORDINARY</p><h2 id="ep-title">Start Your Project</h2>' +
            '<p>Answer a few quick questions and our team will get in touch with you.</p></header>' +
            '<div class="ep-progress"><span id="ep-step-label"></span><div role="progressbar" aria-label="Enquiry progress" aria-valuemin="1" aria-valuemax="5" aria-valuenow="1"><span></span></div></div>' +
            '<form id="ep-form" novalidate><div class="ep-question"></div><div class="ep-honey" aria-hidden="true"><label>Website<input name="website" tabindex="-1" autocomplete="off"></label></div>' +
            '<p class="ep-submit-error" role="alert"></p><footer class="ep-actions"><button class="ep-back" type="button">Back</button>' +
            '<button class="ep-next" type="submit">Next <span aria-hidden="true">&rarr;</span></button></footer></form>' +
            '<div class="ep-success" hidden><svg viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="34" pathLength="100"/>' +
            '<path d="M24 40l11 11 22-23" pathLength="100"/></svg><h3>Thank You for Contacting Us!</h3>' +
            '<p>Your project enquiry has been successfully submitted. Our team will get in touch with you shortly.</p>' +
            '<button class="ep-next ep-done" type="button">Close</button></div></section></div>';
        document.body.appendChild(dialog);
        var form = dialog.querySelector('form'), question = dialog.querySelector('.ep-question');
        var next = dialog.querySelector('.ep-next'), back = dialog.querySelector('.ep-back');
        var status = dialog.querySelector('.ep-submit-error'), progress = dialog.querySelector('.ep-progress');
        var success = dialog.querySelector('.ep-success'), step = 1, data, busy = false, closing = false;
        var source, opener, overflow, lastRequest, animationTimer, autoTimer, closeTimer, successTimer;
        var reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
        var sessionKey = 'vtf_project_enquiry_seen_v1', seen = false;
        try { seen = sessionStorage.getItem(sessionKey) === '1'; }
        catch (error) { console.warn('[enquiry-popup] Session storage is unavailable; automatic display is limited to this page.'); }
        function escape(value) {
            return String(value).replace(/[&<>"']/g, function (c) { return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; });
        }
        function blank() {
            return {name:'', city:'', email:'', phone:'', mainService:'', customMainService:'', subService:'', customSubService:'', message:''};
        }
        function field(key, label, placeholder, type, max) {
            return '<div class="ep-field"><label for="ep-' + key + '">' + label + '</label><input id="ep-' + key +
                '" name="' + key + '" type="' + (type || 'text') + '" maxlength="' + (max || 120) + '" placeholder="' + placeholder +
                '" value="' + escape(data[key]) + '" aria-describedby="ep-error-' + key + '" autocomplete="' +
                ({name:'name',email:'email',phone:'tel'}[key] || 'off') + '"' + (key === 'phone' ? ' inputmode="tel"' : '') +
                '><p id="ep-error-' + key + '" class="ep-field-error"></p></div>';
        }
        function cards(key, options) {
            var descriptions = ['Plans, elevations & estimates', 'Permissions for your project', 'Build your dream property', 'Refresh and transform spaces', 'Expert guidance & advice', 'Tell us your requirement'];
            var icons = ['pencil-square-o','check-square-o','building-o','wrench','comments-o','ellipsis-h'];
            return '<fieldset class="ep-choices"><legend class="ep-sr">' + (key === 'mainService' ? 'Main service' : 'Specific service') + '</legend>' +
                options.map(function (option, index) {
                    return '<label class="ep-choice"><input type="radio" name="' + key + '" value="' + escape(option) + '"' +
                        (data[key] === option ? ' checked' : '') + ' aria-describedby="ep-error-' + key + '">' +
                        '<span>' + (key === 'mainService' ? '<i class="fa fa-' + icons[index] + '" aria-hidden="true"></i>' : '') +
                        '<strong>' + escape(option) + '</strong>' +
                        (key === 'mainService' ? '<small>' + descriptions[index] + '</small>' : '') + '</span></label>';
                }).join('') + '</fieldset><p id="ep-error-' + key + '" class="ep-field-error"></p>';
        }
        function render(direction) {
            window.clearTimeout(animationTimer);
            var headings = ["First, what's your name?", 'Where is your project located?', 'How can we reach you?', 'Which service are you looking for?', 'Which specific service do you need?'];
            var subtitles = ["Let's get to know you.", 'Tell us where you are planning your project.', 'Provide your contact details so our team can connect with you.', 'Select the main service you need.', 'Choose the service that best matches your requirements.'];
            var content = '<h3 tabindex="-1">' + headings[step-1] + '</h3><p class="ep-subtitle">' + subtitles[step-1] + '</p>';
            if (step === 1) content += field('name','Full Name','Enter your full name');
            if (step === 2) content += field('city','Project Location','Enter your city, area or project location');
            if (step === 3) content += field('email','Email Address','customer@gmail.com','email',254) + field('phone','Mobile Number','9876543210','tel',24);
            if (step === 4) content += cards('mainService',Object.keys(services)) + '<div class="ep-custom"' + (data.mainService !== 'Other' ? ' hidden' : '') + '>' +
                field('customMainService','What service do you need?','Enter your required service...','text',200) + '</div>';
            if (step === 5) content += cards('subService',services[data.mainService]) + '<div class="ep-custom"' + (data.subService !== 'Other' ? ' hidden' : '') + '>' +
                field('customSubService','Please specify your required service.','Enter your specific service requirement...','text',200) + '</div>' +
                '<div class="ep-field"><label for="ep-message">Additional Project Details (Optional)</label><textarea id="ep-message" name="message" maxlength="2000" rows="3" ' +
                'aria-describedby="ep-error-message" placeholder="Tell us more about your project, requirements or expectations...">' + escape(data.message) +
                '</textarea><p id="ep-error-message" class="ep-field-error"></p></div>';
            question.innerHTML = content;
            question.classList.remove('ep-forward','ep-reverse');
            question.classList.toggle('ep-animation-alt');
            question.classList.add(direction === 'back' ? 'ep-reverse' : 'ep-forward');
            dialog.querySelector('#ep-step-label').textContent = 'Step ' + step + ' of 5 \u00b7 ' + ['Personal Details','Project Location','Contact Details','Main Service','Sub-Service'][step-1];
            var bar = progress.querySelector('[role=progressbar]');
            bar.setAttribute('aria-valuenow',String(step));
            bar.firstElementChild.style.width = (step/5*100) + '%';
            back.hidden = step === 1;
            next.textContent = step === 5 ? 'Submit Enquiry' : 'Next \u2192';
            status.textContent = '';
            if (dialog.open) animationTimer = window.setTimeout(function () { question.querySelector('h3').focus({preventScroll:true}); }, reduced.matches ? 0 : 180);
        }
        function open(trigger, element) {
            if (closing) return;
            window.clearTimeout(autoTimer);
            window.clearTimeout(successTimer);
            opener = element || document.activeElement;
            if (!busy) {
                data = blank(); step = 1; source = trigger === 'quote' ? 'Get Quote Button' : 'Website Enquiry Popup';
                lastRequest = null; form.reset(); form.hidden = false; progress.hidden = false; success.hidden = true; render();
            }
            if (!dialog.open) {
                overflow = document.body.style.overflow;
                document.body.style.overflow = 'hidden';
                dialog.showModal();
                question.querySelector('h3').focus({preventScroll:true});
            }
            seen = true;
            try { sessionStorage.setItem(sessionKey,'1'); }
            catch (error) { console.warn('[enquiry-popup] Could not persist the session display state.'); }
        }
        function close() {
            if (!dialog.open || closing) return;
            window.clearTimeout(successTimer);
            closing = true;
            window.clearTimeout(animationTimer);
            dialog.classList.add('ep-closing');
            closeTimer = window.setTimeout(function () {
                dialog.close(); dialog.classList.remove('ep-closing'); closing = false;
                document.body.style.overflow = overflow;
                if (opener && opener.isConnected) opener.focus({preventScroll:true});
            }, reduced.matches ? 0 : 180);
        }
        dialog.querySelector('.ep-close').addEventListener('click',close);
        dialog.querySelector('.ep-done').addEventListener('click',close);
        dialog.addEventListener('keydown',function (event) {
            if (event.key === 'Escape') {event.preventDefault();close();}
        });
        dialog.addEventListener('cancel',function (event) {
            if (event.cancelable) {event.preventDefault();close();}
        });
        dialog.addEventListener('close',function () {
            if (dialog.open) return;
            window.clearTimeout(successTimer);
            window.clearTimeout(closeTimer);
            window.clearTimeout(animationTimer);
            dialog.classList.remove('ep-closing');closing = false;
            document.body.style.overflow = overflow;
            if (opener && opener.isConnected) opener.focus({preventScroll:true});
        });
        dialog.addEventListener('click',function (event) {
            var box = dialog.getBoundingClientRect();
            if (event.target === dialog && (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom)) close();
        });
        form.addEventListener('input',function (event) {
            if (Object.prototype.hasOwnProperty.call(data,event.target.name) && event.target.type !== 'radio') {
                data[event.target.name] = event.target.value;
                event.target.removeAttribute('aria-invalid');
                var error = dialog.querySelector('#ep-error-' + event.target.name);
                if (error) error.textContent = '';
            }
        });
        form.addEventListener('change',function (event) {
            var key = event.target.name;
            if (key !== 'mainService' && key !== 'subService') return;
            if (key === 'mainService' && data[key] !== event.target.value) {data.subService = '';data.customSubService = '';}
            data[key] = event.target.value;
            question.querySelector('.ep-custom').hidden = data[key] !== 'Other';
            if (data[key] !== 'Other') data[key === 'mainService' ? 'customMainService' : 'customSubService'] = '';
            var customInput = question.querySelector('.ep-custom input');
            customInput.value = data[key === 'mainService' ? 'customMainService' : 'customSubService'];
            customInput.removeAttribute('aria-invalid');
            question.querySelector('.ep-custom .ep-field-error').textContent = '';
            dialog.querySelector('#ep-error-' + key).textContent = '';
        });
        back.addEventListener('click',function () {if (!busy && step > 1) {step--;render('back');}});
        function validate(all) {
            var invalid = errors(data), keys = [
                ['name'],['city'],['email','phone'],['mainService','customMainService'],['subService','customSubService','message']
            ];
            var first = all ? Object.keys(invalid)[0] : keys[step-1].find(function (key) {return invalid[key];});
            if (!first) return true;
            if (all) {step = keys.findIndex(function (list) {return list.includes(first);})+1;render();}
            keys[step-1].forEach(function (key) {
                var label = dialog.querySelector('#ep-error-' + key);
                if (label) label.textContent = invalid[key] || '';
                var input = form.querySelector('[name="' + key + '"]');
                if (input && invalid[key]) input.setAttribute('aria-invalid','true');
            });
            var focus = form.querySelector('[name="' + first + '"]');
            window.clearTimeout(animationTimer);
            if (focus) focus.focus();
            return false;
        }
        form.addEventListener('submit',async function (event) {
            event.preventDefault();
            if (busy || !validate(false)) return;
            if (step < 5) {step++;render();return;}
            if (!validate(true)) return;
            busy = true;
            form.querySelectorAll('input,textarea,button').forEach(function (input) {input.disabled = true;});
            next.textContent = 'Sending enquiry...';next.classList.add('ep-sending');
            status.textContent = '';
            var controller = new AbortController(), timeout = window.setTimeout(function () {controller.abort();},25000);
            try {
                var payload = Object.assign({kind:'project-popup', source:source, website:form.elements.website.value},data);
                Object.keys(data).forEach(function (key) {payload[key] = data[key].trim();});
                payload.phone = normalizePhone(payload.phone);
                if (payload.mainService !== 'Other') payload.customMainService = '';
                if (payload.subService !== 'Other') payload.customSubService = '';
                var fingerprint = JSON.stringify(payload);
                if (!lastRequest || lastRequest.fingerprint !== fingerprint) {
                    lastRequest = {fingerprint:fingerprint,submissionId:crypto.randomUUID(),submittedAt:new Date().toISOString()};
                }
                payload.submissionId = lastRequest.submissionId;payload.submittedAt = lastRequest.submittedAt;
                var base = window.VTF_API_BASE_URL || (['localhost','127.0.0.1'].includes(location.hostname) ? location.protocol+'//'+location.hostname+':3000' : location.origin);
                var response = await fetch(base.replace(/\/$/,'')+'/api/enquiries',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:controller.signal});
                var result = await response.json();
                if (!response.ok || !result || result.message !== 'Your enquiry was sent successfully.')
                    throw new Error(result && result.error || 'Your enquiry could not be submitted. Please try again.');
                form.hidden = true;progress.hidden = true;success.hidden = false;
                if (dialog.open) {
                    dialog.querySelector('.ep-done').focus();
                    successTimer = window.setTimeout(close,2000);
                }
            } catch (error) {
                console.error('[enquiry-popup] Submission failed:',error);
                status.textContent = error.name === 'AbortError' ? 'The request timed out. Please retry; your details are preserved.' :
                    error instanceof TypeError ? 'Unable to connect. Check your connection and retry; your details are preserved.' : error.message;
                next.textContent = 'Retry Enquiry';
            } finally {
                window.clearTimeout(timeout);busy = false;next.classList.remove('ep-sending');
                form.querySelectorAll('input,textarea,button').forEach(function (input) {input.disabled = false;});
            }
        });
        window.VTFEnquiryPopup = {open:function () {open('quote');}, close:close};
        document.addEventListener('click',function (event) {
            var button = event.target.closest('a,button');
            if (!button || !/\bget\s+(?:(?:a|free)\s+)*(?:quote)\b/i.test(button.textContent)) return;
            event.preventDefault();open('quote',button);
        });
        function auto() {
            if (seen) return;
            var loader = document.getElementById('logoLoader') || document.getElementById('aboutLoader');
            if (loader && !loader.hidden && getComputedStyle(loader).visibility !== 'hidden' && !loader.classList.contains('is-hidden')) {
                autoTimer = window.setTimeout(auto,250);return;
            }
            if (document.visibilityState === 'hidden' || document.querySelector('dialog[open],#projectDetailsOverlay.is-open')) {
                autoTimer = window.setTimeout(auto,1000);return;
            }
            open('automatic');
        }
        function schedule() {autoTimer = window.setTimeout(auto,1200);}
        if (document.readyState === 'complete') schedule();
        else window.addEventListener('load',schedule,{once:true});
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',init,{once:true});
    else init();
})();
