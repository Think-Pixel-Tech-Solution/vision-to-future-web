/* =========================================================
   Vision To Future — Theme JavaScript
   ========================================================= */
(function () {
    'use strict';

    document.addEventListener('DOMContentLoaded', function () {
        /* ---------- Initial preloader ---------- */
        var preloader = document.getElementById('sitePreloader');
        if (preloader) {
            var shouldShowIntro = document.documentElement.classList.contains('intro-armed');
            if (!shouldShowIntro) {
                if (preloader.parentNode) preloader.parentNode.removeChild(preloader);
            } else {
                var preloaderCompany = preloader.querySelector('.preloader-company');
                var preloaderTagline = preloader.querySelector('.preloader-tagline');
                var preloaderProgressFill = document.getElementById('preloaderProgressFill');
                var preloaderLoadingText = document.getElementById('preloaderLoadingText');
                var preloaderReduceMotion = window.matchMedia &&
                    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                var introStart = Date.now();
                var introMinDuration = preloaderReduceMotion ? 400 : 3000;
                var introProgress = preloaderReduceMotion ? 100 : 0;
                var introFinished = preloaderReduceMotion;
                var introAnimationFrame;

                document.body.classList.add('intro-active');

                if (preloaderCompany && !preloaderReduceMotion) {
                    var companyText = preloaderCompany.textContent || '';
                    preloaderCompany.innerHTML = '';
                    Array.prototype.forEach.call(companyText.split(''), function (letter, index) {
                        var span = document.createElement('span');
                        span.className = 'preloader-letter';
                        span.textContent = letter === ' ' ? '\u00A0' : letter;
                        span.style.animationDelay = (index * 0.045) + 's';
                        preloaderCompany.appendChild(span);
                    });
                    if (preloaderTagline) preloaderTagline.style.animationDelay = '0.55s';
                }

                var setIntroLoadingText = function (value) {
                    if (preloaderLoadingText) preloaderLoadingText.textContent = value;
                };
                var renderIntroProgress = function () {
                    if (preloaderProgressFill) preloaderProgressFill.style.width = introProgress + '%';
                    setIntroLoadingText('Loading Experience...');
                };
                renderIntroProgress();

                var markIntroReady = function () {
                    introFinished = true;
                };

                var preloaderHidden = false;
                var hidePreloader = function () {
                    if (preloaderHidden) return;
                    preloaderHidden = true;
                    preloader.classList.add('is-hidden');
                    document.body.classList.remove('intro-active');
                    document.body.classList.add('intro-fade-in');
                    document.documentElement.classList.remove('intro-armed');
                    try {
                        sessionStorage.setItem('vtf_intro_seen_v1', '1');
                    } catch (error) {
                        // Ignore storage limitations.
                    }
                    window.setTimeout(function () {
                        if (preloader && preloader.parentNode) preloader.parentNode.removeChild(preloader);
                        document.body.classList.remove('intro-fade-in');
                    }, 700);
                    if (introAnimationFrame) window.cancelAnimationFrame(introAnimationFrame);
                };

                var tickIntroProgress = function () {
                    var elapsed = Date.now() - introStart;
                    var computed = Math.min(100, (elapsed / introMinDuration) * 100);
                    if (!introFinished) computed = Math.min(computed, 95);
                    introProgress = computed;
                    renderIntroProgress();

                    if (introFinished && elapsed >= introMinDuration) {
                        introProgress = 100;
                        renderIntroProgress();
                        hidePreloader();
                        return;
                    }
                    introAnimationFrame = window.requestAnimationFrame(tickIntroProgress);
                };

                window.addEventListener('load', markIntroReady, { once: true });
                if (document.readyState === 'complete') markIntroReady();
                window.setTimeout(markIntroReady, 10000);
                introAnimationFrame = window.requestAnimationFrame(tickIntroProgress);
            }
        }

        /* ---------- Hero image and headline slideshow ---------- */
        var hero = document.querySelector('.hero');
        var heroCopy = document.getElementById('heroCopy');
        var heroEyebrow = document.getElementById('heroEyebrow');
        var heroTitleFirst = document.getElementById('heroTitleFirst');
        var heroTitleSecond = document.getElementById('heroTitleSecond');
        var heroDescription = document.getElementById('heroDescription');
        var heroBackgrounds = Array.prototype.slice.call(document.querySelectorAll('.hero-bg'));
        var heroDots = Array.prototype.slice.call(document.querySelectorAll('[data-hero-slide]'));
        var heroSlideCurrent = document.getElementById('heroSlideCurrent');
        var heroIndex = 0;
        var heroTimer;
        var reduceHeroMotion = window.matchMedia &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        var hasCountedHeroStats = false;
        var heroStatsAnimationVersion = 0;
        var heroSlides = [
            {
                eyebrow: 'VISION TO FUTURE · PLANNERS & DEVELOPERS · SINCE 2016',
                first: 'The Address To Your',
                second: 'new Life Style.',
                description: 'From concept to completion, we deliver construction and interior design with quality, precision and care.'
            },
            {
                eyebrow: 'PLAN · DESIGN · BUILD',
                first: 'The Address To Your',
                second: 'new Life Style.',
                description: 'Thoughtful planning, expert craftsmanship and dependable project delivery make your ideas lasting realities.'
            }
        ];

        function applyHeroStats(stats) {
            var statItems = Array.prototype.slice.call(document.querySelectorAll('.hero-stats .stat-item'));
            heroStatsAnimationVersion += 1;
            statItems.forEach(function (item, index) {
                var source = stats.find(function (stat) { return stat.position === index + 1; }) || {};
                var numberEl = item.querySelector('.stat-num');
                var labelEl = item.querySelector('.stat-label');
                if (numberEl) {
                    numberEl.textContent = source.value || '--';
                    numberEl.setAttribute('data-target-value', source.value || '--');
                }
                if (labelEl) labelEl.textContent = source.label || 'Set in Admin';
            });
        }

        function applyAboutExperience(stats) {
            var badge = document.getElementById('aboutExperienceBadge');
            var valueEl = document.getElementById('aboutExperienceValue');
            var description = document.getElementById('aboutExperienceDescription');
            var yearsEl = document.getElementById('aboutExperienceYears');
            if (!badge || !valueEl || !description || !yearsEl) return;
            var first = stats.find(function (stat) { return stat.position === 1; });
            var value = first && first.value ? String(first.value).trim() : '';
            valueEl.textContent = value;
            yearsEl.textContent = value;
            badge.hidden = !value;
            description.hidden = !value;
        }

        function parseCounterParts(value) {
            var raw = String(value || '').trim();
            if (!raw) return null;
            var match = raw.match(/-?\d+(?:[.,]\d+)?/);
            if (!match || typeof match.index !== 'number') return null;
            var matched = String(match[0]).replace(/,/g, '');
            var number = Number(matched);
            if (!isFinite(number)) return null;
            var decimalMatch = matched.match(/\.(\d+)$/);
            return {
                prefix: raw.slice(0, match.index),
                suffix: raw.slice(match.index + match[0].length),
                value: number,
                decimals: decimalMatch ? decimalMatch[1].length : 0
            };
        }

        function animateHeroCounter(el, targetText, delay) {
            var parts = parseCounterParts(targetText);
            var version = heroStatsAnimationVersion;
            if (!parts) {
                el.textContent = targetText;
                return;
            }
            var duration = reduceHeroMotion ? 320 : 900;
            window.setTimeout(function () {
                var startTime;
                function step(timestamp) {
                    if (version !== heroStatsAnimationVersion) return;
                    if (!startTime) startTime = timestamp;
                    var progress = Math.min((timestamp - startTime) / duration, 1);
                    var eased = 1 - Math.pow(1 - progress, 3);
                    var current = parts.value * eased;
                    var numericText = parts.decimals > 0
                        ? current.toFixed(parts.decimals)
                        : String(Math.round(current));
                    el.textContent = parts.prefix + numericText + parts.suffix;
                    if (progress < 1) window.requestAnimationFrame(step);
                }
                window.requestAnimationFrame(step);
            }, delay);
        }

        function startHeroStatsCountAnimation() {
            if (hasCountedHeroStats) return;
            var numberEls = Array.prototype.slice.call(document.querySelectorAll('.hero-stats .stat-num'));
            if (!numberEls.length) return;
            numberEls.forEach(function (el, index) {
                var target = el.getAttribute('data-target-value') || String(el.textContent || '').trim();
                animateHeroCounter(el, target, index * 120);
            });
            hasCountedHeroStats = true;
        }

        function initHeroStatsCountAnimation() {
            var statsWrap = document.querySelector('.hero-stats');
            if (!statsWrap) return;
            if ('IntersectionObserver' in window) {
                var observer = new IntersectionObserver(function (entries) {
                    entries.forEach(function (entry) {
                        if (!entry.isIntersecting) return;
                        startHeroStatsCountAnimation();
                        observer.disconnect();
                    });
                }, { threshold: 0.2 });
                observer.observe(statsWrap);
            }
            window.setTimeout(startHeroStatsCountAnimation, 260);
        }
        if (document.querySelector('.hero-stats') || document.getElementById('aboutExperienceBadge')) {
            var heroStatsRequestId = 0;
            var heroStatsInitialized = false;
            function loadPublicHeroStats() {
                var requestId = ++heroStatsRequestId;
                window.VTFHomepageStatsAPI.list(true).then(function (stats) {
                    if (requestId !== heroStatsRequestId) return;
                    var message = document.getElementById('heroStatsPublicNotice');
                    if (message) {
                        message.textContent = '';
                        message.hidden = true;
                    }
                    applyHeroStats(stats);
                    applyAboutExperience(stats);
                    if (!heroStatsInitialized) {
                        heroStatsInitialized = true;
                        initHeroStatsCountAnimation();
                    }
                }).catch(function (error) {
                    if (requestId !== heroStatsRequestId) return;
                    console.error('[homepage-stats] Unable to load statistics:', error.message);
                    var message = document.getElementById('heroStatsPublicNotice');
                    if (message) {
                        message.textContent = 'Website statistics are temporarily unavailable.';
                        message.hidden = false;
                    }
                });
            }
            loadPublicHeroStats();
            document.addEventListener('visibilitychange', function () {
                if (!document.hidden) loadPublicHeroStats();
            });
        }

        function showHeroSlide(index, animate) {
            if (!heroSlides.length || !heroCopy) return;

            heroIndex = (index + heroSlides.length) % heroSlides.length;
            var slide = heroSlides[heroIndex];

            if (animate) {
                heroCopy.classList.remove('is-transitioning');
                void heroCopy.offsetWidth;
            }

            heroEyebrow.textContent = slide.eyebrow;
            heroTitleFirst.textContent = slide.first;
            heroTitleSecond.textContent = slide.second;
            heroDescription.textContent = slide.description;

            heroBackgrounds.forEach(function (background, backgroundIndex) {
                background.classList.toggle('is-active', backgroundIndex === heroIndex);
            });
            heroDots.forEach(function (dot, dotIndex) {
                var active = dotIndex === heroIndex;
                dot.classList.toggle('is-active', active);
                if (active) {
                    dot.setAttribute('aria-current', 'true');
                } else {
                    dot.removeAttribute('aria-current');
                }
            });
            if (heroSlideCurrent) {
                heroSlideCurrent.textContent = String(heroIndex + 1).padStart(2, '0');
            }
            if (animate) heroCopy.classList.add('is-transitioning');
        }

        function stopHeroTimer() {
            window.clearInterval(heroTimer);
        }

        function startHeroTimer() {
            stopHeroTimer();
            if (!reduceHeroMotion) {
                heroTimer = window.setInterval(function () {
                    showHeroSlide(heroIndex + 1, true);
                }, 6500);
            }
        }

        if (hero && heroSlides.length) {
            showHeroSlide(0, false);
            startHeroTimer();

            hero.addEventListener('mouseenter', stopHeroTimer);
            hero.addEventListener('mouseleave', startHeroTimer);
            hero.addEventListener('focusin', stopHeroTimer);
            hero.addEventListener('focusout', function (event) {
                if (!hero.contains(event.relatedTarget)) startHeroTimer();
            });
            document.addEventListener('visibilitychange', function () {
                if (document.hidden) stopHeroTimer();
                else startHeroTimer();
            });
        }

        var header = document.getElementById('site-header');
        var backToTop = document.getElementById('backToTop');
        var yearEl = document.getElementById('year');

        /* ---------- Sticky header shadow ---------- */
        function onScroll() {
            var y = window.pageYOffset || document.documentElement.scrollTop;

            if (header) {
                header.classList.toggle('sticky', y > 40);
            }
            if (backToTop) {
                backToTop.classList.toggle('show', y > 400);
            }
        }

        window.addEventListener('scroll', onScroll, { passive: true });
        onScroll();

        /* ---------- Service page transitions and section reveals ---------- */
        var isServicePage = document.body.classList.contains('service-page');

        function updateActiveService() {
            var currentPath = window.location.pathname;
            document.querySelectorAll('.services-submenu a').forEach(function (link) {
                var target = new URL(link.href, window.location.href);
                var current = isServicePage && target.pathname === currentPath &&
                    (window.location.hash ? target.hash === window.location.hash : !target.hash);
                if (current) link.setAttribute('aria-current', 'page');
                else link.removeAttribute('aria-current');
            });
            document.querySelectorAll('.services-category').forEach(function (category) {
                var matches = Array.prototype.some.call(category.querySelectorAll('a'), function (link) {
                    return isServicePage && new URL(link.href, window.location.href).pathname === currentPath;
                });
                category.querySelector('.services-category-toggle').classList.toggle('is-current', matches);
            });
        }

        updateActiveService();
        window.addEventListener('hashchange', updateActiveService);

        var menu = document.getElementById('mainMenu');
        var servicesMenu = document.querySelector('.services-menu');
        if (servicesMenu) {
            var servicesToggle = servicesMenu.querySelector('.services-toggle');
            var servicesDropdown = servicesMenu.querySelector('.services-dropdown');
            var categories = Array.prototype.slice.call(servicesMenu.querySelectorAll('.services-category'));
            var hoverMenu = window.matchMedia('(min-width: 992px) and (hover: hover)');
            var closeServicesTimer;

            function clearServicesCloseTimer() {
                if (!closeServicesTimer) return;
                window.clearTimeout(closeServicesTimer);
                closeServicesTimer = null;
            }

            function getPreferredCategory() {
                for (var i = 0; i < categories.length; i += 1) {
                    if (categories[i].querySelector('.services-category-toggle').classList.contains('is-current')) return categories[i];
                }
                return categories[0] || null;
            }

            function openCategory(category) {
                categories.forEach(function (item) {
                    var expanded = item === category;
                    var toggle = item.querySelector('.services-category-toggle');
                    toggle.setAttribute('aria-expanded', String(expanded));
                    toggle.classList.toggle('is-active', expanded);
                    item.querySelector('.services-submenu').hidden = !expanded;
                });
            }

            function setServicesOpen(open) {
                clearServicesCloseTimer();
                servicesToggle.setAttribute('aria-expanded', String(open));
                servicesDropdown.hidden = !open;
                if (menu) menu.classList.toggle('services-expanded', open);
                if (open) openCategory(getPreferredCategory());
                else openCategory(null);
            }

            function queueServicesClose() {
                clearServicesCloseTimer();
                closeServicesTimer = window.setTimeout(function () {
                    setServicesOpen(false);
                }, 140);
            }

            servicesToggle.addEventListener('click', function () {
                setServicesOpen(servicesDropdown.hidden);
            });
            servicesMenu.addEventListener('mouseenter', function () {
                if (hoverMenu.matches) {
                    clearServicesCloseTimer();
                    setServicesOpen(true);
                }
            });
            servicesMenu.addEventListener('mouseleave', function () {
                if (hoverMenu.matches) queueServicesClose();
            });
            servicesMenu.addEventListener('focusout', function (event) {
                if (!servicesMenu.contains(event.relatedTarget) && (!hoverMenu.matches || !servicesMenu.matches(':hover'))) setServicesOpen(false);
            });
            servicesDropdown.addEventListener('mouseenter', clearServicesCloseTimer);
            servicesDropdown.addEventListener('click', function (event) {
                if (event.target.closest('a')) setServicesOpen(false);
            });
            categories.forEach(function (category) {
                var button = category.querySelector('.services-category-toggle');
                category.addEventListener('mouseenter', function () {
                    if (hoverMenu.matches) openCategory(category);
                });
                button.addEventListener('click', function () {
                    if (hoverMenu.matches) openCategory(category);
                    else openCategory(button.getAttribute('aria-expanded') === 'true' ? null : category);
                });
            });
            document.addEventListener('click', function (event) {
                if (!servicesMenu.contains(event.target)) setServicesOpen(false);
            });
            servicesMenu.addEventListener('keydown', function (event) {
                if (event.key === 'Escape' && !servicesDropdown.hidden) {
                    setServicesOpen(false);
                    servicesToggle.focus();
                    event.preventDefault();
                }
            });
            window.addEventListener('resize', function () {
                setServicesOpen(false);
            });
            if (menu) menu.addEventListener('hide.bs.collapse', function () { setServicesOpen(false); });
        }

        /* ---------- Close mobile menu after clicking a link ---------- */
        if (menu && window.bootstrap) {
            document.querySelectorAll('#mainMenu a').forEach(function (link) {
                link.addEventListener('click', function () {
                    if (menu.classList.contains('show')) {
                        var collapse = bootstrap.Collapse.getOrCreateInstance(menu);
                        collapse.hide();
                    }
                });
            });
        }

        /* ---------- Homepage summary navigation transition ---------- */
        function initSummaryCardNavigationTransition() {
            if (!document.body.classList.contains('home-page')) return;
            if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
            var links = document.querySelectorAll(
                '.summary-card, .summary-mini-card, .project-summary-card, .testimonial-summary-card, .summary-section-link'
            );
            links.forEach(function (link) {
                link.addEventListener('click', function (event) {
                    if (event.defaultPrevented || event.button !== 0) return;
                    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                    var href = link.getAttribute('href');
                    if (!href || href.charAt(0) === '#') return;
                    var targetUrl = new URL(href, window.location.href);
                    if (targetUrl.origin !== window.location.origin) return;
                    event.preventDefault();
                    document.body.classList.add('page-nav-out');
                    window.setTimeout(function () {
                        window.location.href = targetUrl.href;
                    }, 220);
                });
            });
        }

        initSummaryCardNavigationTransition();

        /* ---------- Dynamic copyright year ---------- */
        if (yearEl) {
            yearEl.textContent = new Date().getFullYear();
        }

        /* ---------- Contact form enquiry submission ---------- */
        var form = document.getElementById('contactForm');
        var note = document.getElementById('formNote');
        var isSubmittingEnquiry = false;

        if (form) {
            var enquiryDialog = document.createElement('dialog');
            enquiryDialog.className = 'enquiry-dialog';
            enquiryDialog.setAttribute('aria-labelledby', 'enquiry-dialog-title');
            enquiryDialog.setAttribute('aria-describedby', 'enquiry-dialog-message');
            enquiryDialog.innerHTML = '<div class="enquiry-dialog-content">'
                + '<button type="button" class="enquiry-dialog-close" aria-label="Close notification">&times;</button>'
                + '<svg class="enquiry-dialog-icon" viewBox="0 0 80 80" aria-hidden="true">'
                + '<circle class="enquiry-dialog-circle" cx="40" cy="40" r="34" pathLength="100"></circle>'
                + '<path class="enquiry-dialog-mark enquiry-dialog-check" d="M25 40l10 10 20-21" pathLength="100"></path>'
                + '<path class="enquiry-dialog-mark enquiry-dialog-cross" d="M29 29l22 22 M51 29L29 51" pathLength="100"></path>'
                + '</svg>'
                + '<h2 id="enquiry-dialog-title"></h2>'
                + '<p id="enquiry-dialog-message"></p>'
                + '<button type="button" class="btn enquiry-dialog-action"></button>'
                + '</div>';
            document.body.appendChild(enquiryDialog);

            var enquiryDialogTitle = enquiryDialog.querySelector('#enquiry-dialog-title');
            var enquiryDialogMessage = enquiryDialog.querySelector('#enquiry-dialog-message');
            var enquiryDialogAction = enquiryDialog.querySelector('.enquiry-dialog-action');
            var enquiryDialogClosing = false;
            var enquiryDialogReturnFocus;

            function closeEnquiryDialog() {
                if (!enquiryDialog.open || enquiryDialogClosing) return;
                enquiryDialogClosing = true;
                enquiryDialog.classList.add('is-closing');
                var reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                window.setTimeout(function () {
                    enquiryDialog.close();
                    enquiryDialog.classList.remove('is-closing');
                    enquiryDialogClosing = false;
                    if (enquiryDialogReturnFocus) enquiryDialogReturnFocus.focus();
                }, reducedMotion ? 0 : 220);
            }

            function showEnquiryDialog(success, returnFocus) {
                enquiryDialogReturnFocus = returnFocus;
                enquiryDialog.classList.toggle('is-success', success);
                enquiryDialog.classList.toggle('is-error', !success);
                enquiryDialogTitle.textContent = success ? 'Successfully Submitted' : 'Submission Failed';
                enquiryDialogMessage.textContent = success
                    ? 'Your enquiry has been submitted successfully. We will get back to you soon.'
                    : "We couldn't submit your enquiry. Something went wrong. Please try again.";
                enquiryDialogAction.textContent = success ? 'Continue' : 'Try Again';
                enquiryDialog.showModal();
                enquiryDialogAction.focus();
            }

            enquiryDialog.querySelector('.enquiry-dialog-close').addEventListener('click', closeEnquiryDialog);
            enquiryDialogAction.addEventListener('click', closeEnquiryDialog);
            enquiryDialog.addEventListener('cancel', function (event) {
                event.preventDefault();
                closeEnquiryDialog();
            });

            form.addEventListener('submit', async function (e) {
                e.preventDefault();
                if (isSubmittingEnquiry || enquiryDialog.open) return;

                var valid = true;
                var fields = form.querySelectorAll('[required]');

                fields.forEach(function (field) {
                    if (!field.value.trim()) {
                        valid = false;
                        field.classList.add('is-invalid');
                    } else {
                        field.classList.remove('is-invalid');
                    }
                });

                // simple email check
                var email = form.querySelector('[name="email"]');
                if (email && email.value.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) {
                    valid = false;
                    email.classList.add('is-invalid');
                }
                var phone = form.querySelector('[name="phone"]');
                if (phone && phone.value.trim()) {
                    var phoneValue = phone.value.trim();
                    var digits = phoneValue.replace(/\D/g, '');
                    if (!/^[+\d\s().-]+$/.test(phoneValue) || digits.length < 7 || digits.length > 15) {
                        valid = false;
                        phone.classList.add('is-invalid');
                    }
                }

                if (!valid) {
                    if (note) {
                        note.style.color = '#c0392b';
                        note.textContent = 'Please fill in all required fields correctly.';
                    }
                    return;
                }

                var nameField = form.querySelector('[name="name"]');
                var emailField = form.querySelector('[name="email"]');
                var cityField = form.querySelector('[name="city"]');
                var serviceField = form.querySelector('[name="service"]');
                var messageField = form.querySelector('[name="message"]');
                var submitButton = form.querySelector('[type="submit"]');
                var originalButtonMarkup = submitButton ? submitButton.innerHTML : '';
                var apiBaseUrl = window.VTF_API_BASE_URL || '';
                if (!apiBaseUrl && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
                    apiBaseUrl = window.location.protocol + '//' + window.location.hostname + ':3000';
                } else if (!apiBaseUrl) {
                    apiBaseUrl = window.location.origin;
                }

                isSubmittingEnquiry = true;
                if (submitButton) {
                    submitButton.disabled = true;
                    submitButton.textContent = 'Sending...';
                }
                if (note) {
                    note.style.color = '';
                    note.textContent = 'Sending your enquiry...';
                }

                var submissionSucceeded = false;
                try {
                    var response = await fetch(apiBaseUrl.replace(/\/$/, '') + '/api/enquiries', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            name: nameField.value.trim(),
                            email: emailField.value.trim(),
                            phone: phone.value.trim(),
                            city: cityField.value.trim(),
                            service: serviceField.value,
                            message: messageField.value.trim()
                        })
                    });
                    var result = await response.json();
                    if (!response.ok || !result || result.message !== 'Your enquiry was sent successfully.') {
                        throw new Error(result && result.error ? result.error : 'We could not send your enquiry right now. Please try again later.');
                    }

                    submissionSucceeded = true;
                    form.reset();
                    form.querySelectorAll('.is-invalid').forEach(function (field) {
                        field.classList.remove('is-invalid');
                    });
                } catch (error) {
                    console.error('[enquiry] Submission failed:', error);
                } finally {
                    isSubmittingEnquiry = false;
                    if (submitButton) {
                        submitButton.disabled = false;
                        submitButton.innerHTML = originalButtonMarkup;
                    }
                    if (note) note.textContent = '';
                }
                showEnquiryDialog(submissionSucceeded, submitButton);
            });

            // clear invalid state while typing
            form.querySelectorAll('.form-control, .form-select').forEach(function (input) {
                input.addEventListener('input', function () {
                    input.classList.remove('is-invalid');
                });
                input.addEventListener('change', function () {
                    input.classList.remove('is-invalid');
                });
            });
        }

        /* ---------- Projects tabs + details panel + admin management ---------- */
        var projectsGrid = document.querySelector('[data-project-grid]');
        var projectsSummaryGrid = document.getElementById('projectsSummaryGrid');
        var projectsEmpty = document.getElementById('projectsEmpty');
        var projectsGridWrap = document.getElementById('projectsGridWrap');
        var projectTabButtons = document.querySelectorAll('[data-project-tab]');
        var deliveredProjectsCount = document.getElementById('deliveredProjectsCount');
        var ongoingProjectsCount = document.getElementById('ongoingProjectsCount');
        var projectsAdminForm = document.getElementById('projectsAdminForm');
        var addProjectConfigBtn = document.getElementById('addProjectConfigBtn');
        var saveProjectsConfigBtn = document.getElementById('saveProjectsConfigBtn');
        var resetProjectsConfigBtn = document.getElementById('resetProjectsConfigBtn');
        var projectsAdminStatus = document.getElementById('projectsAdminStatus');
        var projectDetailsOverlay = document.getElementById('projectDetailsOverlay');
        var projectDetailsBody = document.getElementById('projectDetailsBody');
        var projectDetailsCloseBtn = document.getElementById('projectDetailsCloseBtn');
        var projectsStorageKey = 'vtf_projects_catalog_v1';
        var reduceProjectsMotion = window.matchMedia &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        var activeProjectTab = 'delivered';
        var activeProjectId = '';
        var projectGalleryImages = [];
        var projectGalleryIndex = 0;
        var projectReturnFocus = null;
        var projectInertElements = [];
        var projectCloseTimer;

        function emptyProjectTemplate(index) {
            return {
                id: 'project-' + Date.now() + '-' + index,
                name: '',
                location: '',
                type: '',
                status: 'delivered',
                progress: '',
                progressPercent: 100,
                image: '',
                link: 'contact.html',
                completionDate: '',
                overview: '',
                workDescription: '',
                objectives: '',
                designFeatures: '',
                highlights: [],
                plotArea: '',
                builtUpArea: '',
                floors: '',
                constructionType: '',
                keyMaterials: [],
                latestUpdate: '',
                progressUpdates: [],
                handoverInfo: '',
                galleryImages: [],
                finalImages: []
            };
        }

        function projectEscapeHtml(value) {
            return String(value || '')
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#39;');
        }

        function linesToArray(value) {
            if (Array.isArray(value)) {
                return value
                    .map(function (item) { return String(item || '').trim(); })
                    .filter(function (item) { return item.length > 0; });
            }
            return String(value || '')
                .split('\n')
                .map(function (line) { return line.trim(); })
                .filter(function (line) { return line.length > 0; });
        }

        function parseProgressUpdates(value) {
            if (Array.isArray(value)) {
                return value.map(function (item) {
                    if (!item || typeof item !== 'object') return { date: '', text: '', image: '' };
                    return {
                        date: String(item.date || '').trim(),
                        text: String(item.text || '').trim(),
                        image: String(item.image || '').trim()
                    };
                }).filter(function (item) { return item.date || item.text || item.image; });
            }
            var lines = linesToArray(value);
            return lines.map(function (line) {
                var parts = line.split('|');
                return {
                    date: String(parts[0] || '').trim(),
                    text: String(parts[1] || '').trim(),
                    image: String(parts[2] || '').trim()
                };
            }).filter(function (item) { return item.date || item.text || item.image; });
        }

        function progressUpdatesToLines(updates) {
            return parseProgressUpdates(updates).map(function (item) {
                return [item.date || '', item.text || '', item.image || ''].join(' | ').trim();
            }).join('\n');
        }

        function normalizeProject(project, index) {
            var fallback = emptyProjectTemplate(index);
            var status = project && project.status === 'ongoing' ? 'ongoing' : 'delivered';
            var percent = Number(project && project.progressPercent);
            if (!(percent >= 0 && percent <= 100)) {
                var fromLabel = String(project && project.progress || '').match(/(\d{1,3})\s*%/);
                percent = fromLabel ? Number(fromLabel[1]) : (status === 'delivered' ? 100 : 0);
            }
            percent = Math.max(0, Math.min(100, percent));
            var progressLabel = String(project && project.progress ? project.progress : '').trim();
            if (status === 'ongoing' && !progressLabel && percent > 0) progressLabel = percent + '% complete';

            return {
                id: project && project.id ? String(project.id) : ('project-' + Date.now() + '-' + index),
                name: project && project.name ? String(project.name).trim() : fallback.name,
                location: project && project.location ? String(project.location).trim() : fallback.location,
                type: project && (project.category || project.type) ? String(project.category || project.type).trim() : fallback.type,
                status: status,
                progress: status === 'ongoing' ? (progressLabel || 'In Progress') : '',
                progressPercent: status === 'ongoing' ? percent : 100,
                image: project && project.image ? String(project.image).trim() : '',
                link: project && project.link ? String(project.link).trim() : 'contact.html',
                completionDate: project && project.completionDate ? String(project.completionDate).trim() : '',
                overview: project && (project.description || project.overview) ? String(project.description || project.overview).trim() : '',
                workDescription: project && project.workDescription ? String(project.workDescription).trim() : '',
                objectives: project && project.objectives ? String(project.objectives).trim() : '',
                designFeatures: project && project.designFeatures ? String(project.designFeatures).trim() : '',
                highlights: linesToArray(project && project.highlights ? project.highlights : []),
                plotArea: project && project.plotArea ? String(project.plotArea).trim() : '',
                builtUpArea: project && project.builtUpArea ? String(project.builtUpArea).trim() : '',
                floors: project && project.floors ? String(project.floors).trim() : '',
                constructionType: project && project.constructionType ? String(project.constructionType).trim() : '',
                keyMaterials: linesToArray(project && project.keyMaterials ? project.keyMaterials : []),
                latestUpdate: project && project.latestUpdate ? String(project.latestUpdate).trim() : '',
                progressUpdates: parseProgressUpdates(project && project.progressUpdates ? project.progressUpdates : []),
                handoverInfo: project && project.handoverInfo ? String(project.handoverInfo).trim() : '',
                galleryImages: linesToArray(project && project.galleryImages ? project.galleryImages : []),
                finalImages: linesToArray(project && project.finalImages ? project.finalImages : [])
            };
        }

        function getSavedProjects() {
            var raw;
            try {
                raw = window.localStorage.getItem(projectsStorageKey);
            } catch (error) {
                return [];
            }
            if (!raw) return [];
            try {
                var parsed = JSON.parse(raw);
                if (!Array.isArray(parsed) || !parsed.length) return [];
                return parsed.map(function (project, index) {
                    return normalizeProject(project, index);
                });
            } catch (error) {
                return [];
            }
        }

        var projectsCatalog = [];

        function renderProjectsSummary() {
            if (!projectsSummaryGrid) return;
            if (!projectsCatalog.length) {
                projectsSummaryGrid.innerHTML = '<div class="col-12"><div class="projects-empty">No projects available right now.</div></div>';
                return;
            }
            projectsSummaryGrid.innerHTML = projectsCatalog.slice(0, 4).map(function (project, index) {
                return '<div class="col-lg-3 col-md-6" data-aos="fade-up" data-aos-delay="' + (index * 80) + '">' +
                    '<a href="projects.html" class="project-summary-card">' +
                    '<img src="' + projectEscapeHtml(project.image || 'assets/images/projects/project-1.jpg') + '" alt="' + projectEscapeHtml(project.name) + '">' +
                    '<span class="project-summary-overlay"></span>' +
                    '<span class="project-summary-info">' +
                    '<span class="project-summary-cat">' + projectEscapeHtml(project.type) + '</span>' +
                    '<strong class="project-summary-title">' + projectEscapeHtml(project.name) + '</strong>' +
                    '<span class="summary-card-link">Explore More <i class="fa fa-long-arrow-right" aria-hidden="true"></i></span>' +
                    '</span></a></div>';
            }).join('');
        }

        function getProjectsByStatus(status) {
            return projectsCatalog.filter(function (project) {
                return project.status === status;
            });
        }

        function setProjectCounts() {
            if (deliveredProjectsCount) deliveredProjectsCount.textContent = String(getProjectsByStatus('delivered').length);
            if (ongoingProjectsCount) ongoingProjectsCount.textContent = String(getProjectsByStatus('ongoing').length);
        }

        function buildProjectGalleryImages(project) {
            var images = [];
            linesToArray(project.galleryImages).forEach(function (item) { images.push(item); });
            if (project.image) images.unshift(project.image);
            if (project.status === 'delivered') {
                linesToArray(project.finalImages).forEach(function (item) { images.push(item); });
            }
            return images.filter(function (image, idx) {
                return image && images.indexOf(image) === idx;
            });
        }

        function renderProjectGrid() {
            if (!projectsGrid) return;
            var current = getProjectsByStatus(activeProjectTab);
            if (!current.length) {
                projectsGrid.innerHTML = '';
                if (projectsEmpty) {
                    projectsEmpty.hidden = false;
                    projectsEmpty.textContent = activeProjectTab === 'delivered'
                        ? 'No delivered projects available right now.'
                        : 'No ongoing projects available right now.';
                }
                return;
            }
            if (projectsEmpty) projectsEmpty.hidden = true;
            var html = current.map(function (project, index) {
                var statusClass = project.status === 'ongoing' ? 'project-status project-status-ongoing' : 'project-status project-status-delivered';
                var statusLabel = project.status === 'ongoing' ? 'Ongoing' : 'Delivered';
                var metaLabel = project.status === 'ongoing'
                    ? ('Construction Progress: ' + projectEscapeHtml(project.progress || (project.progressPercent + '% complete')))
                    : (project.type ? 'Project Type: ' + projectEscapeHtml(project.type) : '');
                return '' +
                    '<div class="col-lg-4 col-md-6" data-aos="fade-up" data-aos-delay="' + ((index % 3) * 90) + '">' +
                    '  <a href="#" class="project-card" data-project-open="' + projectEscapeHtml(project.id) + '" aria-label="View details for ' + projectEscapeHtml(project.name) + '">' +
                    '    <img src="' + projectEscapeHtml(project.image || 'assets/images/projects/project-1.jpg') + '" alt="' + projectEscapeHtml(project.name) + '">' +
                    '    <span class="project-overlay"></span>' +
                    '    <div class="project-info">' +
                    '      <span class="' + statusClass + '">' + statusLabel + '</span>' +
                    '      <h3 class="project-title">' + projectEscapeHtml(project.name) + '</h3>' +
                    '      <p class="project-location">' + projectEscapeHtml(project.location) + '</p>' +
                    '      <p class="project-meta">' + metaLabel + '</p>' +
                    '    </div>' +
                    '  </a>' +
                    '</div>';
            }).join('');
            projectsGrid.innerHTML = html;
        }

        function switchProjectTab(nextTab) {
            if (!nextTab || nextTab === activeProjectTab) return;
            activeProjectTab = nextTab;
            Array.prototype.forEach.call(projectTabButtons, function (button) {
                var active = button.getAttribute('data-project-tab') === activeProjectTab;
                button.classList.toggle('is-active', active);
                button.setAttribute('aria-pressed', active ? 'true' : 'false');
            });
            if (reduceProjectsMotion || !projectsGridWrap) {
                renderProjectGrid();
                return;
            }
            projectsGridWrap.classList.add('is-switching');
            window.setTimeout(function () {
                renderProjectGrid();
                projectsGridWrap.classList.remove('is-switching');
            }, 170);
        }

        function renderSpecs(project) {
            var specPairs = [
                { label: 'Project Type', value: project.type },
                { label: 'Plot Area', value: project.plotArea },
                { label: 'Built-up Area', value: project.builtUpArea },
                { label: 'No. of Floors', value: project.floors },
                { label: 'Construction Type', value: project.constructionType },
                { label: 'Key Materials', value: (project.keyMaterials || []).join(', ') }
            ].filter(function (item) { return item.value; });
            if (!specPairs.length) return '';
            return '' +
                '<section class="project-details-section">' +
                '  <h3 class="project-details-heading">Project Specifications</h3>' +
                '  <div class="project-spec-grid">' +
                specPairs.map(function (item) {
                    return '' +
                        '<div class="project-spec-item">' +
                        '  <span class="project-spec-label">' + projectEscapeHtml(item.label) + '</span>' +
                        '  <span class="project-spec-value">' + projectEscapeHtml(item.value) + '</span>' +
                        '</div>';
                }).join('') +
                '  </div>' +
                '</section>';
        }

        function renderProgressSection(project) {
            if (project.status !== 'ongoing') return '';
            var hasProgressData = project.progressPercent > 0 || project.latestUpdate || (project.progressUpdates && project.progressUpdates.length);
            if (!hasProgressData) return '';
            var updatesHtml = (project.progressUpdates || []).map(function (update) {
                return '' +
                    '<article class="project-update-card">' +
                    (update.date ? '<p class="project-update-date">' + projectEscapeHtml(update.date) + '</p>' : '') +
                    (update.text ? '<p class="project-update-text">' + projectEscapeHtml(update.text) + '</p>' : '') +
                    (update.image ? '<img class="project-update-image" src="' + projectEscapeHtml(update.image) + '" alt="Progress update image">' : '') +
                    '</article>';
            }).join('');
            return '' +
                '<section class="project-details-section">' +
                '  <h3 class="project-details-heading">Project Progress</h3>' +
                (project.progressPercent > 0 ? ('<div class="project-progress-bar"><div class="project-progress-fill" style="width:' + project.progressPercent + '%"></div></div>') : '') +
                (project.progress ? ('<p class="project-update-text">' + projectEscapeHtml(project.progress) + '</p>') : '') +
                (project.latestUpdate ? ('<p class="project-update-text">' + projectEscapeHtml(project.latestUpdate) + '</p>') : '') +
                (updatesHtml ? ('<div class="project-update-grid">' + updatesHtml + '</div>') : '') +
                '</section>';
        }

        function renderCompletionSection(project) {
            if (project.status !== 'delivered') return '';
            var hasCompletionData = project.completionDate || project.handoverInfo || (project.finalImages && project.finalImages.length);
            if (!hasCompletionData) return '';
            var finalImagesHtml = (project.finalImages || []).map(function (image) {
                return '<img class="project-update-image" src="' + projectEscapeHtml(image) + '" alt="Final project image">';
            }).join('');
            return '' +
                '<section class="project-details-section">' +
                '  <h3 class="project-details-heading">Project Completion</h3>' +
                (project.completionDate ? ('<p class="project-update-text"><strong>Completion Date:</strong> ' + projectEscapeHtml(project.completionDate) + '</p>') : '') +
                (project.handoverInfo ? ('<p class="project-update-text">' + projectEscapeHtml(project.handoverInfo) + '</p>') : '') +
                (finalImagesHtml ? ('<div class="project-update-grid">' + finalImagesHtml + '</div>') : '') +
                '</section>';
        }

        function renderProjectOverview(project) {
            var rows = [];
            if (project.overview) rows.push('<li><strong>Overview:</strong> ' + projectEscapeHtml(project.overview) + '</li>');
            if (project.workDescription) rows.push('<li><strong>Construction Work:</strong> ' + projectEscapeHtml(project.workDescription) + '</li>');
            if (project.objectives) rows.push('<li><strong>Objectives:</strong> ' + projectEscapeHtml(project.objectives) + '</li>');
            if (project.designFeatures) rows.push('<li><strong>Design Features:</strong> ' + projectEscapeHtml(project.designFeatures) + '</li>');
            (project.highlights || []).forEach(function (item) {
                rows.push('<li><strong>Highlight:</strong> ' + projectEscapeHtml(item) + '</li>');
            });
            if (!rows.length) return '';
            return '' +
                '<section class="project-details-section">' +
                '  <h3 class="project-details-heading">Project Overview</h3>' +
                '  <ul class="project-details-list">' + rows.join('') + '</ul>' +
                '</section>';
        }

        function updateProjectGallery(index) {
            if (!projectGalleryImages.length || !projectDetailsBody) return;
            if (index < 0) index = projectGalleryImages.length - 1;
            if (index >= projectGalleryImages.length) index = 0;
            projectGalleryIndex = index;
            var featured = projectDetailsBody.querySelector('#projectFeaturedImage');
            if (featured) {
                if (!reduceProjectsMotion) featured.classList.add('is-switching');
                window.setTimeout(function () {
                    featured.src = projectGalleryImages[projectGalleryIndex];
                    if (!reduceProjectsMotion) featured.classList.remove('is-switching');
                }, reduceProjectsMotion ? 0 : 120);
            }
            projectDetailsBody.querySelectorAll('[data-gallery-index]').forEach(function (thumb) {
                thumb.classList.toggle('is-active', Number(thumb.getAttribute('data-gallery-index')) === projectGalleryIndex);
            });
        }

        function renderProjectDetails(project) {
            if (!projectDetailsBody) return;
            projectGalleryImages = buildProjectGalleryImages(project);
            projectGalleryIndex = 0;
            var galleryHtml = projectGalleryImages.length ? (
                '<section class="project-gallery">' +
                '  <div class="project-gallery-grid">' +
                projectGalleryImages.map(function (image, index) {
                    return '' +
                        '<article class="project-gallery-item">' +
                        '  <img src="' + projectEscapeHtml(image) + '" alt="' + projectEscapeHtml(project.name) + ' photo ' + (index + 1) + '">' +
                        '</article>';
                }).join('') +
                '  </div>' +
                '</section>'
            ) : '';

            projectDetailsBody.innerHTML = '' +
                '<header class="project-details-header">' +
                '  <h2 class="project-details-title" id="projectDetailsTitle">' + projectEscapeHtml(project.name) + '</h2>' +
                (project.location ? ('  <p class="project-details-subline">' + projectEscapeHtml(project.location) + '</p>') : '') +
                '  <div class="project-details-status-row">' +
                (project.type ? ('    <span class="project-details-chip">' + projectEscapeHtml(project.type) + '</span>') : '') +
                '    <span class="project-details-chip ' + (project.status === 'ongoing' ? 'project-details-chip--ongoing' : 'project-details-chip--delivered') + '">' + (project.status === 'ongoing' ? 'Ongoing' : 'Delivered') + '</span>' +
                (project.completionDate ? '<span class="project-details-chip">Completed: ' + projectEscapeHtml(project.completionDate) + '</span>' : '') +
                '  </div>' +
                '</header>' +
                galleryHtml +
                renderProjectOverview(project) +
                renderSpecs(project) +
                renderProgressSection(project) +
                renderCompletionSection(project);
        }

        function openProjectDetails(projectId) {
            if (!projectDetailsOverlay) return;
            var project = projectsCatalog.find(function (item) { return item.id === projectId; });
            if (!project) return;
            window.clearTimeout(projectCloseTimer);
            if (projectDetailsOverlay.hidden) {
                projectReturnFocus = document.activeElement;
                var branch = projectDetailsOverlay;
                while (branch.parentElement) {
                    Array.prototype.forEach.call(branch.parentElement.children, function (element) {
                        if (element !== branch && !element.inert) {
                            element.inert = true;
                            projectInertElements.push(element);
                        }
                    });
                    branch = branch.parentElement;
                    if (branch === document.body) break;
                }
            }
            activeProjectId = projectId;
            renderProjectDetails(project);
            projectDetailsOverlay.hidden = false;
            document.body.classList.add('project-details-open');
            projectDetailsOverlay.getBoundingClientRect();
            projectDetailsOverlay.classList.add('is-open');
            function focusProjectDialog() {
                if (!projectDetailsOverlay.classList.contains('is-open') || projectDetailsOverlay.contains(document.activeElement)) return;
                projectDetailsCloseBtn.focus();
                if (!projectDetailsOverlay.contains(document.activeElement)) window.requestAnimationFrame(focusProjectDialog);
            }
            focusProjectDialog();
        }

        function closeProjectDetails() {
            if (!projectDetailsOverlay || !projectDetailsOverlay.classList.contains('is-open')) return;
            projectDetailsOverlay.classList.remove('is-open');
            document.body.classList.remove('project-details-open');
            projectCloseTimer = window.setTimeout(function () {
                projectDetailsOverlay.hidden = true;
                projectInertElements.forEach(function (element) { element.inert = false; });
                projectInertElements = [];
                if (projectReturnFocus && projectReturnFocus.isConnected) projectReturnFocus.focus();
            }, reduceProjectsMotion ? 0 : 320);
        }

        function renderProjectsAdminForm() {
            if (!projectsAdminForm) return;
            projectsAdminForm.innerHTML = projectsCatalog.map(function (project, index) {
                return '' +
                    '<div class="admin-package">' +
                    '  <input type="hidden" data-project-field="id" data-project-index="' + index + '" value="' + projectEscapeHtml(project.id) + '">' +
                    '  <h4 class="admin-package-title">Project ' + (index + 1) + '</h4>' +
                    '  <label class="form-label" for="project-name-' + index + '">Project Name</label>' +
                    '  <input class="form-control" id="project-name-' + index + '" type="text" data-project-field="name" data-project-index="' + index + '" value="' + projectEscapeHtml(project.name) + '">' +
                    '  <label class="form-label" for="project-location-' + index + '">Location</label>' +
                    '  <input class="form-control" id="project-location-' + index + '" type="text" data-project-field="location" data-project-index="' + index + '" value="' + projectEscapeHtml(project.location) + '">' +
                    '  <label class="form-label" for="project-type-' + index + '">Project Category</label>' +
                    '  <input class="form-control" id="project-type-' + index + '" type="text" data-project-field="type" data-project-index="' + index + '" value="' + projectEscapeHtml(project.type) + '" placeholder="Residential / Commercial">' +
                    '  <label class="form-label" for="project-status-' + index + '">Status</label>' +
                    '  <select class="form-control" id="project-status-' + index + '" data-project-field="status" data-project-index="' + index + '">' +
                    '    <option value="delivered"' + (project.status === 'delivered' ? ' selected' : '') + '>Delivered</option>' +
                    '    <option value="ongoing"' + (project.status === 'ongoing' ? ' selected' : '') + '>Ongoing</option>' +
                    '  </select>' +
                    '  <label class="form-label" for="project-completion-date-' + index + '">Completion Date</label>' +
                    '  <input class="form-control" id="project-completion-date-' + index + '" type="text" data-project-field="completionDate" data-project-index="' + index + '" value="' + projectEscapeHtml(project.completionDate) + '" placeholder="YYYY-MM-DD">' +
                    '  <label class="form-label" for="project-overview-' + index + '">Project Overview</label>' +
                    '  <textarea class="form-control" id="project-overview-' + index + '" rows="3" data-project-field="overview" data-project-index="' + index + '">' + projectEscapeHtml(project.overview) + '</textarea>' +
                    '  <label class="form-label" for="project-work-description-' + index + '">Construction Work Description</label>' +
                    '  <textarea class="form-control" id="project-work-description-' + index + '" rows="3" data-project-field="workDescription" data-project-index="' + index + '">' + projectEscapeHtml(project.workDescription) + '</textarea>' +
                    '  <label class="form-label" for="project-objectives-' + index + '">Project Objectives</label>' +
                    '  <textarea class="form-control" id="project-objectives-' + index + '" rows="3" data-project-field="objectives" data-project-index="' + index + '">' + projectEscapeHtml(project.objectives) + '</textarea>' +
                    '  <label class="form-label" for="project-design-features-' + index + '">Special Design Features</label>' +
                    '  <textarea class="form-control" id="project-design-features-' + index + '" rows="3" data-project-field="designFeatures" data-project-index="' + index + '">' + projectEscapeHtml(project.designFeatures) + '</textarea>' +
                    '  <label class="form-label" for="project-highlights-' + index + '">Construction Highlights (one per line)</label>' +
                    '  <textarea class="form-control" id="project-highlights-' + index + '" rows="4" data-project-field="highlights" data-project-index="' + index + '">' + projectEscapeHtml((project.highlights || []).join('\n')) + '</textarea>' +
                    '  <label class="form-label" for="project-plot-area-' + index + '">Plot Area</label>' +
                    '  <input class="form-control" id="project-plot-area-' + index + '" type="text" data-project-field="plotArea" data-project-index="' + index + '" value="' + projectEscapeHtml(project.plotArea) + '">' +
                    '  <label class="form-label" for="project-builtup-area-' + index + '">Built-up Area</label>' +
                    '  <input class="form-control" id="project-builtup-area-' + index + '" type="text" data-project-field="builtUpArea" data-project-index="' + index + '" value="' + projectEscapeHtml(project.builtUpArea) + '">' +
                    '  <label class="form-label" for="project-floors-' + index + '">Number of Floors</label>' +
                    '  <input class="form-control" id="project-floors-' + index + '" type="text" data-project-field="floors" data-project-index="' + index + '" value="' + projectEscapeHtml(project.floors) + '">' +
                    '  <label class="form-label" for="project-construction-type-' + index + '">Construction Type</label>' +
                    '  <input class="form-control" id="project-construction-type-' + index + '" type="text" data-project-field="constructionType" data-project-index="' + index + '" value="' + projectEscapeHtml(project.constructionType) + '">' +
                    '  <label class="form-label" for="project-key-materials-' + index + '">Key Materials (one per line)</label>' +
                    '  <textarea class="form-control" id="project-key-materials-' + index + '" rows="3" data-project-field="keyMaterials" data-project-index="' + index + '">' + projectEscapeHtml((project.keyMaterials || []).join('\n')) + '</textarea>' +
                    '  <label class="form-label" for="project-progress-label-' + index + '">Progress Label (for ongoing)</label>' +
                    '  <input class="form-control" id="project-progress-label-' + index + '" type="text" data-project-field="progress" data-project-index="' + index + '" value="' + projectEscapeHtml(project.progress) + '" placeholder="e.g. 65% complete">' +
                    '  <label class="form-label" for="project-progress-percent-' + index + '">Progress Percentage (0-100)</label>' +
                    '  <input class="form-control" id="project-progress-percent-' + index + '" type="number" min="0" max="100" step="1" data-project-field="progressPercent" data-project-index="' + index + '" value="' + Number(project.progressPercent || 0) + '">' +
                    '  <label class="form-label" for="project-latest-update-' + index + '">Latest Progress Update</label>' +
                    '  <textarea class="form-control" id="project-latest-update-' + index + '" rows="2" data-project-field="latestUpdate" data-project-index="' + index + '">' + projectEscapeHtml(project.latestUpdate) + '</textarea>' +
                    '  <label class="form-label" for="project-progress-updates-' + index + '">Progress Updates (one per line: Date | Note | Image)</label>' +
                    '  <textarea class="form-control" id="project-progress-updates-' + index + '" rows="4" data-project-field="progressUpdates" data-project-index="' + index + '">' + projectEscapeHtml(progressUpdatesToLines(project.progressUpdates)) + '</textarea>' +
                    '  <label class="form-label" for="project-handover-info-' + index + '">Handover Information</label>' +
                    '  <textarea class="form-control" id="project-handover-info-' + index + '" rows="3" data-project-field="handoverInfo" data-project-index="' + index + '">' + projectEscapeHtml(project.handoverInfo) + '</textarea>' +
                    '  <label class="form-label" for="project-image-' + index + '">Featured Image Path</label>' +
                    '  <input class="form-control" id="project-image-' + index + '" type="text" data-project-field="image" data-project-index="' + index + '" value="' + projectEscapeHtml(project.image) + '">' +
                    '  <label class="form-label" for="project-gallery-images-' + index + '">Gallery Images (one path per line)</label>' +
                    '  <textarea class="form-control" id="project-gallery-images-' + index + '" rows="4" data-project-field="galleryImages" data-project-index="' + index + '">' + projectEscapeHtml((project.galleryImages || []).join('\n')) + '</textarea>' +
                    '  <label class="form-label" for="project-final-images-' + index + '">Final Images (one path per line)</label>' +
                    '  <textarea class="form-control" id="project-final-images-' + index + '" rows="4" data-project-field="finalImages" data-project-index="' + index + '">' + projectEscapeHtml((project.finalImages || []).join('\n')) + '</textarea>' +
                    '  <button class="btn btn-pricing-admin" type="button" data-project-remove="' + index + '">Remove Project</button>' +
                    '</div>';
            }).join('');
        }

        function saveProjectsCatalog() {
            if (!projectsAdminForm) return;
            var packages = projectsAdminForm.querySelectorAll('.admin-package');
            var nextCatalog = [];
            Array.prototype.forEach.call(packages, function (card, index) {
                function fieldValue(name) {
                    var field = card.querySelector('[data-project-field="' + name + '"]');
                    return field ? field.value : '';
                }
                var project = normalizeProject({
                    id: fieldValue('id') || ('project-' + Date.now() + '-' + index),
                    name: fieldValue('name'),
                    location: fieldValue('location'),
                    type: fieldValue('type'),
                    status: fieldValue('status'),
                    progress: fieldValue('progress'),
                    progressPercent: Number(fieldValue('progressPercent')),
                    image: fieldValue('image'),
                    link: fieldValue('link') || 'contact.html',
                    completionDate: fieldValue('completionDate'),
                    overview: fieldValue('overview'),
                    workDescription: fieldValue('workDescription'),
                    objectives: fieldValue('objectives'),
                    designFeatures: fieldValue('designFeatures'),
                    highlights: linesToArray(fieldValue('highlights')),
                    plotArea: fieldValue('plotArea'),
                    builtUpArea: fieldValue('builtUpArea'),
                    floors: fieldValue('floors'),
                    constructionType: fieldValue('constructionType'),
                    keyMaterials: linesToArray(fieldValue('keyMaterials')),
                    latestUpdate: fieldValue('latestUpdate'),
                    progressUpdates: parseProgressUpdates(fieldValue('progressUpdates')),
                    handoverInfo: fieldValue('handoverInfo'),
                    galleryImages: linesToArray(fieldValue('galleryImages')),
                    finalImages: linesToArray(fieldValue('finalImages'))
                }, index);
                nextCatalog.push(project);
            });

            projectsCatalog = nextCatalog;
            try {
                window.localStorage.setItem(projectsStorageKey, JSON.stringify(projectsCatalog));
            } catch (error) {
                if (projectsAdminStatus) projectsAdminStatus.textContent = 'Could not save project data in this browser.';
                return;
            }
            setProjectCounts();
            if (activeProjectTab === 'delivered' && !getProjectsByStatus('delivered').length) activeProjectTab = 'ongoing';
            if (activeProjectTab === 'ongoing' && !getProjectsByStatus('ongoing').length) activeProjectTab = 'delivered';
            switchProjectTab(activeProjectTab);
            renderProjectGrid();
            if (activeProjectId) {
                var updated = projectsCatalog.find(function (project) { return project.id === activeProjectId; });
                if (updated) renderProjectDetails(updated);
                else closeProjectDetails();
            }
            renderProjectsAdminForm();
            if (projectsAdminStatus) projectsAdminStatus.textContent = 'Project details saved successfully.';
        }

        function addProjectToCatalog() {
            projectsCatalog.push(normalizeProject({
                id: 'project-' + Date.now(),
                name: 'New Project',
                location: 'Madurai',
                type: 'Residential',
                status: 'ongoing',
                progress: '0% complete',
                progressPercent: 0,
                image: 'assets/images/projects/project-1.jpg',
                link: 'contact.html'
            }, projectsCatalog.length));
            renderProjectsAdminForm();
            if (projectsAdminStatus) projectsAdminStatus.textContent = 'New project row added. Update details and save.';
        }

        function removeProjectFromForm(index) {
            projectsCatalog = projectsCatalog.filter(function (_, itemIndex) {
                return itemIndex !== index;
            });
            renderProjectsAdminForm();
            if (projectsAdminStatus) projectsAdminStatus.textContent = 'Project removed. Click Save Changes to apply.';
        }

        function resetProjectsCatalog() {
            projectsCatalog = [];
            try {
                window.localStorage.removeItem(projectsStorageKey);
            } catch (error) {
                // Ignore storage limitations.
            }
            setProjectCounts();
            activeProjectTab = 'delivered';
            switchProjectTab(activeProjectTab);
            renderProjectGrid();
            renderProjectsAdminForm();
            closeProjectDetails();
            if (projectsAdminStatus) projectsAdminStatus.textContent = 'Projects cleared.';
        }

        if (projectsGrid || projectsSummaryGrid) {
            var projectRequest = 0;
            var projectsInitialLoad = true;
            var projectsStarted = false;
            function loadPublicProjects() {
                var current = ++projectRequest;
                window.VTFProjectsAPI.list().then(function (projects) {
                    if (current !== projectRequest) return;
                    projectsCatalog = projects.map(normalizeProject);
                    setProjectCounts();
                    if (projectsInitialLoad && !getProjectsByStatus('delivered').length && getProjectsByStatus('ongoing').length) {
                        switchProjectTab('ongoing');
                    }
                    projectsInitialLoad = false;
                    renderProjectGrid();
                    renderProjectsSummary();
                }).catch(function (error) {
                    if (current !== projectRequest) return;
                    console.error('[projects] Unable to load projects:', error.message);
                    projectsCatalog = [];
                    setProjectCounts();
                    if (projectsGrid) projectsGrid.innerHTML = '';
                    if (projectsEmpty) {
                        projectsEmpty.hidden = false;
                        projectsEmpty.textContent = 'Projects are temporarily unavailable.';
                    }
                    if (projectsSummaryGrid) projectsSummaryGrid.textContent = 'Projects are temporarily unavailable.';
                });
            }
            if (projectsEmpty) { projectsEmpty.hidden = false; projectsEmpty.textContent = 'Loading projects...'; }
            if (projectsSummaryGrid) projectsSummaryGrid.textContent = 'Loading projects...';
            function startPublicProjects() {
                projectsStarted = true;
                loadPublicProjects();
            }
            if (projectsSummaryGrid && window.VTFWhenNear) {
                window.VTFWhenNear(projectsSummaryGrid.closest('section') || projectsSummaryGrid, startPublicProjects);
            } else startPublicProjects();
            document.addEventListener('visibilitychange', function () {
                if (!document.hidden && projectsStarted) loadPublicProjects();
            });
        }

        if (projectsGrid) {
            renderProjectsAdminForm();

            Array.prototype.forEach.call(projectTabButtons, function (button) {
                button.addEventListener('click', function () {
                    switchProjectTab(button.getAttribute('data-project-tab'));
                });
            });

            projectsGrid.addEventListener('click', function (event) {
                var trigger = event.target.closest('[data-project-open]');
                if (!trigger) return;
                event.preventDefault();
                openProjectDetails(trigger.getAttribute('data-project-open'));
            });

            if (projectDetailsBody) {
                projectDetailsBody.addEventListener('click', function (event) {
                    var thumb = event.target.closest('[data-gallery-index]');
                    if (thumb) {
                        updateProjectGallery(Number(thumb.getAttribute('data-gallery-index')));
                        return;
                    }
                    var nav = event.target.closest('[data-gallery-nav]');
                    if (nav) {
                        updateProjectGallery(projectGalleryIndex + (nav.getAttribute('data-gallery-nav') === 'next' ? 1 : -1));
                    }
                });
            }

            if (projectDetailsCloseBtn) projectDetailsCloseBtn.addEventListener('click', closeProjectDetails);
            if (projectDetailsOverlay) {
                projectDetailsOverlay.addEventListener('click', function (event) {
                    if (event.target === projectDetailsOverlay) closeProjectDetails();
                });
            }
            document.addEventListener('keydown', function (event) {
                if (!projectDetailsOverlay || projectDetailsOverlay.hidden) return;
                if (event.key === 'Escape') {
                    event.preventDefault();
                    closeProjectDetails();
                }
                if (event.key === 'Tab') {
                    var focusable = Array.prototype.slice.call(projectDetailsOverlay.querySelectorAll(
                        'a[href], button, input, select, textarea, video[controls], [tabindex]'
                    )).filter(function (element) {
                        return !element.disabled && element.tabIndex >= 0 && element.getClientRects().length;
                    });
                    var first = focusable[0], last = focusable[focusable.length - 1];
                    if (event.shiftKey && (document.activeElement === first || !projectDetailsOverlay.contains(document.activeElement))) {
                        event.preventDefault();
                        last.focus();
                    } else if (!event.shiftKey && (document.activeElement === last || !projectDetailsOverlay.contains(document.activeElement))) {
                        event.preventDefault();
                        first.focus();
                    }
                }
            });
            document.addEventListener('focusin', function (event) {
                if (projectDetailsOverlay && !projectDetailsOverlay.hidden && !projectDetailsOverlay.contains(event.target))
                    projectDetailsCloseBtn.focus();
            });

            if (addProjectConfigBtn) addProjectConfigBtn.addEventListener('click', addProjectToCatalog);
            if (saveProjectsConfigBtn) saveProjectsConfigBtn.addEventListener('click', saveProjectsCatalog);
            if (resetProjectsConfigBtn) resetProjectsConfigBtn.addEventListener('click', resetProjectsCatalog);
            if (projectsAdminForm) {
                projectsAdminForm.addEventListener('click', function (event) {
                    var removeButton = event.target.closest('[data-project-remove]');
                    if (!removeButton) return;
                    var index = Number(removeButton.getAttribute('data-project-remove'));
                    if (isNaN(index)) return;
                    removeProjectFromForm(index);
                });
            }
        }

        /* ---------- Construction pricing packages ---------- */
        var pricingCardsWrap = document.querySelector('[data-pricing-cards]');
        var reducePricingMotion = window.matchMedia &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        var hasCountedPrice = false;

        function escapeHtml(value) {
            return String(value)
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#39;');
        }

        function formatInr(value) {
            return Number(value || 0).toLocaleString('en-IN');
        }

        var pricingPackages = [];

        function renderSpecItem(spec) {
            var safeSpec = escapeHtml(spec);
            return '<li>' + safeSpec + '</li>';
        }

        function renderPricingCards() {
            if (!pricingCardsWrap) return;
            var displayPackages = pricingPackages.filter(function (pkg) {
                return pkg.name && Array.isArray(pkg.specs) && pkg.specs.length > 0;
            });
            if (!displayPackages.length) {
                pricingCardsWrap.innerHTML = '<div class="col-12"><div class="projects-empty">Pricing packages are not configured yet. Please update them from Admin Dashboard.</div></div>';
                return;
            }
            var html = displayPackages.map(function (pkg) {
                var cardType = pkg.id === 'modern' ? 'pricing-card pricing-card--white' : 'pricing-card pricing-card--orange';
                var premiumClass = pkg.id === 'premium' ? ' pricing-card--premium' : '';
                var specs = window.VTFPricingAPI.specificationLines(pkg.specs).map(renderSpecItem).join('');
                return '' +
                    '<div class="col-lg-4 col-md-6 pricing-card-col">' +
                    '  <article class="' + cardType + premiumClass + '" aria-label="' + escapeHtml(pkg.name) + ' Package">' +
                    '    <div class="pricing-card-head">' +
                    '      <h3 class="pricing-card-name">Package ' + escapeHtml(pkg.name) + '</h3>' +
                    (Number(pkg.price) > 0
                        ? '      <div class="pricing-price"><span class="pricing-price-currency">₹</span><span class="pricing-price-number" data-price-target="' + Number(pkg.price) + '">0</span><sup>*</sup></div>' +
                          '      <small class="pricing-per">Per Sq. Ft.</small>'
                        : '      <small class="pricing-per">Contact us for pricing</small>') +
                    '    </div>' +
                    '    <div class="pricing-card-body">' +
                    '      <ul class="pricing-spec-list">' + specs + '</ul>' +
                    '    </div>' +
                    '  </article>' +
                    '</div>';
            }).join('');
            pricingCardsWrap.innerHTML = html;
            if (hasCountedPrice) setFinalPriceValues();
        }

        function countPriceValue(element, target, duration) {
            var startTime;
            function step(timestamp) {
                if (!startTime) startTime = timestamp;
                var progress = Math.min((timestamp - startTime) / duration, 1);
                var eased = 1 - Math.pow(1 - progress, 3);
                var value = Math.round(target * eased);
                element.textContent = formatInr(value);
                if (progress < 1) window.requestAnimationFrame(step);
            }
            window.requestAnimationFrame(step);
        }

        function setFinalPriceValues() {
            var values = pricingCardsWrap ? pricingCardsWrap.querySelectorAll('.pricing-price-number') : [];
            values.forEach(function (item) {
                var target = Number(item.getAttribute('data-price-target') || 0);
                item.textContent = formatInr(target);
            });
        }

        function startPriceCountAnimation() {
            if (!pricingCardsWrap || hasCountedPrice) return;
            var values = pricingCardsWrap.querySelectorAll('.pricing-price-number');
            values.forEach(function (item, index) {
                var target = Number(item.getAttribute('data-price-target') || 0);
                if (reducePricingMotion) {
                    item.textContent = formatInr(target);
                    return;
                }
                window.setTimeout(function () {
                    countPriceValue(item, target, 850);
                }, index * 120);
            });
            hasCountedPrice = true;
        }

        function initPricingRevealAnimation() {
            if (!pricingCardsWrap) return;
            if (reducePricingMotion || !('IntersectionObserver' in window)) {
                pricingCardsWrap.classList.add('is-visible');
                startPriceCountAnimation();
                return;
            }
            var observer = new IntersectionObserver(function (entries) {
                entries.forEach(function (entry) {
                    if (!entry.isIntersecting) return;
                    pricingCardsWrap.classList.add('is-visible');
                    startPriceCountAnimation();
                    observer.disconnect();
                });
            }, { threshold: 0.18 });
            observer.observe(pricingCardsWrap);
        }

        if (pricingCardsWrap) {
            pricingCardsWrap.innerHTML = '<div class="col-12"><div class="projects-empty" role="status">Loading pricing packages...</div></div>';
            initPricingRevealAnimation();
            var pricingRequestId = 0;
            var pricingStarted = false;
            function loadPublicPricing() {
                var requestId = ++pricingRequestId;
                window.VTFPricingAPI.list(true).then(function (packages) {
                    if (requestId !== pricingRequestId) return;
                    pricingPackages = packages;
                    renderPricingCards();
                }).catch(function (error) {
                    if (requestId !== pricingRequestId) return;
                    console.error('[pricing] Unable to load packages:', error.message);
                    pricingCardsWrap.innerHTML = '<div class="col-12"><div class="projects-empty" role="alert">Pricing packages are temporarily unavailable. Please try again later.</div></div>';
                });
            }
            function startPublicPricing() {
                pricingStarted = true;
                loadPublicPricing();
            }
            if (window.VTFWhenNear) {
                window.VTFWhenNear(pricingCardsWrap.closest('section') || pricingCardsWrap, startPublicPricing);
            } else startPublicPricing();
            document.addEventListener('visibilitychange', function () {
                if (!document.hidden && pricingStarted) loadPublicPricing();
            });
        }
    });
})();
