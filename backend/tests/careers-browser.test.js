'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const browserPath = process.env.VTF_TEST_BROWSER || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const frontend = path.resolve(__dirname, '../../frontend');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

test('careers portal navigation, job actions and mobile menu work independently', { timeout: 60000 }, async t => {
    try { await fs.access(browserPath); } catch { t.skip('Configured browser unavailable'); return; }
    const server = http.createServer(async (req, res) => {
        const url = new URL(req.url, 'http://localhost');
        const pathname = /^\/careers(?:\/[^/]+)?\/?$/.test(url.pathname) ? '/careers.html' : url.pathname;
        const file = path.resolve(frontend, '.' + pathname);
        if (!file.startsWith(frontend + path.sep)) return res.writeHead(403).end();
        try {
            const content = await fs.readFile(file);
            res.setHeader('content-type', ({ '.html': 'text/html', '.css': 'text/css',
                '.js': 'application/javascript', '.svg': 'image/svg+xml' })[path.extname(file)] || 'application/octet-stream');
            res.end(content);
        } catch { res.writeHead(404).end(); }
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());
    const base = 'http://127.0.0.1:' + server.address().port;
    const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'vtf-careers-browser-'));
    const browser = spawn(browserPath, ['--headless', '--disable-gpu', '--no-first-run',
        '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { stdio: 'ignore', windowsHide: true });
    let socket;
    t.after(async () => {
        if (socket) socket.close();
        browser.kill();
        await new Promise(resolve => browser.exitCode !== null ? resolve() : browser.once('close', resolve));
        await fs.rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    });
    let port;
    for (let i = 0; i < 100; i++) {
        try { port = Number((await fs.readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); break; }
        catch (error) { if (!['ENOENT', 'EBUSY'].includes(error.code)) throw error; await sleep(100); }
    }
    assert.ok(port, 'Browser did not start');
    const targets = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
    socket = new WebSocket(targets.find(target => target.type === 'page').webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
    let sequence = 0;
    const pending = new Map();
    socket.onmessage = event => {
        const message = JSON.parse(event.data);
        const call = pending.get(message.id);
        if (!call) return;
        pending.delete(message.id);
        if (message.error) call.reject(new Error(message.error.message));
        else call.resolve(message.result);
    };
    function send(method, params = {}) {
        const id = ++sequence;
        socket.send(JSON.stringify({ id, method, params }));
        return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
    }
    async function evaluate(expression) {
        const result = await send('Runtime.evaluate', { expression, returnByValue: true });
        if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
        return result.result.value;
    }
    async function waitFor(expression) {
        for (let i = 0; i < 100; i++) {
            if (await evaluate(expression)) return;
            await sleep(100);
        }
        assert.fail('Timed out waiting for ' + expression);
    }
    await send('Page.enable');
    const jobs = [
        { id: 'one', slug: 'engineer', title: 'Engineer', department: 'Engineering & Construction',
            employmentType: 'Full-time', experienceLevel: 'Experienced', minExperience: 2, maxExperience: 4,
            qualification: 'Engineering degree', location: 'Madurai', description: 'Construction projects.', skills: [], status: 'Published' },
        { id: 'two', slug: 'junior-engineer', title: 'Junior Engineer', department: 'Engineering & Construction',
            employmentType: 'Full-time', experienceLevel: 'Fresher', minExperience: 0, maxExperience: 0,
            location: 'Madurai', description: 'Site work.', skills: [], status: 'Published' },
        { id: 'three', slug: 'intern', title: 'Intern', department: 'Engineering & Construction',
            employmentType: 'Full-time', experienceLevel: 'Fresher', minExperience: 0, maxExperience: 0,
            location: 'Madurai', description: 'Site work.', skills: [], status: 'Published' }
    ];
    await send('Page.addScriptToEvaluateOnNewDocument', {
        source: 'localStorage.setItem("vtf_career_jobs_v1", ' + JSON.stringify(JSON.stringify(jobs)) + ');'
    });
    await send('Page.navigate', { url: base + '/careers' });
    await waitFor("document.querySelectorAll('.career-department-card').length > 0");
    assert.equal(await evaluate("document.querySelectorAll('.career-department-card').length"), 4);
    assert.equal(await evaluate("document.querySelectorAll('.career-department-card img').length"), 0);
    assert.equal(await evaluate("document.querySelector('h1').textContent.trim()"), 'Build Your Career With Vision To Future');
    assert.equal(await evaluate("!!document.querySelector('.site-header, .site-footer')"), false);
    assert.equal(await evaluate("document.querySelectorAll('.career-job-card').length"), 0);
    assert.equal(await evaluate("!!document.getElementById('careerFilterSidebar')"), false);
    assert.equal(await evaluate("!!document.querySelector('.career-demo-notice')"), false);
    await evaluate("document.documentElement.style.scrollBehavior = 'auto'; window.scrollTo(0, 400)");
    const headerScroll = await evaluate("window.scrollY");
    const headerUrl = await evaluate("location.href");
    await evaluate("document.querySelector('.career-nav-cta').click()");
    assert.equal(await evaluate("!!document.querySelector('#careerApplicationForm')"), true);
    assert.equal(await evaluate("document.getElementById('appMobile').placeholder"), '');
    assert.equal(await evaluate("document.getElementById('careerFormTitle').textContent"), 'Submit Your Professional Profile');
    assert.equal(await evaluate("window.scrollY"), headerScroll);
    await sleep(350);
    assert.equal(await evaluate("location.href"), headerUrl);
    await evaluate("document.querySelector('[data-close-application]').click()");
    await evaluate("document.querySelector('.career-portal-menu [data-career-nav=\"opportunities\"]').click()");
    await waitFor("location.pathname === '/careers/jobs' && document.querySelectorAll('.career-job-card').length > 0");
    assert.equal(await evaluate("document.querySelectorAll('.career-job-card').length"), 2);
    assert.equal(await evaluate("document.querySelector('h1').textContent.trim()"), 'Job Openings');
    assert.equal(await evaluate("!!document.querySelector('.career-hero')"), false);
    assert.equal(await evaluate("document.querySelector('[data-career-nav=\"opportunities\"]').getAttribute('aria-current')"), 'location');
    await evaluate("document.getElementById('careerSearch').value = 'Junior'; document.getElementById('careerSearch').dispatchEvent(new Event('input'))");
    assert.equal(await evaluate("document.querySelectorAll('.career-job-card').length"), 1);
    await evaluate("document.getElementById('careerSearch').value = ''; document.getElementById('careerSearch').dispatchEvent(new Event('input'))");
    await evaluate("window.scrollTo(0, 400)");
    assert.equal(await evaluate("document.querySelector('.career-portal-header').getBoundingClientRect().top"), 0);
    await evaluate("document.querySelector('.career-job-card [data-open-application]').click()");
    assert.equal(await evaluate("!!document.querySelector('#careerApplicationForm')"), true);
    assert.equal(await evaluate(`[
        'appDob', 'appCurrentAddress', 'appDegreeCourse', 'appSpecialization', 'appRelevantSkills',
        'appCertificates', 'appExperienceCertificates', 'appPortfolio'
    ].every(id => !document.getElementById(id))`), true);
    assert.equal(await evaluate("document.querySelectorAll('#careerApplicationForm input[type=file]').length"), 1);
    await evaluate(`(() => {
        window.careerTestRequests = [];
        window.fetch = async (url, options) => {
            const body = JSON.parse(options.body);
            window.careerTestRequests.push(body);
            if (body.action === 'submit') await new Promise(resolve => { window.finishCareerSubmission = resolve; });
            if (body.action === 'submit' && window.failCareerSubmission) {
                return new Response(JSON.stringify({ error: 'Please retry.' }), { status: 503 });
            }
            return new Response(JSON.stringify(body.action === 'prepare'
                ? { uploadId: 'upload-id', key: 'resume-key', uploadUrl: 'https://upload.example.test', originalName: body.filename }
                : { reference: 'test-reference', status: 'submitted' }), { status: 200 });
        };
        window.XMLHttpRequest = class {
            constructor() { this.upload = {}; this.status = 200; }
            open() {}
            setRequestHeader() {}
            send() { this.onload(); }
        };
        const set = (id, value) => { document.getElementById(id).value = value; };
        set('appName', 'Test Candidate'); set('appEmail', 'candidate@example.test');
        set('appMobile', '9876543210'); set('appCity', 'Madurai'); set('appState', 'Tamil Nadu');
        document.querySelector('[data-wizard-next]').click();
        set('appQualification', 'BE'); set('appInstitutionName', 'Test Institute');
        set('appPassingYear', '2020'); set('appExperienceLevel', 'Fresher');
        document.getElementById('appExperienceLevel').dispatchEvent(new Event('change'));
        document.querySelector('[data-wizard-next]').click();
        document.querySelector('[data-wizard-next]').click();
    })()`);
    assert.equal(await evaluate("document.querySelector('[data-error-for=appResume]').textContent"), 'Please select your resume.');
    await evaluate(`(() => {
        const files = new DataTransfer();
        files.items.add(new File(['%PDF-test'], 'resume.pdf', { type: 'application/pdf' }));
        const input = document.getElementById('appResume');
        input.files = files.files;
        input.dispatchEvent(new Event('change'));
    })()`);
    await waitFor("document.querySelector('#careerResumePreview').textContent.includes('Uploaded')");
    await evaluate("document.querySelector('[data-wizard-next]').click()");
    assert.equal(await evaluate("document.querySelector('[data-step=\"4\"]').hidden"), false);
    assert.equal(await evaluate("/Date of birth|Current address|Degree \\/ course|Specialisation|Relevant skills|Educational certificates|Experience certificates|Portfolio/i.test(document.getElementById('careerApplicationReview').textContent)"), false);
    assert.equal(await evaluate("document.querySelector('.career-review-intro h2').textContent"), 'Review Your Application');
    assert.equal(await evaluate("document.querySelectorAll('.career-wizard-progress .is-complete').length"), 3);
    assert.equal(await evaluate("document.querySelector('[data-step-indicator=\"4\"]').getAttribute('aria-current')"), 'step');
    const jobSummary = await evaluate("document.querySelector('.career-review-job').textContent");
    for (const text of ['Engineer', 'Engineering & Construction', 'Full-time', 'Engineering degree', '2–4 years']) {
        assert.ok(jobSummary.includes(text), text);
    }
    assert.equal(await evaluate("/Job ID|Previous company|Years of experience/.test(document.getElementById('careerApplicationReview').textContent)"), false);
    assert.match(await evaluate("document.querySelector('.career-review-document').textContent"), /resume\.pdf.*PDF.*Uploaded/s);
    await evaluate("document.getElementById('appConsent').checked = true; document.querySelector('[data-edit-step=\"1\"]').click()");
    assert.equal(await evaluate("document.getElementById('appName').value"), 'Test Candidate');
    await evaluate("document.getElementById('appName').value = 'Updated Candidate'; document.querySelector('[data-wizard-next]').click(); document.querySelector('[data-wizard-next]').click(); document.querySelector('[data-wizard-next]').click()");
    assert.match(await evaluate("document.getElementById('careerApplicationReview').textContent"), /Updated Candidate/);
    assert.equal(await evaluate("document.getElementById('appConsent').checked"), true);
    await evaluate(`(() => {
        document.querySelector('[data-edit-step="2"]').click();
        const level = document.getElementById('appExperienceLevel');
        level.value = 'Experienced'; level.dispatchEvent(new Event('change'));
        document.getElementById('appYears').value = '3';
        document.getElementById('appPreviousCompany').value = 'Example Company';
        document.getElementById('appExperienceDetails').value = 'Site coordination';
        document.querySelector('[data-wizard-next]').click();
        document.querySelector('[data-wizard-next]').click();
    })()`);
    assert.match(await evaluate("document.getElementById('careerApplicationReview').textContent"), /Experienced.*3.*Example Company.*Site coordination/s);
    await evaluate("document.querySelector('[data-edit-step=\"3\"]').click()");
    assert.match(await evaluate("document.getElementById('careerResumePreview').textContent"), /resume\.pdf.*Uploaded/s);
    await evaluate("document.querySelector('[data-wizard-next]').click()");
    assert.equal(await evaluate("document.getElementById('appConsent').checked"), true);
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    assert.equal(await evaluate("document.querySelector('.career-application-modal').scrollWidth <= document.querySelector('.career-application-modal').clientWidth"), true);
    await send('Emulation.clearDeviceMetricsOverride');
    await evaluate("document.getElementById('appConsent').checked = false");
    await evaluate("document.querySelector('[data-wizard-submit]').click()");
    assert.match(await evaluate("document.querySelector('[data-error-for=appConsent]').textContent"), /Consent is required/);
    await evaluate("window.failCareerSubmission = true; document.getElementById('appConsent').checked = true; document.querySelector('[data-wizard-submit]').click(); document.querySelector('[data-wizard-submit]').click()");
    assert.equal(await evaluate("document.querySelector('[data-wizard-submit]').disabled"), true);
    assert.equal(await evaluate("window.careerTestRequests.filter(request => request.action === 'submit').length"), 1);
    await evaluate("window.finishCareerSubmission()");
    await waitFor("!document.getElementById('careerWizardError').hidden");
    assert.match(await evaluate("document.getElementById('careerWizardError').textContent"), /Please retry/);
    assert.equal(await evaluate("document.getElementById('appConsent').checked"), true);
    assert.match(await evaluate("document.querySelector('.career-review-document').textContent"), /resume\.pdf/);
    await evaluate("window.failCareerSubmission = false; document.querySelector('[data-wizard-submit]').click()");
    assert.equal(await evaluate("window.careerTestRequests.filter(request => request.action === 'submit').length"), 2);
    await evaluate("window.finishCareerSubmission()");
    await waitFor("!!document.getElementById('careerSuccessTitle')");
    assert.equal(await evaluate("/Application reference|Candidate:|Job Title:|Status:|test-reference/.test(document.querySelector('.career-success-modal').textContent)"), false);
    assert.equal(await evaluate("document.querySelector('.career-recruitment-update h3').textContent"), 'Recruitment Update');
    const sentApplication = await evaluate("window.careerTestRequests.find(request => request.action === 'submit').application");
    assert.deepEqual(Object.keys(sentApplication.personal).sort(), ['city', 'email', 'mobile', 'name', 'state']);
    assert.deepEqual(Object.keys(sentApplication.documents), ['resume']);
    assert.equal(sentApplication.documents.resume[0].originalName, 'resume.pdf');
    assert.equal('degreeCourse' in sentApplication.education, false);
    assert.equal('specialization' in sentApplication.education, false);
    assert.equal('relevantSkills' in sentApplication.education, false);
    await evaluate("document.querySelector('[data-close-application]').click()");
    const firstJobHref = await evaluate("document.querySelector('.career-job-card a').href");
    await send('Page.navigate', { url: firstJobHref });
    await waitFor("location.pathname.startsWith('/careers/') && !!document.querySelector('.career-detail-aside')");
    assert.equal(await evaluate("!!document.querySelector('.career-portal-header') && !!document.querySelector('.career-portal-footer')"), true);
    assert.equal(await evaluate("!!document.querySelector('.career-demo-notice')"), false);
    await evaluate("document.documentElement.style.scrollBehavior = 'auto'; window.scrollTo(0, 400)");
    const detailScroll = await evaluate("window.scrollY");
    const detailUrl = await evaluate("location.href");
    await evaluate("document.querySelector('.career-nav-cta').click()");
    assert.equal(await evaluate("document.getElementById('careerFormTitle').textContent"), 'Submit Your Professional Profile');
    assert.equal(await evaluate("window.scrollY"), detailScroll);
    await sleep(350);
    assert.equal(await evaluate("location.href"), detailUrl);
    await evaluate("document.querySelector('[data-close-application]').click()");
    await evaluate("document.querySelector('.career-related [data-open-application]').click()");
    assert.equal(await evaluate("document.getElementById('careerFormTitle').textContent"), 'Apply for Junior Engineer');
    await evaluate("document.querySelector('[data-close-application]').click()");
    await evaluate("document.querySelector('.career-portal-menu a[href=\"/careers#about-careers\"]').click()");
    await waitFor("location.hash === '#about-careers' && !!document.getElementById('about-careers')");
    await evaluate("document.querySelector('.career-department-link[href*=\"Construction\"]').click()");
    await waitFor("location.pathname === '/careers/jobs' && !!document.getElementById('careerDepartment')");
    assert.equal(await evaluate("document.getElementById('careerDepartment').value"), 'Construction');
    assert.equal(await evaluate("document.querySelectorAll('.career-job-card').length"), 2);
    await send('Page.navigate', { url: base + '/careers.html?view=jobs&experience=Fresher' });
    await waitFor("!!document.getElementById('careerExperience')");
    assert.equal(await evaluate("document.getElementById('careerExperience').value"), 'Fresher');
    assert.equal(await evaluate("document.querySelectorAll('.career-job-card').length"), 1);
    assert.match(await evaluate("document.querySelector('.career-job-card a').getAttribute('href')"), /^\/careers\.html\?job=/);
    assert.match(await evaluate("document.querySelector('[data-career-nav=\"home\"]').getAttribute('href')"), /^\/careers\.html$/);
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await evaluate("document.querySelector('[data-filter-open]').click()");
    assert.equal(await evaluate("document.getElementById('careerFilterSidebar').classList.contains('is-open')"), true);
    await evaluate("document.querySelector('[data-filter-close]').click()");
    await evaluate("document.querySelector('.career-menu-toggle').click()");
    assert.equal(await evaluate("document.querySelector('.career-menu-toggle').getAttribute('aria-expanded')"), 'true');
    assert.equal(await evaluate("getComputedStyle(document.getElementById('careerPortalMenu')).display"), 'flex');
    await evaluate("document.querySelector('.career-nav-cta').click()");
    assert.equal(await evaluate("document.querySelector('.career-menu-toggle').getAttribute('aria-expanded')"), 'false');
    assert.equal(await evaluate("!!document.querySelector('#careerApplicationForm')"), true);
    await evaluate("document.querySelector('[data-close-application]').click()");
    assert.equal(await evaluate("document.documentElement.scrollWidth <= innerWidth"), true);
});
