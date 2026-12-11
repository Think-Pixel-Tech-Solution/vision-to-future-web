'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const root = path.resolve(__dirname, '../../frontend');
const record = { id: 'one', name: 'Browser Test Project', location: 'Test City', category: 'Residential',
    status: 'ongoing', lifecycle_status: 'in_progress', progress_percent: 40, media: [], updates: [] };

test('public projects and admin draft save work in a browser', { timeout: 90000 }, async t => {
    try { await fs.access(edge); } catch { t.skip('Microsoft Edge is not available'); return; }
    let saves = 0;
    const server = http.createServer(async (req, res) => {
        const url = new URL(req.url, 'http://localhost');
        if (url.pathname === '/api/auth/me') {
            res.setHeader('content-type', 'application/json');
            res.end(JSON.stringify({ authenticated: true }));
            return;
        }
        if (url.pathname === '/api/team') {
            res.setHeader('content-type', 'application/json');
            res.end(JSON.stringify({ version: 'a'.repeat(32), members: [] }));
            return;
        }
        if (url.pathname === '/api/projects') {
            res.setHeader('content-type', 'application/json');
            if (req.method === 'PUT') {
                let raw = '';
                for await (const chunk of req) raw += chunk;
                const draft = JSON.parse(raw);
                saves++;
                if (saves === 1) {
                    res.statusCode = 503;
                    res.end(JSON.stringify({ error: 'Temporary test failure.' }));
                    return;
                }
                res.end(JSON.stringify({ version: 'b'.repeat(32), projects: draft.projects.map(p => ({
                    ...p, id: '00000000-0000-4000-8000-000000000001', status: 'ongoing', updates: []
                })) }));
            } else if (url.searchParams.has('admin')) res.end(JSON.stringify({ version: 'a'.repeat(32), projects: [] }));
            else res.end(JSON.stringify([record]));
            return;
        }
        const relative = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
        const file = path.resolve(root, '.' + relative);
        if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
        try {
            let content = await fs.readFile(file);
            if (file.endsWith('.html')) {
                content = Buffer.from(content.toString().replace('<head>', '<head><script>window.VTF_API_BASE_URL=location.origin</script>')
                    .replace(/<script[^>]+src="https?:[^"]+"[^>]*><\/script>/g, '')
                    .replace(/<link[^>]+href="https?:[^"]+"[^>]*>/g, ''));
                if (relative === '/index.html') {
                    content = Buffer.from(content.toString().replace('</body>', `<script>
                    window.addEventListener('load', function() {
                        document.getElementById('projectsSummaryGrid').scrollIntoView();
                    });
                    </script></body>`));
                }
                if (url.searchParams.has('admin-test')) {
                    content = Buffer.from(content.toString().replace('</body>', `<script>
                    var state=0; var timer=setInterval(function(){
                        var status=document.getElementById('projectsStatus');
                        var save=document.getElementById('saveProjectsAllBtn');
                        if(state===0 && status.textContent==='No projects saved yet.' && !save.disabled){
                            document.getElementById('projectName').value='Draft Browser Project';
                            document.getElementById('projectLocation').value='Test City';
                            document.getElementById('projectItemForm').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
                            if(document.getElementById('adminProjectsRows').textContent.includes('Draft Browser Project')){
                                state=1; save.click(); save.click();
                            }
                        }
                        if(state===1 && status.textContent.includes('Unable to save') && !save.disabled &&
                            document.getElementById('adminProjectsRows').textContent.includes('Draft Browser Project')){
                            state=2; save.click(); save.click();
                        }
                        if(state===2 && status.textContent.includes('saved successfully')){
                            document.body.setAttribute('data-admin-result','saved'); clearInterval(timer);
                        }
                    },100);
                    </script></body>`));
                }
                res.setHeader('content-type', 'text/html');
            } else if (file.endsWith('.js')) res.setHeader('content-type', 'application/javascript');
            else if (file.endsWith('.css')) res.setHeader('content-type', 'text/css');
            res.end(content);
        } catch { res.writeHead(404).end(); }
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());
    const base = 'http://127.0.0.1:' + server.address().port;
    for (const [page, size, expected] of [['index.html', '1280,900', /Browser Test Project/],
        ['projects.html', '390,844', /Browser Test Project/],
        ['admin/index.html?admin-test=1', '1280,900', /data-admin-result="saved"/]]) {
        const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'vtf-project-browser-'));
        try {
            const html = await new Promise((resolve, reject) => {
                const child = spawn(edge, ['--headless', '--disable-gpu', '--no-first-run',
                    '--user-data-dir=' + profile, '--window-size=' + size, '--virtual-time-budget=5000',
                    '--dump-dom', base + '/' + page], { windowsHide: true });
                let out = '', err = '';
                child.stdout.on('data', data => { out += data; });
                child.stderr.on('data', data => { err += data; });
                child.on('error', reject);
                child.on('close', code => code === 0 ? resolve(out) : reject(new Error('Browser failed: ' + err)));
            });
            assert.ok(expected.test(html), page + ': expected browser result missing; project status: ' +
                ((html.match(/<p id="projectsStatus"[^>]*>[^<]*/)||[])[0] || 'not found'));
        } finally { await fs.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
    }
    assert.equal(saves, 2);
    await checkProjectFocus(base);
});

async function checkProjectFocus(base) {
    const profile = await fs.mkdtemp(path.join(os.tmpdir(),'vtf-project-focus-'));
    const child = spawn(edge,['--headless','--disable-gpu','--no-first-run','--remote-debugging-port=0',
        '--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true});
    const sleep = ms => new Promise(resolve => setTimeout(resolve,ms));
    let socket;
    try {
        let port;
        for (let i=0;i<100;i++) {
            try { port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]); break; }
            catch (error) { if (error.code!=='ENOENT') throw error; await sleep(100); }
        }
        assert.ok(port,'browser debugging port must be available');
        const targets=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
        socket=new WebSocket(targets.find(target => target.type==='page').webSocketDebuggerUrl);
        await new Promise((resolve,reject) => {socket.onopen=resolve;socket.onerror=reject;});
        let sequence=0;
        const pending=new Map();
        socket.onmessage=event => {
            const message=JSON.parse(event.data), task=pending.get(message.id);
            if (!task) return;
            pending.delete(message.id);
            if (message.error) task.reject(new Error(message.error.message));
            else task.resolve(message.result);
        };
        const send=(method,params={}) => new Promise((resolve,reject) => {
            const id=++sequence;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));
        });
        const evaluate=async expression => {
            const result=await send('Runtime.evaluate',{expression,returnByValue:true});
            assert.ok(!result.exceptionDetails,JSON.stringify(result.exceptionDetails));
            return result.result.value;
        };
        async function waitFor(expression) {
            for (let i=0;i<100;i++) {if (await evaluate(expression)) return; await sleep(50);}
            assert.fail('Timed out waiting for '+expression);
        }
        const key=async (key,code,modifiers=0) => {
            await send('Input.dispatchKeyEvent',{type:'keyDown',key,code:key,windowsVirtualKeyCode:code,modifiers});
            await send('Input.dispatchKeyEvent',{type:'keyUp',key,code:key,windowsVirtualKeyCode:code,modifiers});
        };
        await send('Page.enable');
        await send('Network.enable');
        await send('Network.setBlockedURLs',{urls:['https://*']});
        await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
        await send('Page.navigate',{url:base+'/projects.html'});
        await waitFor("document.readyState==='complete' && Boolean(document.querySelector('[data-project-tab=ongoing]'))");
        await evaluate("document.querySelector('[data-project-tab=ongoing]').click()");
        await waitFor("!document.querySelector('#projectsGridWrap').classList.contains('is-switching') && Boolean(document.querySelector('[data-project-open]'))");
        await evaluate("window.testProjectTrigger=document.querySelector('[data-project-open]');testProjectTrigger.focus();testProjectTrigger.click()");
        await waitFor("document.activeElement===document.querySelector('#projectDetailsCloseBtn')");
        assert.equal(await evaluate("document.querySelector('#projects').inert"),true);
        await evaluate(`window.testProjectTabs=[...document.querySelector('#projectDetailsOverlay').querySelectorAll('a[href],button,input,select,textarea,video[controls],[tabindex]')]
            .filter(e=>!e.disabled&&e.tabIndex>=0&&e.getClientRects().length);testProjectTabs[testProjectTabs.length-1].focus()`);
        await key('Tab',9);
        assert.equal(await evaluate('document.activeElement===testProjectTabs[0]'),true,'Tab wraps inside the dialog');
        await key('Tab',9,8);
        assert.equal(await evaluate('document.activeElement===testProjectTabs[testProjectTabs.length-1]'),true,'Shift+Tab wraps inside the dialog');
        await key('Escape',27);
        await waitFor("document.querySelector('#projectDetailsOverlay').hidden");
        assert.equal(await evaluate('document.activeElement===testProjectTrigger'),true,'focus returns to the opener');
        assert.equal(await evaluate("document.querySelector('#projects').inert"),false);
    } finally {
        if (socket) socket.close();
        child.kill();
        await new Promise(resolve => child.exitCode!==null ? resolve() : child.once('close',resolve));
        await fs.rm(profile,{recursive:true,force:true,maxRetries:10,retryDelay:200});
    }
}
