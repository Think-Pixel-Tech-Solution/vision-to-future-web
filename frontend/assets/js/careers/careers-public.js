(function (window, document) {
    'use strict';

    var root = document.getElementById('careersRoot');
    var data = window.VTFCareerData;
    var APPLICATIONS_KEY = 'vtf_career_applications_v1';
    var SAVED_JOBS_KEY = 'vtf_career_saved_jobs_v1';
    var MAX_RESUME_BYTES = 5 * 1024 * 1024;
    var PAGE_SIZE = 4;
    var allJobs = [];
    var publicJobs = [];
    var applicationState = readStore(APPLICATIONS_KEY, data.applications.slice());
    var savedJobs = readStore(SAVED_JOBS_KEY, []);
    var selectedDocuments = { resume: null };
    var currentApplicationJob = null;
    var activeStep = 1;
    var initialTitle = document.title;
    var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var sectionObserver = null;
    var imageObserver = null;

    if (!Array.isArray(applicationState)) applicationState = data.applications.slice();
    if (!Array.isArray(savedJobs)) savedJobs = [];

    var departmentGroups = [
        {
            name: 'Civil Engineering',
            description: 'Work on structural planning, civil execution and quality-focused project delivery.',
            positions: 'Graduate Civil Engineer · Site Engineer · Project Engineer · Structural Design Engineer · QA/QC Engineer'
        },
        {
            name: 'Planning & Design',
            description: 'Transform ideas into practical plans, construction drawings and design documentation.',
            positions: 'AutoCAD Draftsman · CAD Designer · 2D Plan Designer · Revit Modeler · BIM Modeler'
        },
        {
            name: 'Construction',
            description: 'Coordinate site execution, supervision and project coordination for active works.',
            positions: 'Site Supervisor · Construction Supervisor · Project Coordinator · Land Surveyor'
        },
        {
            name: 'Estimation & Billing',
            description: 'Support quantity take-offs, estimation, billing and costing for project control.',
            positions: 'Estimation Engineer · Quantity Surveyor · Billing Engineer · Estimation Assistant'
        }
    ];

    function icon(name, extraClass) {
        var paths = {
            growth: '<path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-5 5"/><path d="M15 9h4v4"/>',
            building: '<rect x="4" y="3" width="16" height="18" rx="1"/><path d="M9 21v-4h6v4M8 7h1m6 0h1m-8 4h1m6 0h1"/>',
            learning: '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/>',
            team: '<path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
            engineering: '<path d="M3 21h18M5 21V7l8-4v18M19 21V11l-6-4"/><path d="M9 9v.01M9 12v.01M9 15v.01M9 18v.01"/>',
            design: '<path d="m15 5 4 4M4 20l4-.8L19 8a2.1 2.1 0 0 0-3-3L5 16l-1 4Z"/><path d="M14 6 18 10"/>',
            planning: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M8 14h2m4 0h2m-8 3h2"/>',
            search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
            map: '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Z"/><path d="M9 3v15m6-12v15"/>',
            file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8m-8 4h8"/>',
            arrow: '<path d="M5 12h14m-7-7 7 7-7 7"/>',
            check: '<path d="m5 12 4 4L19 6"/>',
            close: '<path d="m18 6-12 12M6 6l12 12"/>',
            clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
            briefcase: '<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m-13 5h18m-11 0v2h4v-2"/>'
        };
        return '<svg class="career-icon ' + (extraClass || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (paths[name] || paths.file) + '</svg>';
    }

    function escapeHTML(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, function (character) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character];
        });
    }

    function readStore(key, fallback) {
        try {
            var value = window.localStorage.getItem(key);
            return value ? JSON.parse(value) : fallback;
        } catch (error) {
            return fallback;
        }
    }

    function writeStore(key, value) {
        try {
            window.localStorage.setItem(key, JSON.stringify(value));
            return true;
        } catch (error) {
            return false;
        }
    }

    function careerApiBase() {
        var base = window.VTF_API_BASE_URL || '';
        if (!base && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
            base = window.location.protocol + '//' + window.location.hostname + ':3000';
        } else if (!base) {
            base = window.location.origin;
        }
        return base.replace(/\/$/, '');
    }

    function careerApiRequest(path, payload) {
        return fetch(careerApiBase() + path, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-VTF-CSRF': '1'
            },
            credentials: 'include',
            body: JSON.stringify(payload)
        }).then(async function (response) {
            var result = await response.json().catch(function () { return {}; });
            if (!response.ok) throw Object.assign(new Error(result.error || 'The careers service could not complete the request.'), { status: response.status });
            return result;
        });
    }

    function formatDate(value) {
        if (!value) return '';
        var date = new Date(value + (String(value).length === 10 ? 'T00:00:00' : ''));
        return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    }

    function isInternship(job) {
        return /\bintern(?:ship|s|ships)?\b/i.test(JSON.stringify(job));
    }

    function isOpen(job) {
        if (!job || job.status !== 'Published' || isInternship(job)) return false;
        if (!job.deadline) return true;
        var deadline = new Date(job.deadline + 'T23:59:59');
        return !Number.isNaN(deadline.getTime()) && deadline >= new Date();
    }

    function isFullTime(job) {
        return String(job && job.employmentType || '').toLowerCase() === 'full-time';
    }

    function loadJobs() {
        allJobs = data.loadJobs();
        publicJobs = allJobs.filter(function (job) { return isOpen(job) && isFullTime(job); });
    }

    function departmentBucket(name) {
        var value = String(name || '').toLowerCase();
        if (value.indexOf('estimation') !== -1 || value.indexOf('billing') !== -1 || value.indexOf('quantity') !== -1 || value.indexOf('survey') !== -1) return 'Estimation & Billing';
        if (value.indexOf('planning') !== -1 || value.indexOf('design') !== -1 || value.indexOf('cad') !== -1 || value.indexOf('bim') !== -1 || value.indexOf('revit') !== -1 || value.indexOf('architecture') !== -1) return 'Planning & Design';
        if (value.indexOf('construction') !== -1 || value.indexOf('site') !== -1 || value.indexOf('coordinator') !== -1 || value.indexOf('supervisor') !== -1) return 'Construction';
        return 'Civil Engineering';
    }

    function qualificationBucket(job) {
        var text = String((job && (job.qualification || job.title || '')) || '').toLowerCase();
        if (text.indexOf('diploma') !== -1 || text.indexOf('draft') !== -1 || text.indexOf('surveyor') !== -1 || text.indexOf('assistant') !== -1) return 'Diploma';
        if (text.indexOf('b.tech') !== -1 || text.indexOf('btech') !== -1) return 'B.Tech';
        return 'BE';
    }

    function experienceText(job) {
        if (Number(job.maxExperience) === 0 || job.experienceLevel === 'Fresher') return 'Fresher';
        return '2+ Years';
    }

    function matchesExperience(job, selected) {
        if (!selected) return true;
        if (selected === 'Fresher') return job.experienceLevel === 'Fresher';
        if (selected === '2+') return job.experienceLevel !== 'Fresher' || (Number(job.minExperience) >= 2 || Number(job.maxExperience) >= 2);
        return true;
    }

    function sumVacancies(jobs) {
        return jobs.reduce(function (total, job) { return total + Math.max(0, Number(job.vacancies) || 1); }, 0);
    }

    function renderHome() {
        document.title = initialTitle;
        root.innerHTML =
            '<section class="career-hero"><div class="career-hero-backdrop" role="img" aria-label="Construction planning and execution"></div><div class="container"><div class="career-hero-content"><p class="career-eyebrow">CAREERS AT VISION TO FUTURE</p><h1>Build Your Career With Vision To Future</h1><p>Discover opportunities to develop your skills, contribute to real construction projects and grow your professional career with our team.</p><div class="career-hero-actions"><a class="btn btn-primary-custom" href="/careers/jobs">Explore Opportunities</a><a class="btn btn-outline-custom" href="/careers/jobs">View Open Positions</a></div></div></div></section>' +
            '<section class="section career-workplace" id="about-careers"><div class="container career-workplace-layout"><div class="career-workplace-copy"><p class="career-eyebrow">ABOUT OUR CAREERS</p><h2 class="section-title">Build your future in construction and engineering delivery</h2><p>Vision To Future works across civil engineering, building planning and design, construction execution, estimation and costing, structural planning, approvals and project coordination.</p><p>Our careers program is designed for fresher and experienced candidates from BE, B.Tech and Diploma backgrounds who want to grow through practical project exposure.</p></div><div class="career-workplace-photo"><img src="/assets/images/hero/slide-residential.jpg" alt="Construction professionals on site" loading="lazy"></div></div></section>' +
            '<section class="section career-why"><div class="container"><div class="section-head"><span class="section-eyebrow">WHY JOIN US</span><h2 class="section-title">Build a long-term career in construction and engineering</h2></div><div class="career-why-list">' +
            feature('Practical project experience', 'Contribute to active residential and commercial construction projects.') +
            feature('Professional development', 'Work with mentors and learn structured project delivery practices.') +
            feature('Technical skill development', 'Improve planning, execution, estimation and documentation skills.') +
            feature('Team collaboration', 'Collaborate with civil, design, planning and construction teams.') +
            feature('Career growth opportunities', 'Progress through responsibility-based roles and project outcomes.') +
            feature('Engineering exposure', 'Gain broad exposure to engineering and construction coordination.') +
            '</div></div></section>' +
            '<section class="section career-departments"><div class="container"><div class="section-head"><span class="section-eyebrow">CAREER OPPORTUNITIES</span><h2 class="section-title">Explore Career Opportunities</h2><p class="section-subtitle">Civil Engineering, Planning &amp; Design, Construction, and Estimation &amp; Billing opportunities.</p></div><div class="career-department-grid">' +
            departmentGroups.map(departmentCard).join('') +
            '</div></div></section>' +
            '<section class="career-cta"><div class="container"><p class="career-eyebrow">RECRUITMENT CTA</p><h2>Take the Next Step in Your Career</h2><p>Explore current openings and apply for roles aligned with your profile.</p><a class="btn btn-outline-custom" href="/careers/jobs">Explore Current Openings</a></div></section><div id="careerModalRoot"></div>';

        loadJobs();
        var params = new URLSearchParams(window.location.search);
        var apply = params.get('apply');
        if (apply) openApplication(apply === 'general' ? null : publicJobs.find(function (job) { return job.slug === apply; }));
        prepareAnimations(root);
    }

    function renderJobs() {
        document.title = 'Job Openings | Vision To Future Careers';
        root.innerHTML =
            '<section class="career-page-banner"><div class="container"><p class="career-eyebrow">CAREERS AT VISION TO FUTURE</p><h1>Job Openings</h1><p>Explore opportunities to build your career with our team.</p></div></section>' +
            '<section class="section career-opportunities" id="opportunities"><div class="container"><div class="career-jobs-heading"><div><p class="section-eyebrow">LATEST JOB OPENINGS</p><h2 class="section-title">Explore Career Opportunities</h2><p class="section-subtitle">Find the right opportunity to build your future with Vision To Future.</p></div><span class="career-vacancy-total"><strong id="careerVacancyTotal">0</strong><small>open vacancies</small></span></div><div class="career-listing-layout"><div class="career-filter-shade" data-filter-close hidden></div><aside class="career-filter-sidebar" id="careerFilterSidebar" aria-label="Job filters"><div class="career-filter-head"><h3>Filters</h3><button type="button" data-filter-close aria-label="Close filters">' + icon('close') + '</button></div><div class="career-filter-selects"><label for="careerDepartment">Department</label><select id="careerDepartment"><option value="">All departments</option><option value="Civil Engineering">Civil Engineering</option><option value="Planning & Design">Planning &amp; Design</option><option value="Construction">Construction</option><option value="Estimation & Billing">Estimation &amp; Billing</option></select><label for="careerQualification">Qualification</label><select id="careerQualification"><option value="">All qualifications</option><option value="BE">BE</option><option value="B.Tech">B.Tech</option><option value="Diploma">Diploma</option></select><label for="careerExperience">Experience</label><select id="careerExperience"><option value="">All experience</option><option value="Fresher">Fresher</option><option value="2+">2+ Years</option></select><label for="careerEmploymentType">Employment Type</label><select id="careerEmploymentType"><option value="Full-time">Full-time</option></select></div><button type="button" class="career-clear-sidebar" data-clear-filters>Clear all filters</button></aside><div class="career-listing-content"><div class="career-listing-toolbar"><button type="button" class="career-mobile-filter-trigger" data-filter-open>Filters</button><label class="career-search-field"><span class="sr-only">Search jobs by title, department, job ID or skills</span><input id="careerSearch" type="search" placeholder="Search by title, department, Job ID or skills" autocomplete="off"></label></div><p class="career-results-count" id="careerResultsCount" aria-live="polite"></p><div id="careerJobGrid" class="career-job-grid"></div><div id="careerEmpty" class="career-empty" hidden><h3>No matching opportunities</h3><p>Try updating your search or filters to find available roles.</p><button class="btn btn-outline-custom" type="button" data-clear-filters>Clear filters</button></div><div id="careerNoVacancies" class="career-empty career-no-vacancies" hidden><h3>No open vacancies right now</h3><p>Please check back again for upcoming opportunities.</p></div><button type="button" id="careerLoadMore" class="career-load-more" hidden>View All Jobs</button></div></div></div></section>' +
            '<div id="careerModalRoot"></div>';

        loadJobs();
        document.getElementById('careerVacancyTotal').textContent = sumVacancies(publicJobs);
        var params = new URLSearchParams(window.location.search);
        var department = params.get('department');
        var departmentField = document.getElementById('careerDepartment');
        if (department && Array.prototype.some.call(departmentField.options, function (option) { return option.value === department; })) {
            departmentField.value = department;
        }
        if (params.get('experience') === 'Fresher' || params.get('experience') === 'Experienced') {
            document.getElementById('careerExperience').value = params.get('experience') === 'Experienced' ? '2+' : 'Fresher';
        }
        bindJobs();
        applyFilters();
        var apply = params.get('apply');
        if (apply) openApplication(apply === 'general' ? null : publicJobs.find(function (job) { return job.slug === apply; }));
        prepareAnimations(root);
    }

    function feature(title, copy) {
        return '<article class="career-feature"><h3>' + title + '</h3><p>' + copy + '</p></article>';
    }

    function departmentCard(item) {
        return '<article class="career-department-card"><div class="career-department-body"><h3>' + escapeHTML(item.name) + '</h3><p>' + escapeHTML(item.description) + '</p><small>' + escapeHTML(item.positions) + '</small><a class="career-department-link" href="/careers/jobs?department=' + encodeURIComponent(item.name) + '">Explore Opportunities</a></div></article>';
    }

    function jobCard(job) {
        return '<article class="career-job-card"><div class="career-job-content"><h3>' + escapeHTML(job.title) + '</h3><p class="career-dept">' + escapeHTML(departmentBucket(job.department)) + '</p><p class="career-job-description">' + escapeHTML(job.description) + '</p><div class="career-job-meta"><span><strong>Qualification:</strong> ' + escapeHTML(qualificationBucket(job)) + '</span><span><strong>Experience:</strong> ' + escapeHTML(experienceText(job)) + '</span><span><strong>Employment:</strong> ' + escapeHTML(job.employmentType) + '</span></div></div><div class="career-job-card-foot"><a class="career-text-link" href="/careers/' + encodeURIComponent(job.slug) + '">View Details</a><button type="button" class="career-card-apply" data-open-application="' + escapeHTML(job.slug) + '">Apply Now</button></div></article>';
    }

    function bindJobs() {
        var filterForm = document.getElementById('careerFilterSidebar');
        filterForm.addEventListener('change', applyFilters);
        document.getElementById('careerSearch').addEventListener('input', applyFilters);
        document.getElementById('careerLoadMore').addEventListener('click', function () {
            pageSize = Math.max(pageSize + PAGE_SIZE, publicJobs.length);
            applyFilters();
        });
        root.addEventListener('click', function (event) {
            if (event.target.closest('[data-clear-filters]')) {
                clearFilters();
                return;
            }
            if (event.target.closest('[data-filter-open]')) {
                openFilterDrawer();
                return;
            }
            if (event.target.closest('[data-filter-close]')) closeFilterDrawer();
            var apply = event.target.closest('[data-open-application]');
            if (apply) openApplication(apply.dataset.openApplication === 'general' ? null : publicJobs.find(function (job) { return job.slug === apply.dataset.openApplication; }));
        });
    }

    function bindGlobalApplyLink() {
        document.addEventListener('click', function (event) {
            var trigger = event.target.closest('.career-nav-cta');
            if (!trigger || !root || event.defaultPrevented || event.button !== 0 ||
                event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            openApplication(null);
        });
    }

    var pageSize = PAGE_SIZE;

    function applyFilters() {
        var query = document.getElementById('careerSearch').value.trim().toLowerCase();
        var department = document.getElementById('careerDepartment').value;
        var qualification = document.getElementById('careerQualification').value;
        var experience = document.getElementById('careerExperience').value;
        var type = document.getElementById('careerEmploymentType').value;
        var filtered = publicJobs.filter(function (job) {
            var searchable = [job.title, job.department, job.description, job.location, job.jobId].concat(job.skills || []).join(' ').toLowerCase();
            return searchable.indexOf(query) !== -1 &&
                (!department || departmentBucket(job.department) === department) &&
                (!qualification || qualificationBucket(job) === qualification) &&
                matchesExperience(job, experience) &&
                (!type || job.employmentType === type);
        });

        filtered.sort(function (a, b) {
            return new Date(b.postedDate || 0) - new Date(a.postedDate || 0);
        });

        var shown = filtered.slice(0, pageSize);
        document.getElementById('careerJobGrid').innerHTML = shown.map(jobCard).join('');
        document.getElementById('careerResultsCount').textContent = filtered.length + (filtered.length === 1 ? ' opening' : ' openings') + ' · ' + sumVacancies(filtered) + ' total vacancies';
        document.getElementById('careerEmpty').hidden = !(publicJobs.length && !filtered.length);
        document.getElementById('careerNoVacancies').hidden = publicJobs.length !== 0;
        document.getElementById('careerJobGrid').hidden = !filtered.length;
        document.getElementById('careerLoadMore').hidden = filtered.length <= shown.length;
        document.getElementById('careerLoadMore').disabled = filtered.length <= shown.length;
        adaptStaticLinks();
        prepareAnimations(document.getElementById('careerJobGrid'));
    }

    function clearFilters() {
        document.getElementById('careerSearch').value = '';
        document.getElementById('careerDepartment').value = '';
        document.getElementById('careerQualification').value = '';
        document.getElementById('careerExperience').value = '';
        document.getElementById('careerEmploymentType').value = 'Full-time';
        pageSize = PAGE_SIZE;
        applyFilters();
    }

    function openFilterDrawer() {
        document.getElementById('careerFilterSidebar').classList.add('is-open');
        document.querySelector('.career-filter-shade').hidden = false;
        document.body.classList.add('career-drawer-open');
    }

    function closeFilterDrawer() {
        var sidebar = document.getElementById('careerFilterSidebar');
        if (!sidebar) return;
        sidebar.classList.remove('is-open');
        document.querySelector('.career-filter-shade').hidden = true;
        document.body.classList.remove('career-drawer-open');
    }

    function renderDetail(job) {
        document.title = job.title + ' Careers | Vision To Future';
        var related = publicJobs.filter(function (item) {
            return item.slug !== job.slug && departmentBucket(item.department) === departmentBucket(job.department);
        }).slice(0, 3);
        var closed = !isOpen(job);
        var detail = detailModel(job);
        var saved = isSavedJob(job.slug);
        root.innerHTML =
            '<section class="career-page-banner"><div class="container"><a href="/careers" class="career-back">' + icon('arrow') + ' Back to Careers</a><p class="career-eyebrow">CAREER OPPORTUNITY</p><h1>' + escapeHTML(job.title) + '</h1><p class="career-detail-head-meta"><span>' + escapeHTML(departmentBucket(job.department)) + '</span><span>' + escapeHTML(formatDate(job.postedDate)) + '</span><span>' + escapeHTML(closed ? 'Closed' : 'Open') + '</span><span>' + escapeHTML(job.employmentType) + '</span></p></div></section>' +
            '<section class="section career-detail-section"><div class="container"><div class="career-detail-layout"><article class="career-detail-main">' +
            detailSection('About the Role', '<p>' + escapeHTML(job.description) + '</p>', 'THE OPPORTUNITY') +
            detailListSection('Key Responsibilities', detail.responsibilities) +
            detailListSection('Educational Qualifications', detail.qualifications) +
            detailSkillsSection('Required Skills', detail.skills) +
            detailListSection('Experience Requirements', detail.experienceRequirements) +
            detailListSection('What We Are Looking For', detail.candidateProfile) +
            detailListSection('Benefits & Perks', detail.benefits) +
            detailReportingSection(detail.reporting) +
            recruitmentProcessSection() +
            applicationInformationSection(detail.applicationInfo) +
            recruitmentContactSection(detail.recruitmentEmail) +
            '</article><aside class="career-detail-aside"><p class="career-eyebrow">JOB SUMMARY</p><h2>Role Overview</h2><dl>' + detailSummary(job, detail, closed) + '</dl>' + (closed ? '<p class="career-closed-note">Applications are no longer being accepted for this position.</p>' : '<button type="button" class="btn btn-primary-custom w-100" data-open-application="' + escapeHTML(job.slug) + '">Apply Now ' + icon('arrow') + '</button>') + '</aside></div>' +
            (related.length ? '<section class="career-related"><div class="section-head"><span class="section-eyebrow">KEEP EXPLORING</span><h2 class="section-title">Similar Opportunities</h2></div><div class="career-job-grid">' + related.map(jobCard).join('') + '</div></section>' : '') +
            '</div></section><div id="careerModalRoot"></div>';
        root.onclick = function (event) {
            var apply = event.target.closest('[data-open-application]');
            if (apply) {
                var selected = publicJobs.find(function (item) { return item.slug === apply.dataset.openApplication; });
                if (selected) openApplication(selected);
                return;
            }
        };
        if (new URLSearchParams(window.location.search).has('apply') && !closed) openApplication(job);
        prepareAnimations(root);
    }

    function detailModel(job) {
        var qualificationList = listify(job.qualifications);
        if (!qualificationList.length && job.qualification) qualificationList = [job.qualification];
        var experienceRequirements = listify(job.experienceRequirements);
        if (!experienceRequirements.length) {
            experienceRequirements = job.experienceLevel === 'Fresher'
                ? ['Open to fresher candidates.', '0 to 2 years of relevant training or project exposure preferred.', 'Interest in construction and engineering workflows.']
                : [experienceText(job) + ' relevant industry experience.', 'Experience coordinating with project stakeholders.', 'Practical understanding of construction documentation and site workflows.'];
        }
        return {
            jobId: job.jobId || String(job.id || job.slug || '').toUpperCase(),
            responsibilities: listify(job.responsibilities),
            qualifications: qualificationList,
            skills: listify(job.skills),
            experienceRequirements: experienceRequirements,
            candidateProfile: listify(job.candidateProfile),
            benefits: listify(job.benefits),
            reporting: [
                ['Reporting To', job.reportingTo || ''],
                ['Work Location', job.location || ''],
                ['Work Mode', job.workMode || ''],
                ['Working Days', job.workingDays || ''],
                ['Working Schedule', job.workingSchedule || '']
            ].filter(function (item) { return item[1]; }),
            applicationInfo: listify(job.applicationInfo).length ? listify(job.applicationInfo) : [
                'Updated Resume / CV',
                'Educational qualification details',
                'Relevant experience details',
                'Portfolio or project information (if applicable)'
            ],
            recruitmentEmail: job.recruitmentEmail || 'admin@vfassociates.com'
        };
    }

    function listify(value) {
        if (!Array.isArray(value)) return [];
        return value.map(function (item) { return String(item || '').trim(); }).filter(Boolean);
    }

    function detailSection(title, bodyHtml, eyebrow) {
        return '<section>' + (eyebrow ? '<p class="career-eyebrow">' + escapeHTML(eyebrow) + '</p>' : '') + '<h2>' + escapeHTML(title) + '</h2>' + bodyHtml + '</section>';
    }

    function detailListSection(title, items) {
        if (!items.length) return '';
        return detailSection(title, '<ul>' + items.map(function (item) { return '<li>' + escapeHTML(item) + '</li>'; }).join('') + '</ul>');
    }

    function detailSkillsSection(title, items) {
        if (!items.length) return '';
        return detailSection(title, '<div class="career-skill-list">' + items.map(function (item) { return '<span>' + escapeHTML(item) + '</span>'; }).join('') + '</div>');
    }

    function detailReportingSection(rows) {
        if (!rows.length) return '';
        return detailSection('Reporting & Work Environment', '<ul>' + rows.map(function (row) { return '<li><strong>' + escapeHTML(row[0]) + ':</strong> ' + escapeHTML(row[1]) + '</li>'; }).join('') + '</ul>');
    }

    function recruitmentProcessSection() {
        var steps = ['Application Submission', 'Resume Screening', 'Interview', 'Final Selection', 'Offer Letter'];
        return detailSection('Recruitment Process', '<ol class="career-recruitment-steps">' + steps.map(function (item) { return '<li>' + escapeHTML(item) + '</li>'; }).join('') + '</ol>');
    }

    function applicationInformationSection(items) {
        if (!items.length) return '';
        return detailSection('Application Information', '<ul>' + items.map(function (item) { return '<li>' + escapeHTML(item) + '</li>'; }).join('') + '</ul><p class="career-detail-note">Please provide accurate and complete information to help our recruitment team review your profile effectively.</p>');
    }

    function recruitmentContactSection(email) {
        if (!email) return '';
        return detailSection('Recruitment Contact', '<p>For recruitment-related questions, contact <a href="mailto:' + encodeURIComponent(email) + '">' + escapeHTML(email) + '</a>.</p>');
    }

    function detailSummary(job, detail, closed) {
        var rows = [
            ['Location', job.location],
            ['Experience', experienceText(job)],
            ['Employment Type', job.employmentType],
            ['Department', departmentBucket(job.department)],
            ['Salary Range', job.salary],
            ['Application Deadline', formatDate(job.deadline)],
            ['Vacancy Status', closed ? 'Closed' : 'Open'],
            ['Work Mode', job.workMode],
            ['Qualification', (detail.qualifications[0] || '')],
            ['Number of Openings', String(job.vacancies || '')],
            ['Posted Date', formatDate(job.postedDate)]
        ].filter(function (row) { return row[1]; });
        return rows.map(function (row) {
            return '<div><dt>' + escapeHTML(row[0]) + '</dt><dd>' + escapeHTML(row[1]) + '</dd></div>';
        }).join('');
    }

    function setActionStatus(message) {
        var status = root.querySelector('.career-action-status');
        if (status) status.textContent = message;
    }

    function currentJobUrl(job) {
        if (window.location.pathname === '/careers.html') return window.location.origin + '/careers.html?job=' + encodeURIComponent(job.slug);
        return window.location.origin + '/careers/' + encodeURIComponent(job.slug);
    }

    function copyJobLink(job) {
        var link = currentJobUrl(job);
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(link).then(function () { setActionStatus('Job link copied.'); }, function () { setActionStatus('Could not copy link.'); });
            return;
        }
        var field = document.createElement('input');
        field.value = link;
        document.body.appendChild(field);
        field.select();
        try {
            document.execCommand('copy');
            setActionStatus('Job link copied.');
        } catch (error) {
            setActionStatus('Could not copy link.');
        }
        document.body.removeChild(field);
    }

    function isSavedJob(slug) {
        return savedJobs.indexOf(slug) !== -1;
    }

    function toggleSavedJob(slug) {
        if (isSavedJob(slug)) savedJobs = savedJobs.filter(function (item) { return item !== slug; });
        else savedJobs.push(slug);
        writeStore(SAVED_JOBS_KEY, savedJobs);
    }

    function downloadJobPdf(job, detail, closed) {
        if (!window.jspdf || !window.jspdf.jsPDF) return false;
        var doc = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4' });
        var pageWidth = doc.internal.pageSize.getWidth();
        var pageHeight = doc.internal.pageSize.getHeight();
        var x = 44;
        var y = 52;
        var width = pageWidth - (x * 2);

        function ensureSpace(lines) {
            if (y + (lines * 18) < pageHeight - 42) return;
            doc.addPage();
            y = 52;
        }
        function heading(text) {
            ensureSpace(2);
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(14);
            doc.text(text, x, y);
            y += 22;
        }
        function paragraph(text) {
            var lines = doc.splitTextToSize(text, width);
            ensureSpace(lines.length + 1);
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(11);
            doc.text(lines, x, y);
            y += (lines.length * 15) + 8;
        }
        function list(items) {
            items.forEach(function (item) { paragraph('\u2022 ' + item); });
        }

        heading('Vision To Future - Job Description');
        paragraph(job.title);
        paragraph('Job ID: ' + detail.jobId + ' | Location: ' + job.location + ' | Employment: ' + job.employmentType + ' | Status: ' + (closed ? 'Closed' : 'Open'));
        if (job.deadline) paragraph('Application Deadline: ' + formatDate(job.deadline));
        heading('About the Role');
        paragraph(job.description || '');
        if (detail.responsibilities.length) { heading('Key Responsibilities'); list(detail.responsibilities); }
        if (detail.qualifications.length) { heading('Educational Qualifications'); list(detail.qualifications); }
        if (detail.skills.length) { heading('Required Skills'); paragraph(detail.skills.join(', ')); }
        if (detail.experienceRequirements.length) { heading('Experience Requirements'); list(detail.experienceRequirements); }
        if (detail.benefits.length) { heading('Benefits & Perks'); list(detail.benefits); }
        heading('Job Summary');
        paragraph('Department: ' + departmentBucket(job.department));
        paragraph('Experience: ' + experienceText(job));
        if (job.salary) paragraph('Salary Range: ' + job.salary);
        if (job.vacancies) paragraph('Openings: ' + job.vacancies);
        doc.save((job.slug || 'job-description') + '.pdf');
        return true;
    }

    function renderNotFound() {
        document.title = 'Opportunity Unavailable | Vision To Future';
        root.innerHTML = '<section class="career-not-found"><div class="container"><span>' + icon('search') + '</span><p class="career-eyebrow">PAGE NOT FOUND</p><h1>This opportunity is unavailable</h1><p>The role may have closed or the link may be incorrect. Explore open career opportunities to find another match.</p><a class="btn btn-primary-custom" href="/careers">Back to Careers</a></div></section>';
        prepareAnimations(root);
    }

    function openApplication(job) {
        currentApplicationJob = job || null;
        selectedDocuments = { resume: null };
        activeStep = 1;
        var modalRoot = document.getElementById('careerModalRoot');
        if (!modalRoot) {
            modalRoot = document.createElement('div');
            modalRoot.id = 'careerModalRoot';
            root.appendChild(modalRoot);
        }
        modalRoot.innerHTML = [
            '<div class="career-modal-backdrop" role="presentation">',
            '<section class="career-application-modal career-wizard-modal" role="dialog" aria-modal="true" aria-labelledby="careerFormTitle">',
            '<button type="button" class="career-modal-close" data-close-application aria-label="Close application form">' + icon('close') + '</button>',
            '<div class="career-modal-heading"><p class="career-eyebrow">' + (job ? 'JOB APPLICATION' : 'GENERAL APPLICATION') + '</p><h2 id="careerFormTitle">' + (job ? 'Apply for ' + escapeHTML(job.title) : 'Submit Your Professional Profile') + '</h2><p>' + (job ? 'Complete each step to apply for this position.' : 'Share your resume for consideration for future opportunities.') + '</p></div>',
            '<div class="career-review-intro" hidden><p class="career-eyebrow">FINAL STEP</p><h2 id="careerReviewTitle">Review Your Application</h2><p>You\'re almost there! Please review your information carefully before submitting your application.</p></div>',
            '<ol class="career-wizard-progress" aria-label="Application steps"><li class="is-current" data-step-indicator="1"><span>1</span><small>Personal Information</small></li><li data-step-indicator="2"><span>2</span><small>Education &amp; Experience</small></li><li data-step-indicator="3"><span>3</span><small>Resume &amp; Documents</small></li><li data-step-indicator="4"><span>4</span><small>Review &amp; Submit</small></li></ol>',
            '<form id="careerApplicationForm" novalidate>',
            '<section class="career-wizard-step" data-step="1"><h3>Personal information</h3><p>Tell us how we can reach you.</p><div class="career-form-grid">',
            '<div class="career-field"><label for="appName">Full Name <span>*</span></label><input id="appName" name="name" required autocomplete="name" maxlength="100"><small class="career-error" data-error-for="appName"></small></div>',
            '<div class="career-field"><label for="appEmail">Email Address <span>*</span></label><input id="appEmail" name="email" type="email" required autocomplete="email" maxlength="160"><small class="career-error" data-error-for="appEmail"></small></div>',
            '<div class="career-field"><label for="appMobile">Mobile Number <span>*</span></label><input id="appMobile" name="mobile" type="tel" required autocomplete="tel" inputmode="tel" maxlength="18"><small class="career-error" data-error-for="appMobile"></small></div>',
            '<div class="career-field"><label for="appCity">City <span>*</span></label><input id="appCity" name="city" required autocomplete="address-level2" maxlength="100"><small class="career-error" data-error-for="appCity"></small></div>',
            '<div class="career-field"><label for="appState">State <span>*</span></label><input id="appState" name="state" required autocomplete="address-level1" maxlength="100"><small class="career-error" data-error-for="appState"></small></div>',
            '</div></section>',
            '<section class="career-wizard-step" data-step="2" hidden><h3>Education &amp; experience</h3><p>Help us understand your professional background.</p><div class="career-form-grid">',
            '<div class="career-field"><label for="appQualification">Qualification <span>*</span></label><select id="appQualification" name="qualification" required><option value="">Select qualification</option><option>BE</option><option>B.Tech</option><option>Diploma</option></select><small class="career-error" data-error-for="appQualification"></small></div>',
            '<div class="career-field"><label for="appInstitutionName">Institution Name <span>*</span></label><input id="appInstitutionName" name="institutionName" required maxlength="140"><small class="career-error" data-error-for="appInstitutionName"></small></div>',
            '<div class="career-field"><label for="appPassingYear">Year of Passing <span>*</span></label><input id="appPassingYear" name="passingYear" type="number" min="1950" max="2100" required><small class="career-error" data-error-for="appPassingYear"></small></div>',
            '<div class="career-field"><label for="appExperienceLevel">Fresher / Experienced <span>*</span></label><select id="appExperienceLevel" name="experienceLevel" required><option value="">Select experience level</option><option value="Fresher">Fresher</option><option value="Experienced">Experienced</option></select><small class="career-error" data-error-for="appExperienceLevel"></small></div>',
            '<div class="career-field" id="appYearsField" hidden><label for="appYears">Years of Experience <span>*</span></label><input id="appYears" name="years" type="number" min="1" max="60" step="1"><small class="career-error" data-error-for="appYears"></small></div>',
            '<div class="career-field" id="appPreviousCompanyField" hidden><label for="appPreviousCompany">Previous Company <span>*</span></label><input id="appPreviousCompany" name="previousCompany" maxlength="140"><small class="career-error" data-error-for="appPreviousCompany"></small></div>',
            '<div class="career-field career-field-full" id="appExperienceDetailsField" hidden><label for="appExperienceDetails">Relevant Experience Details <span>*</span></label><textarea id="appExperienceDetails" name="experienceDetails" rows="3" maxlength="1200"></textarea><small class="career-error" data-error-for="appExperienceDetails"></small></div>',
            '</div></section>',
            '<section class="career-wizard-step" data-step="3" hidden><h3>Resume &amp; documents</h3><p>Upload your resume.</p><div class="career-form-grid">',
            '<div class="career-field career-field-full"><label for="appResume">Upload Resume (PDF / DOC / DOCX) <span>*</span></label><input id="appResume" name="resume" type="file" accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" required><small class="career-field-help">Accepted formats: PDF, DOC, DOCX. Maximum file size 5 MB.</small><small class="career-error" data-error-for="appResume"></small><div class="career-file-preview" id="careerResumePreview" hidden></div></div>',
            '</div></section>',
            '<section class="career-wizard-step career-review-step" data-step="4" hidden><h3 class="sr-only">Review &amp; Submit</h3><div id="careerApplicationReview" class="career-review-sections"></div><div class="career-review-declaration"><h4>Declaration</h4><label class="career-consent"><input id="appConsent" name="consent" type="checkbox" required aria-describedby="appConsentError"><span>I confirm that the information provided in this application is accurate and complete to the best of my knowledge. <b>*</b></span></label><small id="appConsentError" class="career-error" data-error-for="appConsent"></small></div><aside class="career-review-next"><h4>What Happens Next?</h4><p>Our team will contact you once the resume screening process is complete. If you do not hear from our recruitment team, please send an email to us for an update on your application.</p></aside></section>',
            '<div class="career-wizard-error" id="careerWizardError" role="alert" hidden></div>',
            '<div class="career-form-actions"><button type="button" class="btn btn-outline-custom" data-wizard-prev hidden>Back</button><button type="button" class="btn btn-outline-custom" data-wizard-next>Continue</button><button type="submit" class="btn btn-primary-custom" data-wizard-submit hidden>Submit Application ' + icon('arrow') + '</button></div>',
            '</form></section></div>'
        ].join('');
        bindApplication(modalRoot);
        document.body.classList.add('career-modal-open');
        modalRoot.querySelector('#appName').focus({ preventScroll: true });
    }

    function fieldError(form, id, message) {
        var field = form.querySelector('#' + id);
        var error = form.querySelector('[data-error-for="' + id + '"]');
        if (field) field.setAttribute('aria-invalid', message ? 'true' : 'false');
        if (error) error.textContent = message || '';
    }

    function validateStep(form, step) {
        var invalid = [];
        function requireValue(id, label) {
            var field = form.querySelector('#' + id);
            var message = field.value.trim() ? '' : label + ' is required.';
            fieldError(form, id, message);
            if (message) invalid.push(field);
        }
        if (step === 1) {
            requireValue('appName', 'Full name');
            var email = form.querySelector('#appEmail');
            var emailMessage = !email.value.trim() ? 'Email address is required.' : (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim()) ? '' : 'Enter a valid email address.');
            fieldError(form, 'appEmail', emailMessage);
            if (emailMessage) invalid.push(email);
            var mobile = form.querySelector('#appMobile');
            var digits = mobile.value.replace(/\D/g, '').length;
            var mobileMessage = !mobile.value.trim() ? 'Mobile number is required.' : (!/^\+?[0-9\s().-]{8,18}$/.test(mobile.value.trim()) || digits < 8 || digits > 15 ? 'Enter a valid mobile number.' : '');
            fieldError(form, 'appMobile', mobileMessage);
            if (mobileMessage) invalid.push(mobile);
            requireValue('appCity', 'City');
            requireValue('appState', 'State');
        } else if (step === 2) {
            requireValue('appQualification', 'Qualification');
            requireValue('appInstitutionName', 'Institution name');
            var passingYear = form.querySelector('#appPassingYear');
            var currentYear = new Date().getFullYear() + 1;
            var yearValue = Number(passingYear.value);
            var yearMessage = !passingYear.value ? 'Year of passing is required.' : (!Number.isInteger(yearValue) || yearValue < 1950 || yearValue > currentYear ? 'Enter a valid passing year.' : '');
            fieldError(form, 'appPassingYear', yearMessage);
            if (yearMessage) invalid.push(passingYear);
            requireValue('appExperienceLevel', 'Experience level');
            var experience = form.querySelector('#appExperienceLevel').value;
            if (experience === 'Experienced') {
                var years = form.querySelector('#appYears');
                var amount = Number(years.value);
                var yearsMessage = years.value === '' || !Number.isInteger(amount) || amount < 1 || amount > 60 ? 'Enter a whole number from 1 to 60.' : '';
                fieldError(form, 'appYears', yearsMessage);
                if (yearsMessage) invalid.push(years);
                requireValue('appPreviousCompany', 'Previous company');
                requireValue('appExperienceDetails', 'Relevant experience details');
            }
        } else if (step === 3 && !selectedDocuments.resume) {
            fieldError(form, 'appResume', 'Please select your resume.');
            invalid.push(form.querySelector('#appResume'));
        }
        return invalid;
    }

    function updateWizard(modalRoot) {
        var form = modalRoot.querySelector('#careerApplicationForm');
        var progress = modalRoot.querySelector('.career-wizard-progress');
        activeStep = Math.max(1, Math.min(4, activeStep));
        var reviewing = activeStep === 4;
        var modal = modalRoot.querySelector('.career-wizard-modal');
        var wasReviewing = modal.classList.contains('is-review-step');
        modal.classList.toggle('is-review-step', reviewing);
        modal.setAttribute('aria-labelledby', reviewing ? 'careerReviewTitle' : 'careerFormTitle');
        modalRoot.querySelector('.career-modal-heading').hidden = reviewing;
        modalRoot.querySelector('.career-review-intro').hidden = !reviewing;
        if (progress) progress.style.setProperty('--wizard-progress', String((activeStep - 1) / 3));
        form.querySelectorAll('.career-wizard-step').forEach(function (panel) {
            panel.hidden = Number(panel.dataset.step) !== activeStep;
        });
        modalRoot.querySelectorAll('[data-step-indicator]').forEach(function (indicator) {
            var number = Number(indicator.dataset.stepIndicator);
            var isCurrent = number === activeStep;
            var isComplete = number < activeStep;
            var badge = indicator.querySelector('span');
            indicator.classList.toggle('is-current', isCurrent);
            indicator.classList.toggle('is-complete', isComplete);
            if (isCurrent) indicator.setAttribute('aria-current', 'step');
            else indicator.removeAttribute('aria-current');
            if (badge) {
                if (isComplete) {
                    badge.innerHTML = icon('check');
                } else {
                    badge.textContent = String(number);
                }
            }
        });
        modalRoot.querySelector('[data-wizard-prev]').hidden = activeStep === 1;
        modalRoot.querySelector('[data-wizard-next]').hidden = activeStep === 4;
        modalRoot.querySelector('[data-wizard-submit]').hidden = activeStep !== 4;
        modalRoot.querySelector('#careerWizardError').hidden = true;
        if (activeStep === 4) renderReview(form, currentApplicationJob);
        if (reviewing || wasReviewing) {
            modal.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
        }
        var heading = form.querySelector('.career-wizard-step:not([hidden]) h3');
        if (heading) {
            heading.setAttribute('tabindex', '-1');
            heading.focus({ preventScroll: true });
        }
    }

    function renderReview(form, job) {
        var value = function (name) { return form.elements[name] ? form.elements[name].value.trim() : ''; };
        var experience = value('experienceLevel');
        function fields(items) {
            return '<dl class="career-review-grid">' + items.map(function (item) {
                return '<div class="career-review-item"><dt>' + escapeHTML(item[0]) + '</dt><dd>' + escapeHTML(item[1] || 'Not provided') + '</dd></div>';
            }).join('') + '</dl>';
        }
        function sectionHeader(title, step, action) {
            return '<div class="career-review-head"><h4>' + title + '</h4><button type="button" data-edit-step="' + step + '">' + action + '</button></div>';
        }
        var jobExperience = 'Not provided';
        if (job && job.experienceLevel === 'Fresher') jobExperience = 'Fresher';
        else if (job && job.minExperience != null && job.maxExperience != null &&
            job.minExperience !== '' && job.maxExperience !== '' &&
            Number.isFinite(Number(job.minExperience)) && Number.isFinite(Number(job.maxExperience))) {
            var min = Number(job.minExperience);
            var max = Number(job.maxExperience);
            jobExperience = min === max ? min + ' years' : min + '–' + max + ' years';
        } else if (job && job.experienceLevel) jobExperience = job.experienceLevel;
        var qualification = job && (job.qualification || listify(job.qualifications).join(', '));
        var resume = selectedDocuments.resume;
        var resumeType = resume && resume.name.match(/\.(pdf|doc|docx)$/i);
        var documentContent = resume
            ? '<div class="career-review-document">' + icon('file') + '<div><span class="career-review-document-label">PRIMARY DOCUMENT · RESUME</span><strong>' + escapeHTML(resume.name) + '</strong><small>' + escapeHTML(resumeType ? resumeType[1].toUpperCase() : 'Document') + ' · ' + escapeHTML(fileSize(resume.size)) + '</small></div><span class="career-review-uploaded">Uploaded</span></div>'
            : '<p class="career-review-document-empty">No resume uploaded.</p>';
        var experienceFields = [['Candidate type', experience]];
        if (experience === 'Experienced') {
            experienceFields.push(['Years of experience', value('years')], ['Previous company', value('previousCompany')], ['Relevant experience details', value('experienceDetails')]);
        }
        form.querySelector('#careerApplicationReview').innerHTML =
            '<section class="career-review-job"><p class="career-review-kicker">APPLICATION FOR</p><h4>' + escapeHTML(job ? job.title : 'General Application') + '</h4>' +
            fields([['Department', job && job.department], ['Employment type', job && job.employmentType], ['Qualification', qualification], ['Experience', jobExperience]]) + '</section>' +
            '<section class="career-review-section">' + sectionHeader('Personal Information', 1, 'Edit Information') +
            fields([['Full name', value('name')], ['Email address', value('email')], ['Mobile number', value('mobile')], ['City', value('city')], ['State', value('state')]]) + '</section>' +
            '<section class="career-review-section">' + sectionHeader('Education &amp; Experience', 2, 'Edit Information') +
            '<div class="career-review-group"><h5>Education</h5>' + fields([['Qualification', value('qualification')], ['Institution name', value('institutionName')], ['Year of passing', value('passingYear')]]) + '</div>' +
            '<div class="career-review-group"><h5>Experience</h5>' + fields(experienceFields) + '</div></section>' +
            '<section class="career-review-section">' + sectionHeader('Resume &amp; Supporting Documents', 3, 'Manage Documents') + documentContent + '</section>';
    }

    function fileSize(bytes) {
        return bytes >= 1024 * 1024 ? (bytes / (1024 * 1024)).toFixed(2) + ' MB' : (bytes / 1024).toFixed(1) + ' KB';
    }

    function bindApplication(modalRoot) {
        var form = modalRoot.querySelector('#careerApplicationForm');
        var nextButton = form.querySelector('[data-wizard-next]');
        nextButton.classList.replace('btn-outline-custom', 'btn-primary-custom');
        nextButton.textContent = 'Next';
        var experience = form.querySelector('#appExperienceLevel');
        var yearsField = form.querySelector('#appYearsField');
        var previousCompanyField = form.querySelector('#appPreviousCompanyField');
        var experienceDetailsField = form.querySelector('#appExperienceDetailsField');
        var years = form.querySelector('#appYears');
        var previousCompany = form.querySelector('#appPreviousCompany');
        var experienceDetails = form.querySelector('#appExperienceDetails');

        experience.addEventListener('change', function () {
            var experienced = experience.value === 'Experienced';
            yearsField.hidden = !experienced;
            previousCompanyField.hidden = !experienced;
            experienceDetailsField.hidden = !experienced;
            years.required = experienced;
            previousCompany.required = experienced;
            experienceDetails.required = experienced;
            if (!experienced) {
                years.value = '0';
                previousCompany.value = '';
                experienceDetails.value = '';
                fieldError(form, 'appYears', '');
                fieldError(form, 'appPreviousCompany', '');
                fieldError(form, 'appExperienceDetails', '');
            } else if (years.value === '0') years.value = '';
        });

        function bindFileInput(fieldId, previewId, key, required, label) {
            var input = form.querySelector('#' + fieldId);
            var preview = form.querySelector('#' + previewId);
            input.addEventListener('change', async function () {
                var file = input.files && input.files.length ? input.files[0] : null;
                if (!file) {
                    selectedDocuments[key] = null;
                    preview.hidden = true;
                    preview.innerHTML = '';
                    fieldError(form, fieldId, required ? label + ' is required.' : '');
                    return;
                }
                if (!/\.(pdf|doc|docx)$/i.test(file.name)) {
                    input.value = '';
                    selectedDocuments[key] = null;
                    preview.hidden = true;
                    fieldError(form, fieldId, 'Choose a PDF, DOC, or DOCX file.');
                    return;
                }
                if (file.size > MAX_RESUME_BYTES) {
                    input.value = '';
                    selectedDocuments[key] = null;
                    preview.hidden = true;
                    fieldError(form, fieldId, 'The file must be 5 MB or smaller.');
                    return;
                }
                fieldError(form, fieldId, '');
                preview.hidden = false;
                preview.innerHTML = '<span>' + icon('file') + '<strong>' + escapeHTML(file.name) + '</strong><small>Preparing secure upload...</small></span>';
                var extension = /(\.pdf|\.doc|\.docx)$/i.exec(file.name);
                var mime = extension && extension[1].toLowerCase() === '.pdf' ? 'application/pdf'
                    : extension && extension[1].toLowerCase() === '.doc' ? 'application/msword'
                    : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
                try {
                    var prepared = await careerApiRequest('/api/career-applications', {
                        action: 'prepare',
                        category: key,
                        filename: file.name,
                        type: mime,
                        size: file.size
                    });
                    await new Promise(function (resolve, reject) {
                        var xhr = new XMLHttpRequest();
                        xhr.open('PUT', prepared.uploadUrl, true);
                        xhr.setRequestHeader('Content-Type', mime);
                        xhr.upload.onprogress = function (event) {
                            if (!event.lengthComputable) return;
                            var percent = Math.round((event.loaded / event.total) * 100);
                            preview.querySelector('small').textContent = 'Uploading securely... ' + percent + '%';
                        };
                        xhr.onload = function () {
                            if (xhr.status >= 200 && xhr.status < 300) resolve();
                            else reject(new Error('R2 upload failed. Check your connection and try again.'));
                        };
                        xhr.onerror = function () { reject(new Error('R2 upload failed. Check your connection and try again.')); };
                        xhr.send(file);
                    });
                    selectedDocuments[key] = {
                        name: file.name,
                        size: file.size,
                        type: mime,
                        uploadId: prepared.uploadId,
                        key: prepared.key,
                        originalName: prepared.originalName
                    };
                    preview.innerHTML = '<span>' + icon('file') + '<strong>' + escapeHTML(file.name) + '</strong><small>Uploaded · ' + fileSize(file.size) + '</small></span><div class="career-file-actions"><button type="button" data-trigger-file="' + fieldId + '">Replace</button><button type="button" data-remove-document="' + key + '" data-input-id="' + fieldId + '">Remove</button></div>';
                } catch (error) {
                    selectedDocuments[key] = null;
                    preview.hidden = false;
                    preview.innerHTML = '<span>' + icon('file') + '<strong>' + escapeHTML(file.name) + '</strong><small>Upload failed</small></span><button type="button" data-trigger-file="' + fieldId + '">Retry Upload</button>';
                    fieldError(form, fieldId, error.message || 'Document upload failed. Please retry.');
                }
            });
        }

        bindFileInput('appResume', 'careerResumePreview', 'resume', true, 'Resume');

        form.addEventListener('click', function (event) {
            var trigger = event.target.closest('[data-trigger-file]');
            if (trigger) {
                event.preventDefault();
                var triggerInput = form.querySelector('#' + trigger.dataset.triggerFile);
                if (triggerInput) triggerInput.click();
            }
        });

        function clearDocument(fieldId, key, previewId) {
            var input = form.querySelector('#' + fieldId);
            var preview = form.querySelector('#' + previewId);
            input.value = '';
            selectedDocuments[key] = null;
            preview.hidden = true;
            preview.innerHTML = '';
            if (key === 'resume') fieldError(form, fieldId, 'Resume is required.');
        }

        var previewMap = {
            resume: 'careerResumePreview'
        };

        modalRoot.onclick = function (event) {
            if (event.target.closest('[data-close-application]') || event.target.classList.contains('career-modal-backdrop')) {
                closeApplication();
                return;
            }
            var edit = event.target.closest('[data-edit-step]');
            if (edit) {
                activeStep = Number(edit.dataset.editStep);
                updateWizard(modalRoot);
                return;
            }
            var removeDoc = event.target.closest('[data-remove-document]');
            if (removeDoc) {
                var key = removeDoc.dataset.removeDocument;
                var inputId = removeDoc.dataset.inputId;
                clearDocument(inputId, key, previewMap[key]);
                form.querySelector('#' + inputId).focus();
                return;
            }
            if (event.target.closest('[data-wizard-next]')) {
                var invalid = validateStep(form, activeStep);
                if (invalid.length) {
                    invalid[0].focus();
                    return;
                }
                activeStep += 1;
                updateWizard(modalRoot);
                return;
            }
            if (event.target.closest('[data-wizard-prev]')) {
                activeStep -= 1;
                updateWizard(modalRoot);
                return;
            }
        };
        modalRoot.onkeydown = function (event) {
            if (event.key === 'Escape') closeApplication();
        };
        form.addEventListener('submit', async function (event) {
            event.preventDefault();
            var invalid = validateStep(form, 4);
            var consent = form.querySelector('#appConsent');
            fieldError(form, 'appConsent', consent.checked ? '' : 'Consent is required to submit your application.');
            if (!consent.checked) invalid.push(consent);
            if (invalid.length) {
                invalid[0].focus();
                return;
            }
            if (!selectedDocuments.resume) {
                activeStep = 3;
                updateWizard(modalRoot);
                fieldError(form, 'appResume', 'Please upload your resume before submitting.');
                form.querySelector('#appResume').focus();
                return;
            }

            var submitButton = form.querySelector('[data-wizard-submit]');
            if (submitButton.disabled) return;
            submitButton.disabled = true;
            submitButton.textContent = 'Submitting...';

            function documentReference(key) {
                var document = selectedDocuments[key];
                return document ? [{
                    uploadId: document.uploadId,
                    key: document.key,
                    category: key,
                    originalName: document.originalName,
                    type: document.type,
                    size: document.size
                }] : [];
            }

            var application = {
                personal: {
                    name: form.elements.name.value.trim(),
                    email: form.elements.email.value.trim(),
                    mobile: form.elements.mobile.value.trim(),
                    city: form.elements.city.value.trim(),
                    state: form.elements.state.value.trim()
                },
                education: {
                    qualification: form.elements.qualification.value,
                    institutionName: form.elements.institutionName.value.trim(),
                    passingYear: Number(form.elements.passingYear.value),
                    experienceLevel: form.elements.experienceLevel.value,
                    years: form.elements.experienceLevel.value === 'Fresher' ? 0 : Number(form.elements.years.value),
                    previousCompany: form.elements.experienceLevel.value === 'Fresher' ? '' : form.elements.previousCompany.value.trim(),
                    workExperience: form.elements.experienceLevel.value === 'Fresher' ? '' : form.elements.experienceDetails.value.trim()
                },
                documents: {
                    resume: documentReference('resume')
                },
                job: {
                    jobId: currentApplicationJob ? (currentApplicationJob.jobId || String(currentApplicationJob.id || '').toUpperCase()) : '',
                    title: currentApplicationJob ? currentApplicationJob.title : 'General Application',
                    department: currentApplicationJob ? departmentBucket(currentApplicationJob.department) : '',
                    employmentType: currentApplicationJob ? currentApplicationJob.employmentType : 'Full-time'
                },
                consent: true
            };

            try {
                var result = await careerApiRequest('/api/career-applications', { action: 'submit', application: application });
                var payload = {
                    id: result.reference,
                    name: application.personal.name,
                    position: application.job.title,
                    status: 'Submitted'
                };
                var year = new Date().getFullYear();
                var nextNumber = applicationState.reduce(function (highest, item) {
                    var match = String(item.id || '').match(/^VTF-CAREER-\d{4}-(\d+)$/);
                    return match ? Math.max(highest, Number(match[1])) : highest;
                }, 0) + 1;
                applicationState.unshift(Object.assign({ id: result.reference || ('VTF-CAREER-' + year + '-' + String(nextNumber).padStart(4, '0')) }, payload, { demo: false, appliedAt: new Date().toISOString() }));
                writeStore(APPLICATIONS_KEY, applicationState);
                showSuccess(modalRoot);
            } catch (error) {
                submitButton.disabled = false;
                submitButton.innerHTML = 'Submit Application ' + icon('arrow');
                var wizardError = form.querySelector('#careerWizardError');
                wizardError.textContent = error.message || 'The application could not be submitted. Please retry.';
                wizardError.hidden = false;
            }
        });
        updateWizard(modalRoot);
    }

    function showSuccess(modalRoot) {
        modalRoot.innerHTML = '<div class="career-modal-backdrop"><section class="career-success-modal" role="dialog" aria-modal="true" aria-labelledby="careerSuccessTitle"><button type="button" class="career-modal-close" data-close-application aria-label="Close success message">' + icon('close') + '</button><ol class="career-wizard-progress is-complete-all" style="--wizard-progress: 1" aria-label="Application steps completed"><li class="is-complete" data-step-indicator="1"><span>' + icon('check') + '</span><small>Personal Information</small></li><li class="is-complete" data-step-indicator="2"><span>' + icon('check') + '</span><small>Education &amp; Experience</small></li><li class="is-complete" data-step-indicator="3"><span>' + icon('check') + '</span><small>Resume &amp; Documents</small></li><li class="is-complete" data-step-indicator="4"><span>' + icon('check') + '</span><small>Review &amp; Submit</small></li></ol><span class="career-success-icon">' + icon('check') + '</span><p class="career-eyebrow">APPLICATION SUBMITTED</p><h2 id="careerSuccessTitle">Application Submitted Successfully!</h2><p>Thank you for applying to Vision To Future. Your application has been submitted successfully.</p><div class="career-recruitment-update"><h3>Recruitment Update</h3><p>Our team will contact you once the resume screening process is complete. If you do not hear from our recruitment team, please send an email to us for an update on your application.</p></div><div class="career-success-actions"><a class="btn btn-outline-custom" href="/careers">Back to Careers Home</a><a class="btn btn-primary-custom" href="/careers#opportunities">Explore More Opportunities</a></div></section></div>';
        var closeButton = modalRoot.querySelector('[data-close-application]');
        var jobsLink = modalRoot.querySelector('.career-success-actions a:last-child');
        if (jobsLink) jobsLink.href = '/careers/jobs';
        adaptStaticLinks();
        if (closeButton) closeButton.focus();
    }

    function closeApplication() {
        document.body.classList.remove('career-modal-open');
        var modal = document.getElementById('careerModalRoot');
        if (modal) modal.innerHTML = '';
        var params = new URLSearchParams(window.location.search);
        if (params.has('apply')) {
            params.delete('apply');
            window.history.replaceState({}, '', window.location.pathname + (params.toString() ? '?' + params.toString() : '') + window.location.hash);
        }
    }

    function adaptStaticLinks() {
        if (window.location.pathname !== '/careers.html') return;
        document.querySelectorAll('a[href^="/careers"]').forEach(function (link) {
            var url = new URL(link.href);
            if (url.pathname === '/careers') {
                url.pathname = '/careers.html';
            } else if (url.pathname === '/careers/jobs') {
                url.searchParams.set('view', 'jobs');
                url.pathname = '/careers.html';
            } else if (url.pathname.indexOf('/careers/') === 0) {
                url.searchParams.set('job', decodeURIComponent(url.pathname.slice('/careers/'.length)));
                url.pathname = '/careers.html';
            }
            link.href = url.pathname + url.search + url.hash;
        });
    }

    function renderRoute() {
        if (!root || !data) return;
        var pieces = window.location.pathname.replace(/\/+$/, '').split('/').filter(Boolean);
        var homeRoute = !pieces.length || (pieces.length === 1 && (pieces[0] === 'careers' || pieces[0] === 'careers.html'));
        var querySlug = homeRoute ? new URLSearchParams(window.location.search).get('job') : null;
        if (homeRoute && !querySlug && new URLSearchParams(window.location.search).get('view') !== 'jobs' &&
            (window.location.hash === '#opportunities' || new URLSearchParams(window.location.search).has('experience'))) {
            var oldParams = new URLSearchParams(window.location.search);
            var legacyJobUrl = window.location.pathname === '/careers.html' ? '/careers.html?view=jobs' : '/careers/jobs';
            var experience = oldParams.get('experience');
            if (experience) legacyJobUrl += (legacyJobUrl.indexOf('?') === -1 ? '?' : '&') + 'experience=' + encodeURIComponent(experience);
            window.location.replace(legacyJobUrl);
            return;
        }
        if ((homeRoute && new URLSearchParams(window.location.search).get('view') === 'jobs') ||
            (pieces.length === 2 && pieces[0] === 'careers' && pieces[1] === 'jobs')) {
            renderJobs();
            return;
        }
        if (homeRoute && !querySlug) {
            renderHome();
            return;
        }
        if (!homeRoute && (pieces.length !== 2 || pieces[0] !== 'careers')) {
            renderNotFound();
            return;
        }
        loadJobs();
        var slug;
        try {
            slug = querySlug || decodeURIComponent(pieces[1]);
        } catch (error) {
            renderNotFound();
            return;
        }
        var job = allJobs.find(function (item) { return item.slug === slug && !isInternship(item) && (item.status === 'Published' || item.status === 'Closed'); });
        if (job) renderDetail(job);
        else renderNotFound();
    }

    function setupPageTransition() {
        if (reduceMotion) return;
        document.body.classList.add('career-page-enter');
        window.requestAnimationFrame(function () {
            document.body.classList.add('career-page-entered');
        });
        document.addEventListener('click', function (event) {
            var link = event.target.closest('a[href]');
            if (!link || event.defaultPrevented) return;
            if (link.classList.contains('career-nav-cta')) return;
            if (link.dataset.openApplication) return;
            if (link.target && link.target !== '_self') return;
            if (link.hasAttribute('download')) return;
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
            var url = new URL(link.href, window.location.href);
            if (url.origin !== window.location.origin) return;
            if (url.pathname === window.location.pathname && url.search === window.location.search) return;
            if (url.hash && url.pathname === window.location.pathname) return;
            if (url.pathname.indexOf('/careers') !== 0 && url.pathname !== '/careers.html') return;
            event.preventDefault();
            document.body.classList.add('career-page-leave');
            window.setTimeout(function () { window.location.href = url.href; }, 260);
        });
    }

    function revealImmediately(element) {
        element.classList.remove('career-reveal-ready', 'career-image-ready');
        element.classList.add('career-revealed', 'career-image-loaded');
    }

    function prepareAnimations(scope) {
        if (!scope) return;
        var revealTargets = scope.querySelectorAll('.section, .career-page-banner, .career-detail-main > section, .career-detail-aside, .career-related, .career-job-card, .career-department-card, .career-feature');
        var images = scope.querySelectorAll('img');
        if (reduceMotion) {
            revealTargets.forEach(revealImmediately);
            images.forEach(function (image) { image.classList.add('career-image-loaded'); });
            return;
        }
        revealTargets.forEach(function (element) {
            if (element.classList.contains('career-revealed')) return;
            element.classList.add('career-reveal-ready');
            if (sectionObserver) sectionObserver.observe(element);
        });
        images.forEach(function (image) {
            if (image.dataset.careerImageAnim === '1') return;
            image.dataset.careerImageAnim = '1';
            image.classList.add('career-image-ready');
            var onLoaded = function () {
                image.classList.add('career-image-loaded');
                if (imageObserver) imageObserver.observe(image);
            };
            if (image.complete) onLoaded();
            else image.addEventListener('load', onLoaded, { once: true });
        });
    }

    function setupObservers() {
        if (reduceMotion || !('IntersectionObserver' in window)) return;
        sectionObserver = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (!entry.isIntersecting) return;
                entry.target.classList.add('career-revealed');
                sectionObserver.unobserve(entry.target);
            });
        }, { threshold: 0.14, rootMargin: '0px 0px -8% 0px' });
        imageObserver = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (!entry.isIntersecting) return;
                entry.target.classList.add('career-image-revealed');
                imageObserver.unobserve(entry.target);
            });
        }, { threshold: 0.14, rootMargin: '0px 0px -10% 0px' });
    }

    function start() {
        document.body.classList.add('careers-anim');
        setupObservers();
        setupPageTransition();
        bindGlobalApplyLink();
        renderRoute();
        prepareAnimations(root);
        if (root) adaptStaticLinks();
        if (window.location.hash === '#opportunities' || window.location.hash === '#about-careers' ||
            window.location.hash === '#career-contact') {
            var target = document.getElementById(window.location.hash.slice(1));
            if (target) window.requestAnimationFrame(function () { target.scrollIntoView(); });
        }
    }

    document.addEventListener('DOMContentLoaded', start);
})(window, document);
