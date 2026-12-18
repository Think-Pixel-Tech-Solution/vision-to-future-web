'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const {spawn} = require('node:child_process');
const sessions = require('../services/authentication/session-service');
const {hashPassword} = require('../services/authentication/password-service');
const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const root = path.resolve(__dirname,'../../frontend');
const records = new Map();
sessions.createSession = async username => {
    const token = crypto.randomBytes(32).toString('hex');
    records.set(token,{username});
    return token;
};
sessions.findSession = async token => records.get(token) || null;
sessions.revokeSession = async token => {records.delete(token);};
const routes = {
    '/api/auth/login':require('../routes/auth/[action]'),
    '/api/auth/me':require('../routes/auth/[action]'),
    '/api/auth/logout':require('../routes/auth/[action]')
};

test('premium login preserves real authentication, retry, sessions and responsive accessibility', {timeout:120000}, async t => {
    try {await fs.access(edge);} catch {t.skip('Microsoft Edge unavailable');return;}
    process.env.ADMIN_USERNAME = 'qa-admin';
    const password = crypto.randomBytes(20).toString('hex');
    process.env.ADMIN_PASSWORD_HASH = await hashPassword(password);
    process.env.NODE_ENV = 'development';
    let loginRequests = 0, serviceFails = false;
    const server = http.createServer(async (req,res) => {
        const url = new URL(req.url,'http://localhost');
        const json = data => {res.setHeader('content-type','application/json');res.end(JSON.stringify(data));};
        if (routes[url.pathname]) {
            if (url.pathname === '/api/auth/login') {
                loginRequests++;
                await new Promise(resolve => setTimeout(resolve,250));
                if (serviceFails) {res.statusCode=503;return json({error:'Authentication is temporarily unavailable.'});}
            }
            return routes[url.pathname](req,res);
        }
        if (url.pathname.startsWith('/api/')) {
            if (url.pathname === '/api/blogs') return json({version:'a'.repeat(32),posts:[]});
            if (url.pathname === '/api/blog-categories') return json({version:'a'.repeat(32),categories:[]});
            if (url.pathname === '/api/projects') return json({version:'a'.repeat(32),projects:[]});
            if (url.pathname === '/api/team') return json({version:'a'.repeat(32),members:[]});
            if (url.pathname === '/api/internal/media-cleanup') return json({processed:0,failed:0,waiting:0,manualReview:0});
            return json([]);
        }
        const file = path.resolve(root,'.'+decodeURIComponent(url.pathname));
        if (!file.startsWith(root+path.sep)) {res.writeHead(403).end();return;}
        try {
            let content = await fs.readFile(file);
            if (file.endsWith('.html')) content = Buffer.from(content.toString().replace('<head>',
                '<head><script>window.VTF_API_BASE_URL=location.origin</script>'));
            // Rapid auth redirects can abort Edge's native cross-document transitions.
            if (file.endsWith('.css')) content = Buffer.from(content.toString()+'\n@view-transition { navigation: none; }');
            res.setHeader('content-type',({'.html':'text/html','.js':'application/javascript','.css':'text/css',
                '.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.woff2':'font/woff2'})[path.extname(file)] || 'application/octet-stream');
            res.end(content);
        } catch {res.writeHead(404).end();}
    });
    await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
    t.after(() => server.close());
    const base = 'http://127.0.0.1:'+server.address().port;
    process.env.ALLOWED_ORIGIN = base;
    const profile = await fs.mkdtemp(path.join(os.tmpdir(),'vtf-login-browser-'));
    const browser = spawn(edge,['--headless','--disable-gpu','--no-first-run','--remote-debugging-port=0',
        '--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true});
    const sleep = ms => new Promise(resolve => setTimeout(resolve,ms));
    let socket;
    t.after(async () => {
        if (socket) socket.close();
        browser.kill();
        await new Promise(resolve => browser.exitCode !== null ? resolve() : browser.once('close',resolve));
        await fs.rm(profile,{recursive:true,force:true,maxRetries:10,retryDelay:200});
    });
    let port;
    for (let i=0;i<100;i++) {
        try {port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);break;}
        catch (error) {if (!['ENOENT','EBUSY'].includes(error.code)) throw error;await sleep(100);}
    }
    assert.ok(port,'browser must start');
    const targets = await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
    socket = new WebSocket(targets.find(target => target.type==='page').webSocketDebuggerUrl);
    await new Promise((resolve,reject) => {socket.onopen=resolve;socket.onerror=reject;});
    let sequence=0;
    const pending = new Map(), exceptions=[];
    socket.onmessage = event => {
        const message = JSON.parse(event.data), task=pending.get(message.id);
        if (task) {
            pending.delete(message.id);
            if (message.error) task.reject(new Error(message.error.message));
            else task.resolve(message.result);
        } else if (message.method==='Runtime.exceptionThrown') exceptions.push(message.params.exceptionDetails);
    };
    const send = (method,params={}) => new Promise((resolve,reject) => {
        const id=++sequence;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));
    });
    const evaluate = async expression => {
        const result = await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
        assert.ok(!result.exceptionDetails,JSON.stringify(result.exceptionDetails));
        return result.result.value;
    };
    async function waitFor(expression) {
        for (let i=0;i<150;i++) {if (await evaluate(expression)) return;await sleep(50);}
        assert.fail('Timed out waiting for '+expression);
    }
    async function navigate(page) {
        await send('Page.navigate',{url:base+page});
        await waitFor('location.pathname==='+JSON.stringify(page)+" && document.readyState==='complete'");
    }
    async function fill(pass) {
        await evaluate(`document.getElementById('adminUsername').value='qa-admin';
            document.getElementById('adminPassword').value=${JSON.stringify(pass)}`);
    }
    async function submit(twice=false) {
        await evaluate(`document.getElementById('adminLoginForm').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
            ${twice ? "document.getElementById('adminLoginForm').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));" : ''}`);
    }
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Network.enable');
    await send('Network.setBlockedURLs',{urls:['https://*']});
    await navigate('/admin/login.html');
    for (const [width,height] of [[320,568],[390,844],[768,1024],[1024,768],[1440,900]]) {
        await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600});
        await sleep(100);
        assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'),true,'no horizontal overflow at '+width);
        assert.equal(await evaluate(`(()=>{const r=document.getElementById('adminLoginButton').getBoundingClientRect();
            return r.width>=180&&r.left>=0&&r.right<=innerWidth;})()`),true,'usable button at '+width);
        assert.equal(await evaluate(`getComputedStyle(document.querySelector('.auth-brand')).display!=='none'`),width>=768);
    }
    assert.equal(await evaluate(`document.images[0].complete&&document.images[0].naturalWidth>0`),true);
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('.auth-photo'),'::before').animationName`),'none');
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('.auth-form-wrap')).animationName`),'none');
    await submit();
    assert.equal(loginRequests,0,'blank credentials must not hit the backend');
    assert.equal(await evaluate("document.activeElement.id"),'adminUsername');
    await fill('invalid-password');
    await evaluate("document.getElementById('showAdminPassword').click()");
    assert.equal(await evaluate("document.getElementById('adminPassword').type"),'text');
    assert.equal(await evaluate("document.getElementById('showAdminPassword').getAttribute('aria-pressed')"),'true');
    await submit(true);
    assert.equal(await evaluate("document.getElementById('adminLoginButton').disabled"),true);
    assert.equal(await evaluate("document.getElementById('adminLoginForm').getAttribute('aria-busy')"),'true');
    await waitFor("document.getElementById('loginNotice').textContent.includes('Invalid username or password')");
    assert.equal(loginRequests,1,'rapid submits send one request');
    assert.equal(await evaluate("document.getElementById('adminPassword').value"),'');
    assert.equal(await evaluate("document.getElementById('adminPassword').type"),'password');
    serviceFails=true;
    await fill(password);
    await submit();
    await waitFor("document.getElementById('loginNotice').textContent.includes('temporarily unavailable')");
    assert.equal(await evaluate("document.getElementById('adminLoginButton').disabled"),false);
    serviceFails=false;
    await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:-1,uploadThroughput:-1});
    await fill(password);
    await submit();
    await waitFor("document.getElementById('loginNotice').textContent.includes('Unable to reach')");
    await send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
    await fill(password);
    await evaluate("document.getElementById('rememberAdminUsername').checked=true");
    await submit(true);
    await waitFor("location.pathname==='/admin/index.html' && !document.getElementById('adminDashboard').hidden");
    assert.equal(records.size,1,'real server login creates one isolated session');
    assert.equal(await evaluate("localStorage.getItem('vtf_admin_remembered_username_v1')"),'qa-admin');
    assert.equal(await evaluate(`Object.values(localStorage).some(value=>value.includes(${JSON.stringify(password)}))`),false);
    const cookies = await send('Network.getCookies',{urls:[base]});
    const cookie = cookies.cookies.find(item => item.name==='vtf_admin_session');
    assert.ok(cookie.httpOnly);
    assert.equal(cookie.sameSite,'Strict');
    await navigate('/admin/index.html');
    await waitFor("!document.getElementById('adminDashboard').hidden");
    await evaluate("document.getElementById('adminLogout').click()");
    await waitFor("!!document.querySelector('.vtf-confirm')");
    await evaluate("document.querySelector('.vtf-confirm__cancel').click()");
    assert.equal(await evaluate("location.pathname"), '/admin/index.html');
    await evaluate("document.getElementById('adminLogout').click()");
    await waitFor("!!document.querySelector('.vtf-confirm')");
    await evaluate("document.querySelector('.vtf-confirm__ok').click()");
    await waitFor("location.pathname==='/admin/login.html' && document.readyState==='complete'");
    assert.equal(records.size,0);
    assert.equal(await evaluate("document.getElementById('adminUsername').value"),'qa-admin');
    await evaluate("document.getElementById('rememberAdminUsername').click()");
    assert.equal(await evaluate("localStorage.getItem('vtf_admin_remembered_username_v1')"),null);
    await fill(password);
    await submit();
    await waitFor("location.pathname==='/admin/index.html' && !document.getElementById('adminDashboard').hidden");
    records.clear();
    await send('Page.navigate',{url:base+'/admin/index.html'});
    await waitFor("location.pathname==='/admin/login.html' && document.readyState==='complete'");
    assert.equal(await evaluate("Boolean(document.getElementById('adminDashboard'))"),false,'expired session returns to login');
    await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
    await sleep(100);
    const accessibility = await send('Accessibility.getFullAXTree');
    assert.equal(accessibility.nodes.filter(node => !node.ignored && ['textbox','button','checkbox'].includes(node.role?.value)
        && !node.name?.value).length,0,'interactive controls have accessible names');
    assert.deepEqual(exceptions,[],'no unhandled browser exceptions');
    if (process.env.VTF_LOGIN_SCREENSHOT) {
        const screenshot = await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});
        await fs.writeFile(process.env.VTF_LOGIN_SCREENSHOT,Buffer.from(screenshot.data,'base64'));
        await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
        await sleep(100);
        const mobile = await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});
        await fs.writeFile(process.env.VTF_LOGIN_SCREENSHOT.replace(/\.png$/i,'-mobile.png'),Buffer.from(mobile.data,'base64'));
    }
});
