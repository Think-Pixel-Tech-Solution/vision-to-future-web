'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const { spawn } = require('node:child_process');

const root = path.join(__dirname, '../../frontend');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('public pages use a single CSS transition and only the homepage has a logo loader', () => {
    for (const page of ['index.html', 'about.html', 'services.html', 'planning.html',
        'approval-works.html', 'construction-works.html', 'projects.html', 'blogs.html',
        'blog-details.html', 'contact.html', 'pricing.html']) {
        const html = read(page);
        assert.match(html, /page-transition\.css\?v=3/, page);
        assert.match(html, /motion\.js\?v=3/, page);
        assert.doesNotMatch(html, /sitePreloader|intro-armed/, page);
        if (page === 'index.html') assert.match(html, /id="logoLoader"/);
        else assert.doesNotMatch(html, /id="logoLoader"/, page);
        assert.match(html, /style\.min\.css\?v=4/, page);
        assert.match(html, /class="header-logo-tagline">Planners &amp; Developers<\/span>/, page);
        assert.match(html, /href="pricing\.html"[^>]*>Pricing<\/a>/, page);
    }
    const css = read('assets/css/page-transition.css');
    assert.match(css, /@view-transition\s*\{\s*navigation:\s*auto/);
    assert.match(css, /page-leave 180ms ease-out/);
    assert.match(css, /page-enter-reveal 300ms ease-out/);
    assert.match(css, /translateY\(8px\)/);
    assert.match(css, /prefers-reduced-motion:\s*reduce/);
    assert.doesNotMatch(read('assets/js/public/main.js'), /page-nav-out|intro-armed/);
    assert.doesNotMatch(read('admin/index.html'), /page-transition\.css/);
});

test('public navigation remains visible across pages, history and refresh', { timeout: 60000 }, async t => {
    const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
    try { await fsp.access(edge); } catch { t.skip('Microsoft Edge is not available'); return; }
    const apiRequests = [];
    let delayedAbout = false, aboutResponded = false, delayApis = false, slowStatsResponded = false, pricingFails = false;
    let teamDelay = 0, teamFails = false, teamCalls = 0, teamResponses = 0, teamCount = 4;
    let projectDelay = 0, projectResponded = false;
    const server = http.createServer(async (req, res) => {
        const url = new URL(req.url, 'http://localhost');
        if (url.pathname.startsWith('/api/')) {
            apiRequests.push(url.pathname + url.search);
            if (url.pathname === '/api/team') {
                teamCalls++;
                const shouldFail = teamFails;
                const respond = () => {
                    teamResponses++;
                    if (shouldFail) res.writeHead(503, { 'content-type': 'application/json' }).end('{"error":"offline"}');
                    else res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify([
                        { name: 'Director', role: 'Director', director: true, image: 'assets/images/about/about.jpg' },
                        ...Array.from({ length: teamCount }, (_, i) => ({ name: 'Engineer ' + i, role: 'Engineer',
                            director: false, image: 'assets/images/about/about.jpg' }))
                    ]));
                };
                if (teamDelay) setTimeout(respond, teamDelay);
                else respond();
                return;
            }
            if (url.pathname === '/api/pricing-packages' && pricingFails) {
                res.writeHead(503, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end('{"error":"Unavailable"}');
                return;
            }
            const result = url.pathname === '/api/pricing-packages'
                ? [{ id: 'basic', name: 'Basic', price: 2500, specs: ['Concrete work'] }] : [];
            if (url.pathname === '/api/projects' && projectDelay) {
                setTimeout(() => {
                    projectResponded = true;
                    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(result));
                }, projectDelay);
                return;
            }
            if (delayApis) {
                setTimeout(() => {
                    if (url.pathname === '/api/homepage-stats') slowStatsResponded = true;
                    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(result));
                }, 3000);
                return;
            }
            res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(result));
            return;
        }
        const file = path.resolve(root, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
        if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
        try {
            let content = await fsp.readFile(file);
            if (file.endsWith('.html')) {
                content = Buffer.from(content.toString()
                    .replace('<head>', '<head><script>window.VTF_API_BASE_URL=location.origin</script>')
                    .replace(/<script[^>]+src="https?:[^"]+"[^>]*><\/script>/g, '')
                    .replace(/<link[^>]+href="https?:[^"]+"[^>]*>/g, ''));
                res.setHeader('content-type', 'text/html');
                if (url.pathname === '/about.html' && delayedAbout) {
                    setTimeout(() => { aboutResponded = true; res.end(content); }, 3000);
                    return;
                }
                if (url.pathname === '/index.html' && url.searchParams.has('slowintro')) {
                    const html = content.toString();
                    const split = html.indexOf('    <!-- ================= HERO');
                    res.write(html.slice(0, split));
                    setTimeout(() => res.end(html.slice(split)), 1100);
                    return;
                }
            } else if (file.endsWith('.js')) res.setHeader('content-type', 'application/javascript');
            else if (file.endsWith('.css')) res.setHeader('content-type', 'text/css');
            res.end(content);
        } catch { res.writeHead(404).end(); }
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());
    const base = 'http://127.0.0.1:' + server.address().port;
    const profile = await fsp.mkdtemp(path.join(os.tmpdir(), 'vtf-transition-'));
    const child = spawn(edge, ['--headless', '--no-first-run',
        '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'],
    { stdio: 'ignore', windowsHide: true });
    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
    let socket;
    try {
        let port;
        for (let i = 0; i < 100; i++) {
            try { port = Number((await fsp.readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); break; }
            catch (error) { if (error.code !== 'ENOENT') throw error; await sleep(100); }
        }
        assert.ok(port, 'browser debugging port must be available');
        const targets = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
        socket = new WebSocket(targets.find(target => target.type === 'page').webSocketDebuggerUrl);
        await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
        let sequence = 0;
        const pending = new Map();
        socket.onmessage = event => {
            const message = JSON.parse(event.data), task = pending.get(message.id);
            if (!task) return;
            pending.delete(message.id);
            if (message.error) task.reject(new Error(message.error.message));
            else task.resolve(message.result);
        };
        const send = (method, params = {}) => new Promise((resolve, reject) => {
            const id = ++sequence;
            pending.set(id, { resolve, reject });
            socket.send(JSON.stringify({ id, method, params }));
        });
        const evaluate = async expression => {
            const result = await send('Runtime.evaluate', { expression, returnByValue: true, userGesture: true, awaitPromise: true });
            assert.ok(!result.exceptionDetails, JSON.stringify(result.exceptionDetails));
            return result.result.value;
        };
        const waitFor = async expression => {
            for (let i = 0; i < 150; i++) {
                try { if (await evaluate(expression)) return; } catch (error) {
                    if (!/context|navigation/i.test(error.message)) throw error;
                }
                await sleep(50);
            }
            assert.fail('Timed out waiting for ' + expression);
        };
        await send('Page.enable');
        await send('Network.enable');
        await send('Network.setBlockedURLs', { urls: ['https://*'] });
        await send('Page.addScriptToEvaluateOnNewDocument', { source: `
            if (location.origin === ${JSON.stringify(base)}) sessionStorage.setItem('vtf_project_enquiry_seen_v1', '1');
            window.directorReveals = [];
            window.teamReveals = [];
            const originalAnimate = Element.prototype.animate;
            Element.prototype.animate = function (frames, options) {
                if (this.id === 'aboutLeadImage') {
                    const loader = document.getElementById('aboutLoader');
                    const rect = this.getBoundingClientRect();
                    window.directorReveals.push({ duration: options.duration,
                        ready: this.complete && this.naturalWidth > 0,
                        loaderHidden: !loader || loader.classList.contains('is-hidden'),
                        visible: rect.bottom > 0 && rect.top < innerHeight });
                }
                if (this.classList.contains('team-card')) {
                    window.teamReveals.push({ direction: frames[0].transform, duration: options.duration,
                        delay: options.delay, start: performance.now() + options.delay,
                        ready: this.querySelector('img').naturalWidth > 0 });
                }
                return originalAnimate.call(this, frames, options);
            };
        ` });
        const ready = async page => {
            await waitFor(`location.pathname.endsWith('/${page}') && document.readyState==='complete'`);
            assert.equal(await evaluate("Boolean(document.querySelector('main')) && getComputedStyle(document.querySelector('main')).visibility === 'visible' && getComputedStyle(document.querySelector('main')).opacity === '1'"), true, page);
            assert.equal(await evaluate("Boolean(document.querySelector('#sitePreloader'))"), false, page);
            await waitFor("!document.querySelector('#logoLoader') || document.querySelector('#logoLoader').hidden || getComputedStyle(document.querySelector('#logoLoader')).opacity === '0'");
        };
        await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
        await send('Page.navigate', { url: base + '/index.html?slowintro=1' });
        await waitFor("Boolean(document.querySelector('#logoLoader:not([hidden])'))");
        assert.equal(await evaluate("getComputedStyle(document.querySelector('#logoLoader')).visibility"), 'visible');
        assert.equal(await evaluate("getComputedStyle(document.querySelector('.logo-loader-image-wrap')).animationName"), 'logo-loader-reveal');
        assert.equal(await evaluate("document.querySelector('.logo-loader-image').src.endsWith('/assets/images/header-banner.720.webp?v=2')"), true);
        assert.equal(await evaluate("document.querySelector('.logo-loader-brand-tagline').textContent"), 'Planners & Developers');
        await waitFor("document.querySelector('.logo-loader-image').naturalWidth > 0");
        for (const width of [390, 768, 1440]) {
            await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 1000 });
            const aligned = await evaluate(`(() => {
                const text = document.querySelector('.logo-loader-brand-tagline').getBoundingClientRect();
                const logo = document.querySelector('.logo-loader-image').getBoundingClientRect();
                return text.left >= logo.left && text.right <= logo.right && text.top >= logo.top && text.bottom <= logo.bottom;
            })()`);
            assert.equal(aligned, true, 'loader tagline fits at ' + width);
        }
        await ready('index.html');
        for (const width of [390, 768, 1440]) {
            await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 1000 });
            const tagline = await evaluate(`(() => {
                const text = document.querySelector('.header-logo-tagline');
                const bounds = text.getBoundingClientRect();
                const logo = text.parentElement.getBoundingClientRect();
                return { color: getComputedStyle(text).color, inside: bounds.left >= logo.left &&
                    bounds.right <= logo.right && bounds.top >= logo.top && bounds.bottom <= logo.bottom,
                    centered: Math.abs((bounds.left + bounds.right) / 2 - (logo.left + logo.width * .674)) < 1,
                    textWidth: bounds.width, logoWidth: logo.width };
            })()`);
            assert.equal(tagline.color, 'rgb(0, 0, 0)');
            assert.ok(tagline.inside && tagline.centered, 'header tagline fits and aligns at ' + width + ': ' + JSON.stringify(tagline));
            const header = await evaluate(`(() => {
                const header = document.querySelector('.site-header').getBoundingClientRect();
                const image = document.querySelector('.site-header .logo-plate img').getBoundingClientRect();
                return { height: header.height, imageHeight: image.height };
            })()`);
            assert.ok(header.height <= header.imageHeight + 16, 'compact header at ' + width + ': ' + JSON.stringify(header));
            const cards = await evaluate(`(() => {
                const row = document.querySelector('#team-summary .row');
                const links = [...row.querySelectorAll('a.summary-mini-card')];
                const rowBounds = row.getBoundingClientRect();
                const bounds = links.map(link => link.parentElement.getBoundingClientRect());
                return { hrefs: links.map(link => link.getAttribute('href')),
                    centered: Math.abs((Math.min(...bounds.map(b => b.left)) + Math.max(...bounds.map(b => b.right))) / 2 -
                        (rowBounds.left + rowBounds.right) / 2) < 1 };
            })()`);
            assert.deepEqual(cards, { hrefs: ['about.html#about', 'about.html#team'], centered: true }, 'team cards at ' + width);
        }
        await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
        const excluded = await evaluate(`(() => {
            const result = [];
            for (const spec of [
                { href: '#home' }, { href: 'https://example.com/' }, { href: 'mailto:test@example.com' },
                { href: 'tel:123456' }, { href: 'projects.html', target: '_blank' },
                { href: 'projects.html', download: true }, { href: 'admin/index.html' },
                { href: 'assets/images/favicon.optimized.ico' }, { href: 'projects.html', ctrlKey: true }
            ]) {
                const link = document.createElement('a');
                link.href = spec.href;
                if (spec.target) link.target = spec.target;
                if (spec.download) link.download = '';
                document.body.append(link);
                const event = new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: !!spec.ctrlKey });
                window.addEventListener('click', e => e.preventDefault(), { once: true });
                link.dispatchEvent(event);
                result.push(document.body.classList.contains('page-leaving'));
                document.body.classList.remove('page-leaving');
                link.remove();
            }
            return result;
        })()`);
        assert.deepEqual(excluded, Array(9).fill(false), 'special links do not trigger the exit');
        for (const endpoint of ['blogs', 'blog-categories', 'homepage-stats', 'projects', 'pricing-packages']) {
            assert.equal(apiRequests.filter(request => request === '/api/' + endpoint + '?public=1').length, 1, endpoint);
        }
        for (const selector of ['#latestBlogsGrid', '#projectsSummaryGrid', '#pricingCardsWrap']) {
            if (await evaluate(`Boolean(document.querySelector('${selector}'))`)) {
                await evaluate(`document.querySelector('${selector}').scrollIntoView()`);
                await sleep(350);
            }
        }
        for (const endpoint of ['blogs', 'blog-categories', 'homepage-stats', 'projects', 'pricing-packages']) {
            assert.equal(apiRequests.filter(request => request === '/api/' + endpoint + '?public=1').length, 1, endpoint + ' after scrolling');
        }
        await sleep(500);
        const transitionStyles = `new Promise((resolve, reject) => {
            const transition = document.startViewTransition(() => {});
            transition.ready.then(() => {
                const incoming = getComputedStyle(document.documentElement, '::view-transition-new(root)');
                const outgoing = getComputedStyle(document.documentElement, '::view-transition-old(root)');
                const styles = [incoming.animationName, incoming.animationDuration, outgoing.animationName,
                    outgoing.animationDuration, incoming.mixBlendMode, outgoing.mixBlendMode];
                transition.finished.then(() => resolve(styles), reject);
            }, reject);
        })`;
        if (await evaluate("'startViewTransition' in document")) {
            assert.deepEqual(await evaluate(transitionStyles),
                ['page-enter-reveal', '0.3s', 'none', '0s', 'normal', 'normal']);
        }
        delayedAbout = true;
        const exit = await evaluate(`(() => {
            const link = document.querySelector('#mainMenu a[href="about.html"]');
            link.click();
            return { leaving: document.body.classList.contains('page-leaving'),
                animation: getComputedStyle(document.querySelector('main')).animationName };
        })()`);
        assert.deepEqual(exit, { leaving: true, animation: 'page-leave' }, 'exit starts synchronously on click');
        assert.equal(aboutResponded, false, 'exit starts before the delayed destination responds');
        await ready('about.html');
        const checkDirectorReveal = async width => {
            await waitFor("document.querySelector('#aboutLoader') === null || document.querySelector('#aboutLoader').classList.contains('is-hidden')");
            await evaluate("document.querySelector('#aboutLeadImage').scrollIntoView({block: 'center'})");
            await waitFor('window.directorReveals.length > 0');
            const state = await evaluate(`(() => ({
                reveals: window.directorReveals,
                width: document.documentElement.scrollWidth
            }))()`);
            assert.deepEqual(state.reveals, [{ duration: 800, ready: true, loaderHidden: true, visible: true }],
                'director animates once after readiness at ' + width);
            await sleep(900);
            assert.equal(await evaluate("getComputedStyle(document.querySelector('#aboutLeadImage')).opacity"), '1');
            const after = await evaluate(`(() => {
                window.scrollTo({ left: 100, top: window.scrollY, behavior: 'instant' });
                return { width: document.documentElement.scrollWidth, scrollX: window.scrollX };
            })()`);
            assert.ok(state.width <= after.width, 'reveal does not increase horizontal overflow: ' + JSON.stringify(state));
            assert.equal(after.scrollX, 0, 'page does not scroll horizontally at ' + width + ': ' + JSON.stringify(after));
        };
        await checkDirectorReveal(1280);
        for (let i = 0; i < 4; i++) {
            await evaluate("document.querySelectorAll('#team-profiles .team-card')[" + i + "].scrollIntoView({block:'center', behavior:'instant'})");
            await waitFor('window.teamReveals.length >= ' + (i + 1));
        }
        const teamReveals = await evaluate('window.teamReveals');
        assert.deepEqual(teamReveals.map(item => item.direction),
            ['translateX(-50px)', 'translateX(50px)', 'translateX(-50px)', 'translateX(50px)']);
        assert.ok(teamReveals.every(item => item.duration === 650 && item.ready), 'whole team cards wait for images');
        assert.ok(teamReveals.slice(1).every((item, index) => item.start - teamReveals[index].start >= 175),
            'team cards start at least 175ms apart');
        for (const count of [1, 2, 3]) {
            teamCount = count;
            await evaluate("sessionStorage.removeItem('vtf_public_team_v1')");
            await send('Page.reload');
            await waitFor("document.querySelectorAll('#team-profiles .team-card').length === " + count);
            await waitFor("document.querySelector('#aboutLoader') === null || document.querySelector('#aboutLoader').classList.contains('is-hidden')");
            for (let i = 0; i < count; i++) {
                await evaluate("document.querySelectorAll('#team-profiles .team-card')[" + i + "].scrollIntoView({block:'center', behavior:'instant'})");
                await waitFor('window.teamReveals.length >= ' + (i + 1));
            }
            assert.deepEqual(await evaluate('window.teamReveals.map(item => item.direction)'),
                Array.from({ length: count }, (_, i) => i % 2 ? 'translateX(50px)' : 'translateX(-50px)'));
        }
        teamCount = 4;
        await evaluate("sessionStorage.removeItem('vtf_public_team_v1')");
        delayedAbout = false;
        await evaluate("document.querySelector('#mainMenu a[href=\"index.html\"]').click()");
        await ready('index.html');
        await evaluate("document.querySelector('#team-summary a[href=\"about.html#about\"]').click()");
        await ready('about.html');
        assert.equal(await evaluate("location.hash"), '#about');
        await evaluate("document.querySelector('#mainMenu a[href=\"index.html\"]').click()");
        await ready('index.html');
        await evaluate("document.querySelector('#team-summary a[href=\"about.html#team\"]').click()");
        await ready('about.html');
        await waitFor("location.hash === '#team' && document.querySelector('#team').getBoundingClientRect().top < innerHeight");
        await send('Network.setCacheDisabled', { cacheDisabled: true });
        await evaluate("sessionStorage.removeItem('vtf_public_team_v1')");
        teamDelay = 1200;
        const teamBefore = teamCalls;
        await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 900, deviceScaleFactor: 1, mobile: true });
        await send('Page.reload');
        await waitFor("document.querySelector('#aboutLoader:not([hidden])') !== null");
        assert.equal(await evaluate("getComputedStyle(document.querySelector('#aboutLoader')).visibility"), 'visible');
        await waitFor("document.querySelector('#aboutLoader') === null || document.querySelector('#aboutLoader').classList.contains('is-hidden')");
        assert.equal(teamCalls - teamBefore, 1, 'About loader reuses the team request');
        assert.equal(await evaluate("document.querySelector('#aboutLeadImage').complete && document.querySelector('#aboutLeadImage').naturalWidth > 0"), true);
        await checkDirectorReveal(390);
        await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
        await send('Page.reload');
        await waitFor("document.querySelector('#aboutLoader') === null || document.querySelector('#aboutLoader').classList.contains('is-hidden')");
        await evaluate("document.querySelector('#aboutLeadImage').scrollIntoView({block: 'center'})");
        await evaluate("document.querySelector('#team').scrollIntoView({block: 'center'})");
        await sleep(350);
        assert.equal(await evaluate("window.directorReveals.length"), 0, 'reduced motion skips director animation');
        assert.equal(await evaluate("window.teamReveals.length"), 0, 'reduced motion skips team animation');
        assert.equal(await evaluate("getComputedStyle(document.querySelector('#aboutLeadImage')).opacity"), '1');
        await send('Emulation.setEmulatedMedia', { features: [] });
        await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
        teamDelay = 3000;
        const responsesBefore = teamResponses;
        await send('Page.reload');
        await waitFor("document.querySelector('#aboutLoader') === null || document.querySelector('#aboutLoader').classList.contains('is-hidden')");
        assert.equal(teamResponses, responsesBefore, 'cached profile reveals before background refresh');
        await waitFor("document.readyState === 'complete'");
        teamDelay = 0;
        teamFails = true;
        await evaluate("sessionStorage.removeItem('vtf_public_team_v1')");
        await send('Page.reload');
        await waitFor("document.readyState === 'complete' && document.querySelector('#team-profiles').textContent.includes('temporarily unavailable')");
        await waitFor("document.querySelector('#aboutLoader') === null || document.querySelector('#aboutLoader').classList.contains('is-hidden')");
        assert.equal(await evaluate("document.querySelector('#aboutLeadImage').naturalWidth > 0"), true);
        teamFails = false;
        await send('Network.setCacheDisabled', { cacheDisabled: false });
        projectDelay = 1500;
        await evaluate("document.querySelector('#mainMenu a[href=\"projects.html\"]').click()");
        await ready('projects.html');
        assert.equal(await evaluate("Boolean(document.querySelector('#aboutLoader:not(.is-hidden)'))"), true, 'projects loader waits for its API');
        assert.equal(projectResponded, false);
        await waitFor("document.querySelector('#aboutLoader') === null || document.querySelector('#aboutLoader').classList.contains('is-hidden')");
        assert.equal(projectResponded, true);
        projectDelay = 0;
        delayApis = true;
        await evaluate("document.querySelector('#mainMenu a[href=\"index.html\"]').click()");
        await ready('index.html');
        const apiPendingExit = await evaluate(`(() => {
            document.querySelector('#mainMenu a[href="about.html"]').click();
            return document.body.classList.contains('page-leaving');
        })()`);
        assert.equal(apiPendingExit, true, 'exit begins while homepage API requests are pending');
        assert.equal(slowStatsResponded, false, 'statistics response has not completed');
        delayApis = false;
        await ready('about.html');
        await evaluate("document.querySelector('#mainMenu a[href=\"index.html\"]').click()");
        await ready('index.html');
        for (const page of ['services.html', 'projects.html', 'blogs.html', 'contact.html']) {
            if (page === 'services.html') {
                await evaluate("document.querySelector('a.summary-section-link[href=\"services.html\"]').focus()");
                await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
                await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
            } else await evaluate(`document.querySelector('a[href="${page}"]').click()`);
            await ready(page);
            await evaluate('history.back()');
            await ready('index.html');
        }
        await send('Page.reload');
        await waitFor("Boolean(document.querySelector('#logoLoader:not([hidden])'))");
        await ready('index.html');
        for (const page of ['services.html', 'projects.html', 'blogs.html', 'contact.html']) {
            await evaluate(`document.querySelector('a[href="${page}"]').click()`);
            await ready(page);
        }
        await evaluate("document.querySelector('a[href=\"index.html\"]').click()");
        await ready('index.html');
        assert.equal(await evaluate("Boolean(document.querySelector('#logoLoader:not([hidden])'))"), false, 'no logo loader when returning from another page');
        await evaluate("document.querySelector('#mainMenu a[href=\"pricing.html\"]').click()");
        await ready('pricing.html');
        await waitFor("document.querySelector('#pricingCards').textContent.includes('Concrete work')");
        assert.equal(await evaluate("document.querySelector('#mainMenu a[aria-current=page]').textContent"), 'Pricing');
        assert.equal(await evaluate("document.querySelector('#pricingCards .pricing-price-number').dataset.priceTarget"), '2500');
        pricingFails = true;
        await send('Page.reload');
        await ready('pricing.html');
        await waitFor("document.querySelector('#pricingCards').textContent.includes('temporarily unavailable')");
        pricingFails = false;
        await evaluate("document.querySelector('#mainMenu a[href=\"index.html\"]').click()");
        await ready('index.html');
        await send('Page.navigate', { url: base + '/index.html' });
        await ready('index.html');
        await evaluate(`(() => {
            const link = document.createElement('a');
            link.href = 'projects.html'; link.target = '_blank'; link.rel = 'noopener';
            document.body.append(link); link.click(); link.remove();
        })()`);
        let opened;
        for (let i = 0; i < 100; i++) {
            const { targetInfos } = await send('Target.getTargets');
            opened = targetInfos.find(target => target.type === 'page' && target.url === base + '/projects.html');
            if (opened) break;
            await sleep(50);
        }
        assert.ok(opened, 'internal new-tab link opens the requested page');
        await send('Target.closeTarget', { targetId: opened.targetId });
        await ready('index.html');
        await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
        await evaluate("document.querySelector('.navbar-toggler').click()");
        await waitFor("document.querySelector('#mainMenu').classList.contains('show')");
        await evaluate("document.querySelector('#mainMenu a[href=\"projects.html\"]').click()");
        await ready('projects.html');
        await evaluate('history.back()');
        await ready('index.html');
        await evaluate('history.forward()');
        await ready('projects.html');
        await evaluate("document.querySelector('.navbar-toggler').click()");
        await waitFor("document.querySelector('#mainMenu').classList.contains('show')");
        await evaluate("document.querySelector('#mainMenu a[href=\"pricing.html\"]').click()");
        await ready('pricing.html');
        await waitFor("document.querySelector('#pricingCards').textContent.includes('Concrete work')");
        await evaluate('history.back()');
        await ready('projects.html');
        for (const page of ['planning.html', 'approval-works.html', 'construction-works.html', 'blog-details.html']) {
            await send('Page.navigate', { url: base + '/' + page });
            await ready(page);
            await waitFor("document.querySelector('#aboutLoader') === null || document.querySelector('#aboutLoader').classList.contains('is-hidden')");
        }
        await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
        assert.equal(await evaluate("matchMedia('(prefers-reduced-motion: reduce)').matches"), true);
        await send('Page.navigate', { url: base + '/index.html?slowintro=1' });
        await ready('index.html');
        await send('Page.reload');
        await waitFor("Boolean(document.querySelector('#logoLoader:not([hidden])'))");
        assert.equal(await evaluate("getComputedStyle(document.querySelector('.logo-loader-image')).animationName"), 'none');
        assert.equal(await evaluate("document.querySelector('#logoLoader').getBoundingClientRect().width <= innerWidth"), true);
        await ready('index.html');
        await evaluate(`['projects.html', 'blogs.html', 'contact.html'].forEach(page =>
            document.querySelector('#mainMenu a[href="' + page + '"]').click())`);
        await waitFor("['/projects.html', '/blogs.html', '/contact.html'].includes(location.pathname) && document.readyState==='complete'");
        assert.equal(await evaluate("getComputedStyle(document.querySelector('main')).opacity"), '1');
        await send('Page.navigate', { url: base + '/index.html' });
        await ready('index.html');
        if (await evaluate("'startViewTransition' in document")) {
            await sleep(500);
            const styles = await evaluate(transitionStyles);
            assert.equal(styles[0], 'none');
            assert.equal(styles[2], 'none');
        }
        await send('Page.navigate', { url: base + '/admin/index.html' });
        await waitFor("location.pathname.endsWith('/admin/index.html') && document.readyState==='complete'");
        assert.equal(await evaluate("Boolean(document.querySelector('link[href*=\"page-transition.css\"]'))"), false);
        await send('Emulation.setScriptExecutionDisabled', { value: true });
        await send('Page.navigate', { url: base + '/index.html' });
        await ready('index.html');
        assert.equal(await evaluate("document.querySelector('#logoLoader').hidden"), true);
    } finally {
        if (socket) socket.close();
        child.kill();
        await new Promise(resolve => child.once('close', resolve));
        await fsp.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
});
