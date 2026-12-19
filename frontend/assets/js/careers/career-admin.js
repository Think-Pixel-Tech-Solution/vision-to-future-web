(function (window, document) {
    'use strict';
    var jobsKey = 'vtf_career_jobs_v1';
    var applicationsKey = 'vtf_career_applications_v1';
    var interviewsKey = 'vtf_career_interviews_v1';
    var jobs = window.VTFCareerData.loadJobs();
    var applications = readStore(applicationsKey, window.VTFCareerData.applications);
    var interviews = readStore(interviewsKey, []);
    var activeSection = 'career-overview';
    var editingJobId = '';
    var editingInterviewId = '';
    var selectedApplicationId = '';
    var statuses = ['New', 'Shortlisted', 'Interview Scheduled', 'Selected', 'Rejected'];
    var employmentTypes = ['Full-time', 'Part-time', 'Contract', 'Temporary'];
    var sectionNames = {
        'career-overview': 'Career Overview', 'career-jobs': 'Job Listings', 'career-add-job': 'Add New Job',
        'career-applications': 'Applications', 'career-shortlisted': 'Shortlisted Candidates', 'career-interviews': 'Interview Management'
    };
    function readStore(key, fallback) {
        try {
            var raw = window.localStorage.getItem(key);
            return raw ? JSON.parse(raw) : JSON.parse(JSON.stringify(fallback));
        } catch (error) {
            return JSON.parse(JSON.stringify(fallback));
        }
    }
    function saveStore(key, value) {
        try {
            window.localStorage.setItem(key, JSON.stringify(value));
            return true;
        } catch (error) {
            setNotice('Could not save demo data in this browser. Check local storage availability.', 'error');
            return false;
        }
    }
    function escapeHTML(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, function (character) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character];
        });
    }
    function byId(id) { return document.getElementById(id); }
    function setNotice(message, type) {
        var notice = byId('adminNotice');
        if (!notice) return;
        notice.textContent = message;
        notice.className = 'admin-notice' + (type ? ' is-' + type : '');
    }
    function date(value) {
        if (!value) return '—';
        var item = new Date(value);
        return Number.isNaN(item.getTime()) ? '—' : item.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    }
    function addShellItems() {
        var nav = document.querySelector('.admin-nav');
        var main = document.querySelector('.admin-main');
        if (!nav || !main) return;
        var items = [
            ['career-overview', 'Career Overview', 'fa-bar-chart'],
            ['career-jobs', 'Job Listings', 'fa-briefcase'],
            ['career-add-job', 'Add New Job', 'fa-plus-circle'],
            ['career-applications', 'Applications', 'fa-file-text-o'],
            ['career-shortlisted', 'Shortlisted Candidates', 'fa-star-o'],
            ['career-interviews', 'Interview Management', 'fa-calendar']
        ];
        var group = document.createElement('div');
        group.className = 'career-admin-nav-group';
        group.innerHTML = '<p class="career-admin-nav-label">CAREER MANAGEMENT</p>' + items.map(function (item) {
            return '<button class="admin-nav-link career-admin-link" type="button" data-admin-section="' + item[0] + '"><i class="fa ' + item[2] + '" aria-hidden="true"></i> ' + item[1] + '</button>';
        }).join('');
        var backLink = nav.querySelector('.admin-nav-link-back');
        nav.insertBefore(group, backLink || null);
        var mount = document.createElement('div');
        mount.id = 'careerAdminMount';
        mount.innerHTML = '<section class="admin-section career-admin-section" id="admin-section-career-overview" hidden></section><section class="admin-section career-admin-section" id="admin-section-career-jobs" hidden></section><section class="admin-section career-admin-section" id="admin-section-career-add-job" hidden></section><section class="admin-section career-admin-section" id="admin-section-career-applications" hidden></section><section class="admin-section career-admin-section" id="admin-section-career-shortlisted" hidden></section><section class="admin-section career-admin-section" id="admin-section-career-interviews" hidden></section>';
        main.appendChild(mount);
        nav.addEventListener('click', function (event) {
            var link = event.target.closest('[data-admin-section^="career-"]');
            if (!link) return;
            event.preventDefault();
            showSection(link.dataset.adminSection);
        });
        renderAll();
    }
    function showSection(section) {
        activeSection = sectionNames[section] ? section : 'career-overview';
        document.querySelectorAll('.admin-section').forEach(function (item) { item.hidden = item.id !== 'admin-section-' + activeSection; });
        document.querySelectorAll('.career-admin-link').forEach(function (item) { item.classList.toggle('is-active', item.dataset.adminSection === activeSection); });
        if (byId('adminPageTitle')) byId('adminPageTitle').textContent = sectionNames[activeSection];
        if (byId('adminBreadcrumb')) byId('adminBreadcrumb').textContent = 'Admin / ' + sectionNames[activeSection];
        document.body.classList.remove('admin-sidebar-open');
        if (activeSection === 'career-overview') renderOverview();
        if (activeSection === 'career-jobs') renderJobs();
        if (activeSection === 'career-add-job') renderJobForm();
        if (activeSection === 'career-applications') renderApplications();
        if (activeSection === 'career-shortlisted') renderShortlisted();
        if (activeSection === 'career-interviews') renderInterviews();
    }
    function renderAll() {
        renderOverview();
        renderJobs();
        renderJobForm();
        renderApplications();
        renderShortlisted();
        renderInterviews();
    }
    function renderOverview() {
        var target = byId('admin-section-career-overview');
        if (!target) return;
        var published = jobs.filter(function (job) { return job.status === 'Published'; }).length;
        var fresh = applications.filter(function (app) { return app.status === 'New'; }).length;
        var shortlisted = applications.filter(function (app) { return app.status === 'Shortlisted'; }).length;
        var statusCounts = statuses.map(function (status) { return { name: status, count: applications.filter(function (app) { return app.status === status; }).length }; });
        var maxCount = Math.max.apply(null, statusCounts.map(function (item) { return item.count; }).concat([1]));
        target.innerHTML = '<div class="career-admin-head"><div><p class="career-admin-kicker">RECRUITMENT SNAPSHOT</p><h2>Career Overview</h2><p>All figures below use temporary browser data. Demo candidates are clearly marked.</p></div><span class="career-admin-demo"><i class="fa fa-info-circle" aria-hidden="true"></i> DEMO DATA</span></div><div class="career-admin-stats"><article><span><i class="fa fa-briefcase" aria-hidden="true"></i></span><strong>' + jobs.length + '</strong><h3>Total Job Listings</h3></article><article><span><i class="fa fa-check-circle-o" aria-hidden="true"></i></span><strong>' + published + '</strong><h3>Published Jobs</h3></article><article><span><i class="fa fa-file-text-o" aria-hidden="true"></i></span><strong>' + applications.length + '</strong><h3>Total Applications</h3></article><article><span><i class="fa fa-bell-o" aria-hidden="true"></i></span><strong>' + fresh + '</strong><h3>New Applications</h3></article><article><span><i class="fa fa-star-o" aria-hidden="true"></i></span><strong>' + shortlisted + '</strong><h3>Shortlisted Candidates</h3></article></div><div class="career-admin-card"><div class="career-admin-card-head"><div><p class="career-admin-kicker">APPLICATION ACTIVITY</p><h3>Applications by Status</h3></div><button type="button" class="btn btn-primary-custom btn-sm" data-career-jump="career-applications">Review Applications</button></div><div class="career-admin-bars">' + statusCounts.map(function (item) {
            return '<div class="career-admin-bar-row"><span>' + escapeHTML(item.name) + '</span><div><i style="width:' + Math.round(item.count / maxCount * 100) + '%"></i></div><strong>' + item.count + '</strong></div>';
        }).join('') + '</div><p class="career-admin-footnote">This chart reflects demo records and applications recorded in this browser only.</p></div><div class="career-admin-card career-admin-callout"><i class="fa fa-database" aria-hidden="true"></i><div><strong>Frontend demo workspace</strong><p>Changes to jobs, application statuses, notes and interviews are saved in this browser’s local storage and are not shared with a server.</p></div></div>';
        target.onclick = function (event) {
            var jump = event.target.closest('[data-career-jump]');
            if (jump) showSection(jump.dataset.careerJump);
        };
    }
    function renderJobs() {
        var target = byId('admin-section-career-jobs');
        if (!target) return;
        target.innerHTML = '<div class="career-admin-head"><div><p class="career-admin-kicker">OPPORTUNITIES</p><h2>Job Listings</h2><p>Manage the demo vacancies visible on the public careers page.</p></div><button type="button" class="btn btn-primary-custom" data-career-add-job><i class="fa fa-plus" aria-hidden="true"></i> Add New Job</button></div><div class="career-admin-card"><div class="career-admin-filters"><label>Search jobs<input id="careerAdminJobSearch" class="form-control" type="search" placeholder="Search title, department or location"></label><label>Filter by status<select id="careerAdminJobStatus" class="form-select"><option value="">All statuses</option><option>Draft</option><option>Published</option><option>Closed</option></select></label></div><div class="table-responsive"><table class="table admin-table align-middle mb-0 career-admin-table"><thead><tr><th>Job Title</th><th>Department</th><th>Experience</th><th>Type</th><th>Status</th><th>Actions</th></tr></thead><tbody id="careerAdminJobRows"></tbody></table></div><p id="careerAdminJobEmpty" class="career-admin-empty" hidden>No jobs match these filters.</p></div>';
        target.querySelector('#careerAdminJobSearch').addEventListener('input', filterJobs);
        target.querySelector('#careerAdminJobStatus').addEventListener('change', filterJobs);
        target.onclick = function (event) {
            if (event.target.closest('[data-career-add-job]')) {
                editingJobId = '';
                showSection('career-add-job');
                return;
            }
            onJobAction(event);
        };
        filterJobs();
    }
    function filterJobs() {
        var rows = byId('careerAdminJobRows');
        if (!rows) return;
        var query = (byId('careerAdminJobSearch').value || '').trim().toLowerCase();
        var status = byId('careerAdminJobStatus').value;
        var filtered = jobs.filter(function (job) {
            return (!status || job.status === status) && (job.title + ' ' + job.department + ' ' + job.location).toLowerCase().indexOf(query) !== -1;
        });
        rows.innerHTML = filtered.map(function (job) {
            return '<tr><td><strong>' + escapeHTML(job.title) + '</strong><small class="career-admin-subline">' + escapeHTML(job.location) + (job.demo ? ' · Demo' : '') + '</small></td><td>' + escapeHTML(job.department) + '</td><td>' + escapeHTML(job.experienceLevel) + ' · ' + (Number(job.minExperience) === Number(job.maxExperience) ? Number(job.minExperience) + '+' : Number(job.minExperience) + '–' + Number(job.maxExperience)) + ' yrs</td><td>' + escapeHTML(job.employmentType) + '</td><td><span class="career-admin-status career-status-' + escapeHTML(job.status.toLowerCase()) + '">' + escapeHTML(job.status) + '</span></td><td><div class="career-admin-actions"><button type="button" data-job-view="' + escapeHTML(job.id) + '">View</button><button type="button" data-job-edit="' + escapeHTML(job.id) + '">Edit</button><button type="button" data-job-toggle="' + escapeHTML(job.id) + '">' + (job.status === 'Published' ? 'Unpublish' : 'Publish') + '</button><button type="button" data-job-close="' + escapeHTML(job.id) + '">Close</button><button type="button" class="is-danger" data-job-delete="' + escapeHTML(job.id) + '">Delete</button></div></td></tr>';
        }).join('');
        byId('careerAdminJobEmpty').hidden = filtered.length !== 0;
    }
    function onJobAction(event) {
        var view = event.target.closest('[data-job-view]');
        var edit = event.target.closest('[data-job-edit]');
        var toggle = event.target.closest('[data-job-toggle]');
        var close = event.target.closest('[data-job-close]');
        var remove = event.target.closest('[data-job-delete]');
        if (view) {
            showJobDetails(view.dataset.jobView);
            return;
        }
        if (edit) {
            editingJobId = edit.dataset.jobEdit;
            showSection('career-add-job');
            return;
        }
        if (toggle) {
            var job = jobs.find(function (item) { return item.id === toggle.dataset.jobToggle; });
            if (!job) return;
            job.status = job.status === 'Published' ? 'Draft' : 'Published';
            persistJobs('Job status updated.');
        }
        if (close) {
            var closeJob = jobs.find(function (item) { return item.id === close.dataset.jobClose; });
            if (closeJob) { closeJob.status = 'Closed'; persistJobs('Job closed.'); }
        }
        if (remove) {
            var deleteJob = jobs.find(function (item) { return item.id === remove.dataset.jobDelete; });
            if (deleteJob && window.confirm('Delete "' + deleteJob.title + '" from the demo job listings?')) {
                jobs = jobs.filter(function (item) { return item.id !== deleteJob.id; });
                persistJobs('Job deleted.');
            }
        }
        function showJobDetails(id) {
            var job = jobs.find(function (item) { return item.id === id; });
            if (!job) return;
            var target = byId('admin-section-career-jobs');
            var previous = byId('careerJobDetailsModal');
            if (previous) previous.remove();
            var modal = document.createElement('div');
            modal.id = 'careerJobDetailsModal';
            modal.className = 'career-admin-modal-backdrop';
            modal.innerHTML = '<section class="career-admin-modal" role="dialog" aria-modal="true" aria-labelledby="careerJobDetailsTitle"><button class="career-admin-modal-close" type="button" data-job-details-close aria-label="Close job details"><i class="fa fa-times" aria-hidden="true"></i></button><p class="career-admin-kicker">JOB DETAILS' + (job.demo ? ' · DEMO VACANCY' : '') + '</p><h2 id="careerJobDetailsTitle">' + escapeHTML(job.title) + '</h2><span class="career-admin-status career-status-' + escapeHTML(job.status.toLowerCase()) + '">' + escapeHTML(job.status) + '</span><div class="career-candidate-detail-grid"><div><small>Department</small><strong>' + escapeHTML(job.department) + '</strong></div><div><small>Location</small><strong>' + escapeHTML(job.location) + '</strong></div><div><small>Experience</small><strong>' + escapeHTML(job.experienceLevel) + ' · ' + (Number(job.minExperience) === Number(job.maxExperience) ? Number(job.minExperience) + '+' : Number(job.minExperience) + '\u2013' + Number(job.maxExperience)) + ' years</strong></div><div><small>Employment Type</small><strong>' + escapeHTML(job.employmentType) + '</strong></div><div><small>Qualifications</small><strong>' + escapeHTML(job.qualification || 'Not specified') + '</strong></div><div><small>Deadline</small><strong>' + escapeHTML(date(job.deadline)) + '</strong></div><div class="career-candidate-wide"><small>Description</small><p>' + escapeHTML(job.description) + '</p></div><div class="career-candidate-wide"><small>Responsibilities</small><p>' + escapeHTML((job.responsibilities || []).join('\\n')) + '</p></div><div class="career-candidate-wide"><small>Required Skills</small><p>' + escapeHTML((job.skills || []).join(' · ')) + '</p></div></div></section>';
            target.appendChild(modal);
            modal.querySelector('[data-job-details-close]').focus();
            modal.onclick = function (event) {
                if (event.target.closest('[data-job-details-close]') || event.target === modal) modal.remove();
            };
            modal.onkeydown = function (event) {
                if (event.key === 'Escape') modal.remove();
            };
        }
    }
    function persistJobs(message) {
        if (!saveStore(jobsKey, jobs)) return;
        renderJobs(); renderOverview();
        setNotice(message, 'success');
    }
    function renderJobForm() {
        var target = byId('admin-section-career-add-job');
        if (!target) return;
        var job = jobs.find(function (item) { return item.id === editingJobId; }) || {};
        var types = employmentTypes.map(function (type) { return '<option' + (job.employmentType === type ? ' selected' : '') + '>' + type + '</option>'; }).join('');
        var statusesOptions = ['Draft', 'Published', 'Closed'].map(function (status) { return '<option' + ((job.status || 'Draft') === status ? ' selected' : '') + '>' + status + '</option>'; }).join('');
        target.innerHTML = '<div class="career-admin-head"><div><p class="career-admin-kicker">JOB SETUP</p><h2>' + (editingJobId ? 'Edit Job' : 'Add New Job') + '</h2><p>Job changes are saved in this browser and appear on the public demo careers page when published.</p></div><button type="button" class="btn btn-outline-custom" data-career-jump="career-jobs"><i class="fa fa-arrow-left" aria-hidden="true"></i> Job Listings</button></div><div class="career-admin-card"><form id="careerJobForm" class="career-admin-form"><input type="hidden" name="id" value="' + escapeHTML(job.id || '') + '"><div class="career-admin-form-grid"><label>Job Title<input class="form-control" name="title" required maxlength="120" value="' + escapeHTML(job.title || '') + '"></label><label>Job Slug<input class="form-control" name="slug" required maxlength="120" value="' + escapeHTML(job.slug || '') + '"></label><label>Department<input class="form-control" name="department" required maxlength="100" value="' + escapeHTML(job.department || '') + '"></label><label>Experience Level<select class="form-select" name="experienceLevel" required><option value="">Select</option><option' + (job.experienceLevel === 'Fresher' ? ' selected' : '') + '>Fresher</option><option' + (job.experienceLevel === 'Experienced' ? ' selected' : '') + '>Experienced</option></select></label><label>Minimum Experience (years)<input class="form-control" name="minExperience" type="number" min="0" max="60" required value="' + escapeHTML(job.minExperience == null ? '0' : job.minExperience) + '"></label><label>Maximum Experience (years)<input class="form-control" name="maxExperience" type="number" min="0" max="60" required value="' + escapeHTML(job.maxExperience == null ? '2' : job.maxExperience) + '"></label><label>Employment Type<select class="form-select" name="employmentType" required><option value="">Select type</option>' + types + '</select></label><label>Job Location<input class="form-control" name="location" required maxlength="120" value="' + escapeHTML(job.location || '') + '"></label><label>Required Qualifications<input class="form-control" name="qualification" maxlength="200" value="' + escapeHTML(job.qualification || '') + '"></label><label>Salary Range (optional)<input class="form-control" name="salary" maxlength="100" value="' + escapeHTML(job.salary || '') + '"></label><label>Application Deadline<input class="form-control" name="deadline" type="date" value="' + escapeHTML(job.deadline || '') + '"></label><label>Vacancy Count (optional)<input class="form-control" name="vacancies" type="number" min="1" max="1000" value="' + escapeHTML(job.vacancies || '') + '"></label><label class="career-admin-span">Job Description<textarea class="form-control" name="description" rows="3" required maxlength="1500">' + escapeHTML(job.description || '') + '</textarea></label><label class="career-admin-span">Responsibilities (one per line)<textarea class="form-control" name="responsibilities" rows="4" required>' + escapeHTML((job.responsibilities || []).join('\n')) + '</textarea></label><label class="career-admin-span">Required Skills (one per line)<textarea class="form-control" name="skills" rows="3" required>' + escapeHTML((job.skills || []).join('\n')) + '</textarea></label><label>Job Status<select class="form-select" name="status" required>' + statusesOptions + '</select></label></div><div class="career-admin-form-actions"><button class="btn btn-primary-custom" type="submit">' + (editingJobId ? 'Save Job Changes' : 'Create Job') + '</button><button class="btn btn-outline-custom" type="button" data-career-reset-form>Reset</button></div></form></div>';
        target.querySelector('#careerJobForm').addEventListener('submit', saveJobForm);
        target.onclick = function (event) {
            if (event.target.closest('[data-career-jump]')) showSection('career-jobs');
            if (event.target.closest('[data-career-reset-form]')) {
                editingJobId = '';
                renderJobForm();
            }
        };
    }
    function saveJobForm(event) {
        event.preventDefault();
        var form = event.currentTarget;
        var values = new FormData(form);
        var title = String(values.get('title') || '').trim();
        var slug = String(values.get('slug') || '').trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
        var min = Number(values.get('minExperience')), max = Number(values.get('maxExperience'));
        if (!title || !slug || !Number.isInteger(min) || !Number.isInteger(max) || max < min || employmentTypes.indexOf(values.get('employmentType')) === -1) {
            setNotice('Check the job title, slug, experience range and employment type.', 'error');
            return;
        }
        var id = String(values.get('id') || '') || 'job-' + Date.now().toString(36);
        var prior = jobs.find(function (item) { return item.id === id; });
        var record = {
            id: id, slug: slug, title: title, department: String(values.get('department')).trim(),
            employmentType: String(values.get('employmentType')), experienceLevel: String(values.get('experienceLevel')),
            minExperience: min, maxExperience: max, location: String(values.get('location')).trim(),
            qualification: String(values.get('qualification')).trim(), salary: String(values.get('salary')).trim(),
            deadline: String(values.get('deadline')), vacancies: Number(values.get('vacancies')) || null,
            description: String(values.get('description')).trim(),
            responsibilities: String(values.get('responsibilities')).split(/\r?\n/).map(function (line) { return line.trim(); }).filter(Boolean),
            skills: String(values.get('skills')).split(/\r?\n/).map(function (line) { return line.trim(); }).filter(Boolean),
            postedDate: prior ? prior.postedDate : new Date().toISOString().slice(0, 10),
            status: String(values.get('status')), demo: false
        };
        if (!record.department || !record.location || !record.responsibilities.length || !record.skills.length) {
            setNotice('Complete all required job details, responsibilities and skills.', 'error');
            return;
        }
        var sameSlug = jobs.find(function (item) { return item.slug === slug && item.id !== id; });
        if (sameSlug) {
            setNotice('That job slug is already in use. Choose a unique slug.', 'error');
            return;
        }
        if (prior) jobs = jobs.map(function (item) { return item.id === id ? record : item; });
        else jobs.unshift(record);
        if (!saveStore(jobsKey, jobs)) return;
        editingJobId = '';
        renderJobs(); renderOverview(); showSection('career-jobs');
        setNotice(prior ? 'Job updated.' : 'Job created.', 'success');
    }
    function appRow(app) {
        return '<tr><td><strong>' + escapeHTML(app.id) + '</strong>' + (app.demo ? '<small class="career-admin-subline">Demo candidate</small>' : '') + '</td><td>' + escapeHTML(app.name) + '</td><td>' + escapeHTML(app.position || 'General Application') + '</td><td><a href="mailto:' + escapeHTML(app.email) + '">' + escapeHTML(app.email) + '</a></td><td>' + escapeHTML(app.mobile) + '</td><td>' + escapeHTML(app.experienceLevel) + (app.experienceLevel === 'Experienced' ? ' · ' + Number(app.years) + ' yrs' : '') + '</td><td>' + escapeHTML(date(app.appliedAt)) + '</td><td><select class="form-select career-inline-status" data-app-status="' + escapeHTML(app.id) + '" aria-label="Update status for ' + escapeHTML(app.name) + '">' + statuses.map(function (status) { return '<option' + (app.status === status ? ' selected' : '') + '>' + status + '</option>'; }).join('') + '</select></td><td><button type="button" class="career-view-button" data-app-view="' + escapeHTML(app.id) + '">View</button></td></tr>';
    }
    function renderApplications() {
        var target = byId('admin-section-career-applications');
        if (!target) return;
        var positions = Array.from(new Set(applications.map(function (app) { return app.position || 'General Application'; })));
        target.innerHTML = '<div class="career-admin-head"><div><p class="career-admin-kicker">CANDIDATE PIPELINE</p><h2>Applications</h2><p>Candidate records are demo data or submissions made in this browser only.</p></div><span class="career-admin-demo">DEMO DATA</span></div><div class="career-admin-card"><div class="career-admin-filters career-admin-app-filters"><label>Search candidates<input id="careerAppSearch" class="form-control" type="search" placeholder="Name, reference, email or mobile"></label><label>Position<select id="careerAppPosition" class="form-select"><option value="">All positions</option>' + positions.map(function (item) { return '<option>' + escapeHTML(item) + '</option>'; }).join('') + '</select></label><label>Experience<select id="careerAppExperience" class="form-select"><option value="">All experience</option><option>Fresher</option><option>Experienced</option></select></label><label>Status<select id="careerAppStatus" class="form-select"><option value="">All statuses</option>' + statuses.map(function (item) { return '<option>' + escapeHTML(item) + '</option>'; }).join('') + '</select></label></div><div class="table-responsive"><table class="table admin-table align-middle mb-0 career-admin-table career-app-table"><thead><tr><th>Application ID</th><th>Candidate</th><th>Applied Position</th><th>Email</th><th>Mobile</th><th>Experience</th><th>Applied Date</th><th>Status</th><th>Actions</th></tr></thead><tbody id="careerAdminAppRows"></tbody></table></div><p id="careerAdminAppEmpty" class="career-admin-empty" hidden>No candidate applications match these filters.</p></div><div id="careerCandidateModal"></div>';
        ['careerAppSearch', 'careerAppPosition', 'careerAppExperience', 'careerAppStatus'].forEach(function (id) {
            target.querySelector('#' + id).addEventListener(id === 'careerAppSearch' ? 'input' : 'change', renderApplicationRows);
        });
        target.querySelector('#careerAdminAppRows').addEventListener('change', updateApplicationStatus);
        target.querySelector('#careerAdminAppRows').addEventListener('click', function (event) {
            var view = event.target.closest('[data-app-view]');
            if (view) openCandidate(view.dataset.appView);
        });
        renderApplicationRows();
    }
    function renderApplicationRows() {
        var target = byId('careerAdminAppRows');
        if (!target) return;
        var query = byId('careerAppSearch').value.trim().toLowerCase();
        var position = byId('careerAppPosition').value;
        var experience = byId('careerAppExperience').value;
        var status = byId('careerAppStatus').value;
        var filtered = applications.filter(function (app) {
            var searchable = [app.id, app.name, app.email, app.mobile, app.position].join(' ').toLowerCase();
            return searchable.indexOf(query) !== -1 && (!position || (app.position || 'General Application') === position) && (!experience || app.experienceLevel === experience) && (!status || app.status === status);
        });
        target.innerHTML = filtered.map(appRow).join('');
        byId('careerAdminAppEmpty').hidden = filtered.length !== 0;
    }
    function updateApplicationStatus(event) {
        var select = event.target.closest('[data-app-status]');
        if (!select) return;
        var app = applications.find(function (item) { return item.id === select.dataset.appStatus; });
        if (!app || statuses.indexOf(select.value) === -1) return;
        app.status = select.value;
        if (!saveStore(applicationsKey, applications)) return;
        renderApplicationRows(); renderOverview(); renderShortlisted();
        setNotice('Application status updated.', 'success');
    }
    function renderShortlisted() {
        var target = byId('admin-section-career-shortlisted');
        if (!target) return;
        var shortlist = applications.filter(function (app) { return app.status === 'Shortlisted'; });
        target.innerHTML = '<div class="career-admin-head"><div><p class="career-admin-kicker">CANDIDATE PIPELINE</p><h2>Shortlisted Candidates</h2><p>Shortlisted demo candidates and browser-submitted applications.</p></div><span class="career-admin-demo">DEMO DATA</span></div><div class="career-admin-card"><div class="table-responsive"><table class="table admin-table align-middle mb-0 career-admin-table"><thead><tr><th>Candidate</th><th>Position</th><th>Experience</th><th>Email</th><th>Applied Date</th><th>Actions</th></tr></thead><tbody>' + shortlist.map(function (app) {
            return '<tr><td>' + escapeHTML(app.name) + (app.demo ? '<small class="career-admin-subline">Demo candidate</small>' : '') + '</td><td>' + escapeHTML(app.position || 'General Application') + '</td><td>' + escapeHTML(app.experienceLevel) + (app.experienceLevel === 'Experienced' ? ' · ' + Number(app.years) + ' yrs' : '') + '</td><td>' + escapeHTML(app.email) + '</td><td>' + escapeHTML(date(app.appliedAt)) + '</td><td><button type="button" class="career-view-button" data-shortlist-view="' + escapeHTML(app.id) + '">View Candidate</button></td></tr>';
        }).join('') + '</tbody></table></div>' + (!shortlist.length ? '<div class="career-admin-empty">No candidates have been shortlisted yet. Update an application status to get started.</div>' : '') + '</div><div id="careerShortlistModal"></div>';
        target.onclick = function (event) {
            var view = event.target.closest('[data-shortlist-view]');
            if (view) openCandidate(view.dataset.shortlistView, 'careerShortlistModal');
        };
    }
    function openCandidate(id, modalId) {
        var app = applications.find(function (item) { return item.id === id; });
        if (!app) return;
        selectedApplicationId = id;
        var target = byId(modalId || 'careerCandidateModal');
        if (!target) return;
        target.innerHTML = '<div class="career-admin-modal-backdrop" data-candidate-backdrop><section class="career-admin-modal" role="dialog" aria-modal="true" aria-labelledby="candidateTitle"><button class="career-admin-modal-close" type="button" data-candidate-close aria-label="Close candidate details"><i class="fa fa-times" aria-hidden="true"></i></button><p class="career-admin-kicker">APPLICATION DETAILS' + (app.demo ? ' · DEMO CANDIDATE' : '') + '</p><h2 id="candidateTitle">' + escapeHTML(app.name) + '</h2><span class="career-admin-status career-status-' + escapeHTML(app.status.toLowerCase().replace(/\s+/g, '-')) + '">' + escapeHTML(app.status) + '</span><div class="career-candidate-detail-grid"><div><small>Email</small><strong>' + escapeHTML(app.email) + '</strong></div><div><small>Mobile</small><strong>' + escapeHTML(app.mobile) + '</strong></div><div><small>Qualification</small><strong>' + escapeHTML(app.qualification || 'Not provided') + '</strong></div><div><small>Specialization</small><strong>' + escapeHTML(app.specialization || 'Not provided') + '</strong></div><div><small>Experience</small><strong>' + escapeHTML(app.experienceLevel) + (app.experienceLevel === 'Experienced' ? ' · ' + Number(app.years) + ' years' : ' · 0 years') + '</strong></div>' + (app.experienceLevel === 'Experienced' ? '<div class="career-candidate-wide"><small>Professional Experience</small><p>' + escapeHTML(app.workExperience || 'Not provided') + '</p></div>' : '') + '<div><small>Current Location</small><strong>' + escapeHTML(app.location || 'Not provided') + '</strong></div><div><small>Applied Position</small><strong>' + escapeHTML(app.position || 'General Application') + '</strong></div><div><small>Expected Salary</small><strong>' + escapeHTML(app.salary || 'Not provided') + '</strong></div><div><small>Resume</small><strong>' + escapeHTML(app.resumeName || 'Not provided') + '</strong><small>' + (app.resumeSize ? (Number(app.resumeSize) / 1024).toFixed(1) + ' KB · Metadata only; no sample file available for download.' : 'No sample file available.') + '</small></div><div><small>Application Date</small><strong>' + escapeHTML(date(app.appliedAt)) + '</strong></div><div class="career-candidate-wide"><small>Cover Letter</small><p>' + escapeHTML(app.coverLetter || 'No cover letter provided.') + '</p></div><div class="career-candidate-wide"><small>Application Reference</small><strong>' + escapeHTML(app.id) + '</strong></div><label class="career-candidate-wide">Internal Admin Notes<textarea class="form-control" id="candidateNotes" rows="3">' + escapeHTML(app.notes || '') + '</textarea></label></div><div class="career-admin-form-actions"><button type="button" class="btn btn-outline-custom" data-candidate-action="Shortlisted">Shortlist</button><button type="button" class="btn btn-outline-custom" data-candidate-interview>Schedule Interview</button><button type="button" class="btn btn-outline-custom" data-candidate-action="Rejected">Reject</button><button type="button" class="btn btn-primary-custom" data-candidate-action="Selected">Mark as Selected</button><button type="button" class="btn btn-outline-custom" data-save-notes>Save Notes</button></div></section></div>';
        target.onclick = function (event) {
            if (event.target.closest('[data-candidate-close]') || event.target.hasAttribute('data-candidate-backdrop')) target.innerHTML = '';
            var action = event.target.closest('[data-candidate-action]');
            if (action) {
                var current = applications.find(function (item) { return item.id === selectedApplicationId; });
                if (!current) return;
                current.status = action.dataset.candidateAction;
                if (saveStore(applicationsKey, applications)) {
                    target.innerHTML = '';
                    renderAll();
                    setNotice('Candidate status updated to ' + current.status + '.', 'success');
                }
            }
            if (event.target.closest('[data-save-notes]')) {
                var currentApp = applications.find(function (item) { return item.id === selectedApplicationId; });
                if (!currentApp) return;
                currentApp.notes = byId('candidateNotes').value.trim();
                if (saveStore(applicationsKey, applications)) {
                    setNotice('Internal notes saved in this browser.', 'success');
                    openCandidate(currentApp.id, modalId);
                }
            }
            if (event.target.closest('[data-candidate-interview]')) {
                var candidate = applications.find(function (item) { return item.id === selectedApplicationId; });
                target.innerHTML = '';
                if (candidate) {
                    showSection('career-interviews');
                    setTimeout(function () {
                        var form = byId('careerInterviewForm');
                        if (form) {
                            form.elements.candidate.value = candidate.id;
                            form.elements.position.value = candidate.position || '';
                        }
                    }, 0);
                }
            }
        };
    }
    function renderInterviews() {
        var target = byId('admin-section-career-interviews');
        if (!target) return;
        var candidateOptions = applications.map(function (app) { return '<option value="' + escapeHTML(app.id) + '">' + escapeHTML(app.name) + ' — ' + escapeHTML(app.id) + '</option>'; }).join('');
        var interviewRows = interviews.map(function (item) {
            var candidate = applications.find(function (app) { return app.id === item.candidateId; });
            return '<tr><td>' + escapeHTML(candidate ? candidate.name : 'Candidate unavailable') + '</td><td>' + escapeHTML(item.position) + '</td><td>' + escapeHTML(date(item.date)) + ' · ' + escapeHTML(item.time) + '</td><td>' + escapeHTML(item.type) + '</td><td>' + escapeHTML(item.status) + '</td><td><button type="button" class="career-view-button" data-interview-edit="' + escapeHTML(item.id) + '">Edit</button> <button type="button" class="career-view-button is-danger" data-interview-delete="' + escapeHTML(item.id) + '">Delete</button></td></tr>';
        }).join('');
        var current = interviews.find(function (item) { return item.id === editingInterviewId; }) || {};
        target.innerHTML = '<div class="career-admin-head"><div><p class="career-admin-kicker">CONVERSATIONS</p><h2>Interview Management</h2><p>Plan and update interviews locally. No calendar, meeting or email service is connected.</p></div><span class="career-admin-demo">DEMO DATA</span></div><div class="career-admin-card"><h3 class="career-admin-form-title">' + (editingInterviewId ? 'Edit Interview' : 'Schedule Interview') + '</h3><form id="careerInterviewForm" class="career-admin-form"><input name="id" type="hidden" value="' + escapeHTML(current.id || '') + '"><div class="career-admin-form-grid"><label>Candidate<select class="form-select" name="candidate" required><option value="">Select candidate</option>' + candidateOptions.replace('value="' + escapeHTML(current.candidateId || '') + '"', 'value="' + escapeHTML(current.candidateId || '') + '" selected') + '</select></label><label>Position<input class="form-control" name="position" required maxlength="120" value="' + escapeHTML(current.position || '') + '"></label><label>Interview Date<input class="form-control" name="date" type="date" required value="' + escapeHTML(current.date || '') + '"></label><label>Interview Time<input class="form-control" name="time" type="time" required value="' + escapeHTML(current.time || '') + '"></label><label>Interview Type<select class="form-select" name="type" required><option value="">Select type</option><option' + (current.type === 'Online' ? ' selected' : '') + '>Online</option><option' + (current.type === 'In-person' ? ' selected' : '') + '>In-person</option><option' + (current.type === 'Telephone' ? ' selected' : '') + '>Telephone</option></select></label><label>Interview Status<select class="form-select" name="status"><option' + (!current.status || current.status === 'Scheduled' ? ' selected' : '') + '>Scheduled</option><option' + (current.status === 'Completed' ? ' selected' : '') + '>Completed</option><option' + (current.status === 'Cancelled' ? ' selected' : '') + '>Cancelled</option></select></label><label class="career-admin-span">Interview Notes<textarea class="form-control" name="notes" rows="3">' + escapeHTML(current.notes || '') + '</textarea></label></div><div class="career-admin-form-actions"><button type="submit" class="btn btn-primary-custom">' + (editingInterviewId ? 'Save Interview' : 'Schedule Interview') + '</button><button type="button" class="btn btn-outline-custom" data-interview-reset>Clear Form</button></div></form></div><div class="career-admin-card"><h3 class="career-admin-form-title">Scheduled Interviews</h3><div class="table-responsive"><table class="table admin-table align-middle mb-0 career-admin-table"><thead><tr><th>Candidate</th><th>Position</th><th>Date &amp; Time</th><th>Type</th><th>Status</th><th>Actions</th></tr></thead><tbody>' + interviewRows + '</tbody></table></div>' + (!interviews.length ? '<div class="career-admin-empty">No interviews scheduled yet.</div>' : '') + '</div>';
        target.querySelector('#careerInterviewForm').addEventListener('submit', saveInterview);
        target.onclick = function (event) {
            var edit = event.target.closest('[data-interview-edit]');
            var remove = event.target.closest('[data-interview-delete]');
            if (edit) { editingInterviewId = edit.dataset.interviewEdit; renderInterviews(); return; }
            if (remove) {
                var record = interviews.find(function (item) { return item.id === remove.dataset.interviewDelete; });
                if (record && window.confirm('Delete this interview record?')) {
                    interviews = interviews.filter(function (item) { return item.id !== record.id; });
                    saveStore(interviewsKey, interviews); renderInterviews(); setNotice('Interview removed.', 'success');
                }
            }
            if (event.target.closest('[data-interview-reset]')) { editingInterviewId = ''; renderInterviews(); }
        };
    }
    function saveInterview(event) {
        event.preventDefault();
        var form = event.currentTarget;
        var values = new FormData(form);
        var candidateId = String(values.get('candidate'));
        if (!applications.some(function (item) { return item.id === candidateId; })) {
            setNotice('Select a candidate from the application list.', 'error');
            return;
        }
        var record = {
            id: String(values.get('id') || '') || 'interview-' + Date.now().toString(36),
            candidateId: candidateId, position: String(values.get('position')).trim(),
            date: String(values.get('date')), time: String(values.get('time')),
            type: String(values.get('type')), notes: String(values.get('notes')).trim(),
            status: String(values.get('status') || 'Scheduled')
        };
        if (!record.position || !record.date || !record.time || ['Online', 'In-person', 'Telephone'].indexOf(record.type) === -1) {
            setNotice('Complete the required interview details.', 'error');
            return;
        }
        var exists = interviews.some(function (item) { return item.id === record.id; });
        interviews = exists ? interviews.map(function (item) { return item.id === record.id ? record : item; }) : [record].concat(interviews);
        if (!saveStore(interviewsKey, interviews)) return;
        editingInterviewId = '';
        if (record.status === 'Scheduled') {
            var app = applications.find(function (item) { return item.id === candidateId; });
            if (app && app.status !== 'Selected' && app.status !== 'Rejected') {
                app.status = 'Interview Scheduled';
                if (!saveStore(applicationsKey, applications)) {
                    renderAll();
                    return;
                }
            }
        }
        renderAll();
        setNotice(exists ? 'Interview updated.' : 'Interview scheduled.', 'success');
    }
    function init() {
        if (!document.body.classList.contains('admin-page') || !window.VTFCareerData) return;
        if (!Array.isArray(jobs)) jobs = JSON.parse(JSON.stringify(window.VTFCareerData.jobs));
        if (!Array.isArray(applications)) applications = JSON.parse(JSON.stringify(window.VTFCareerData.applications));
        if (!Array.isArray(interviews)) interviews = [];
        addShellItems();
    }
    document.addEventListener('DOMContentLoaded', init);
})(window, document);
