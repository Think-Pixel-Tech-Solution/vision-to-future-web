'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const {spawn} = require('node:child_process');
const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const root = path.resolve(__dirname,'../../frontend');

test('overview displays actual API records, charts, errors, empty states and existing navigation only', {timeout:120000}, async t => {
    try {await fs.access(edge);} catch {t.skip('Microsoft Edge unavailable');return;}
    const now = new Date();
    const date = months => new Date(now.getFullYear(),now.getMonth()-months,1,12).toISOString();
    const stages = ['completed','planning','in_progress','on_hold','completed','in_progress','unknown'];
    let projects = stages.map((stage,i) => ({
        id:'project-'+i,name:'Project '+i,location:'City '+i,category:'Residential',lifecycle_status:stage,
        status:stage==='completed' ? 'delivered' : stage==='unknown' ? 'unknown' : 'ongoing',
        created_at:date(i),updated_at:date(i),completion_date:stage==='completed' ? date(0) : null,
        media:i===0 ? [{media_role:'cover',legacy_url:'/assets/images/team-placeholder.svg'}] : [],updates:[]
    }));
    let posts = [
        {id:'blog-1',title:'Published article',slug:'published-article',status:'published',published_at:date(1),updated_at:date(0),media:[]},
        {id:'blog-2',title:'Another article',slug:'another-article',status:'published',published_at:date(2),media:[]},
        {id:'blog-3',title:'Draft article',slug:'draft-article',status:'draft',media:[]}
    ];
    let members = [{id:'member-1',name:'Team One',role:'Engineer',status:'active',updated_at:date(0)},
        {id:'member-2',name:'Team Two',role:'Architect',status:'active',updated_at:date(2)}];
    let projectFailure = false, blogFailure = false, teamFailure = false, cleanupFailure = false;
    const requests = [];
    let packages = [{id:'basic',name:'Basic',price:1500,specs:['First','Second','Third']}];
    const server = http.createServer(async (req,res) => {
        const url = new URL(req.url,'http://localhost');
        const json = (data,status=200) => {res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(data));};
        if (url.pathname.startsWith('/api/')) {
            requests.push(req.method+' '+url.pathname+url.search);
            if (url.pathname==='/api/auth/me') return json({authenticated:true});
            if (url.pathname==='/api/pricing-packages') return json(packages);
            if (url.pathname==='/api/pricing-packages/basic' && req.method==='PUT') {
                const chunks=[];for await(const chunk of req) chunks.push(chunk);
                packages=[{id:'basic',...JSON.parse(Buffer.concat(chunks).toString())}];
                return json(packages[0]);
            }
            if (url.pathname==='/api/projects') {
                await new Promise(resolve => setTimeout(resolve,300));
                return projectFailure ? json({error:'Projects offline'},503) : json({version:'a'.repeat(32),projects});
            }
            if (url.pathname==='/api/team') return teamFailure ? json({error:'Team offline'},503) : json({version:'a'.repeat(32),members});
            if (url.pathname==='/api/blogs') return blogFailure ? json({error:'Blogs offline'},503) : json({version:'a'.repeat(32),posts});
            if (url.pathname==='/api/blog-categories') return json({version:'a'.repeat(32),categories:[]});
            if (url.pathname==='/api/internal/media-cleanup') {
                await new Promise(resolve => setTimeout(resolve,150));
                return cleanupFailure ? json({error:'Cleanup offline'},503) : json({processed:0,failed:0,waiting:0,manualReview:0});
            }
            return json([]);
        }
        const file = path.resolve(root,'.'+decodeURIComponent(url.pathname));
        if (!file.startsWith(root+path.sep)) {res.writeHead(403).end();return;}
        try {
            let content = await fs.readFile(file);
            if (file.endsWith('.html')) content = Buffer.from(content.toString().replace('<head>',
                '<head><script>window.VTF_API_BASE_URL=location.origin</script>'));
            if (file.endsWith('.css')) content = Buffer.from(content.toString()+'\n@view-transition { navigation: none; }');
            res.setHeader('content-type',({'.html':'text/html','.js':'application/javascript','.css':'text/css',
                '.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.woff2':'font/woff2'})[path.extname(file)] || 'application/octet-stream');
            res.end(content);
        } catch {res.writeHead(404).end();}
    });
    await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
    t.after(() => server.close());
    const profile = await fs.mkdtemp(path.join(os.tmpdir(),'vtf-overview-browser-'));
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
    assert.ok(port);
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
        for (let i=0;i<200;i++) {if (await evaluate(expression)) return;await sleep(50);}
        assert.fail('Timed out waiting for '+expression);
    }
    const complete = "document.getElementById('admin-section-dashboard').getAttribute('aria-busy')==='false'";
    async function refresh() {
        await evaluate("document.getElementById('overviewRefresh').click()");
        await waitFor(complete);
    }
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setFocusEmulationEnabled',{enabled:true});
    await send('Network.enable');
    await send('Network.setBlockedURLs',{urls:['https://*']});
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
    await send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/admin/index.html'});
    await waitFor("document.getElementById('overviewTotal')?.classList.contains('ov-skeleton')");
    await waitFor(complete);
    assert.deepEqual(await evaluate(`['overviewTotal','overviewDelivered','overviewOngoing','overviewBlogs','overviewTeam'].map(id=>document.getElementById(id).textContent)`),
        ['7','2','4','2','2']);
    assert.equal(await evaluate("document.querySelectorAll('#overviewRecentProjects tbody tr').length"),5);
    assert.equal(await evaluate("document.querySelector('#overviewRecentProjects tbody tr strong').textContent"),'Project 0');
    assert.equal(await evaluate("document.querySelector('#overviewRecentProjects tbody tr').textContent.includes('City 0')"),true);
    assert.equal(await evaluate("document.querySelector('#overviewRecentProjects img').getAttribute('src').endsWith('team-placeholder.svg')"),true);
    assert.equal(await evaluate("document.querySelectorAll('#overviewGrowthChart [data-chart-tip]').length"),6);
    assert.equal(await evaluate("document.getElementById('overviewStatusLegend').textContent.includes('Unclassified')"),true);
    assert.equal(await evaluate(`Array.from(document.querySelectorAll('.ov-donut-segment')).every(segment=>{
        const bounds=segment.getBoundingClientRect(), chart=segment.ownerSVGElement.getBoundingClientRect();
        return bounds.left>=chart.left && bounds.right<=chart.right && bounds.top>=chart.top && bounds.bottom<=chart.bottom;
    })`),true,'donut segments remain inside the chart after rotation');
    assert.equal(await evaluate("document.getElementById('overviewGrowthLegend').textContent.includes('Projects completed')"),true);
    await evaluate("document.querySelector('#overviewGrowthChart [data-chart-tip]').focus()");
    assert.match(await evaluate("document.getElementById('overviewChartTooltip').textContent"),/created.*completed/,
        JSON.stringify(await evaluate(`({active:document.activeElement.outerHTML.slice(0,200),hidden:document.getElementById('adminDashboard').hidden,
            sectionHidden:document.getElementById('admin-section-dashboard').hidden})`)));
    await evaluate("document.getElementById('overviewRange').value='12';document.getElementById('overviewRange').dispatchEvent(new Event('change'))");
    assert.equal(await evaluate("document.querySelectorAll('#overviewGrowthChart [data-chart-tip]').length"),12);
    assert.equal(await evaluate("document.getElementById('overviewUpdates').textContent.includes('Blog published')"),true);
    assert.equal(await evaluate("document.getElementById('overviewUpdates').textContent.includes('Team member added')"),false);
    assert.equal(await evaluate(`/enquir|media library|media statistics|service management|upload shortcut/i.test(document.getElementById('admin-section-dashboard').textContent)`),false);

    for (const [width,height] of [[320,700],[390,844],[768,1024],[1440,1000]]) {
        await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600});
        await sleep(100);
        assert.ok(await evaluate("document.documentElement.scrollWidth")<=width+1,'no document overflow at '+width);
        if (width===390 && process.env.VTF_OVERVIEW_SCREENSHOT) {
            const image = await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});
            await fs.writeFile(process.env.VTF_OVERVIEW_SCREENSHOT.replace(/\.png$/, '-mobile.png'),Buffer.from(image.data,'base64'));
        }
    }
    await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
    await evaluate("document.getElementById('adminThemeToggle').click()");
    assert.equal(await evaluate("document.documentElement.getAttribute('data-admin-theme')"),'dark');
    assert.equal(await evaluate("getComputedStyle(document.querySelector('#admin-section-dashboard .ov-card')).backgroundColor"),'rgb(21, 41, 66)');
    await evaluate("document.getElementById('adminThemeToggle').click()");
    await evaluate("document.querySelector('.admin-nav-link[data-admin-section=pricing]').click()");
    await waitFor("document.querySelectorAll('[data-pricing-slot=basic] [data-pricing-spec]').length===3");
    await evaluate("document.querySelectorAll('[data-pricing-slot=basic] [data-pricing-move=up]')[1].click()");
    assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('[data-pricing-slot=basic] [data-pricing-spec]')).map(i=>i.value)"),['Second','First','Third']);
    assert.deepEqual(packages[0].specs,['First','Second','Third'],'reordering stays in draft until save');
    const drag = await evaluate(`{const rows=document.querySelectorAll('[data-pricing-slot=basic] [data-pricing-spec-row]');
        const handle=rows[2].querySelector('[data-pricing-drag]').getBoundingClientRect(),target=rows[0].getBoundingClientRect(),middle=rows[1].getBoundingClientRect();
        ({x:handle.left+handle.width/2,y:handle.top+handle.height/2,targetX:target.left+target.width/2,targetY:target.top+2,middleY:middle.top+2})}`);
    await send('Input.dispatchMouseEvent',{type:'mousePressed',x:drag.x,y:drag.y,button:'left',clickCount:1});
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:drag.targetX,y:drag.middleY,button:'left',buttons:1});
    await sleep(50);
    assert.equal(await evaluate("document.querySelectorAll('[data-pricing-slot=basic] .is-dragging').length"),1,'drag continues after crossing an intermediate row');
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:drag.targetX,y:drag.targetY,button:'left',buttons:1});
    await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:drag.targetX,y:drag.targetY,button:'left',clickCount:1});
    assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('[data-pricing-slot=basic] [data-pricing-spec]')).map(i=>i.value)"),['Third','Second','First']);
    await evaluate("document.querySelector('[data-pricing-slot=basic] [data-pricing-save]').click()");
    await waitFor("document.getElementById('pricingAdminNotice').textContent==='Pricing package saved.'");
    assert.deepEqual(packages[0].specs,['Third','Second','First'],'save persists displayed order');
    await evaluate("document.querySelector('[data-pricing-slot=basic] [data-pricing-add-spec]').click()");
    assert.equal(await evaluate("document.querySelectorAll('[data-pricing-slot=basic] [data-pricing-drag]').length"),4);
    await evaluate("document.querySelectorAll('[data-pricing-slot=basic] [data-pricing-remove-spec]')[3].click()");
    assert.equal(await evaluate("document.querySelectorAll('[data-pricing-slot=basic] [data-pricing-spec]').length"),3);
    await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    await sleep(100);
    await evaluate("document.querySelector('[data-pricing-slot=basic] [data-pricing-specs]').scrollIntoView({block:'center',behavior:'instant'})");
    await sleep(100);
    const touch = await evaluate(`{const rows=document.querySelectorAll('[data-pricing-slot=basic] [data-pricing-spec-row]');
        const handle=rows[0].querySelector('[data-pricing-drag]').getBoundingClientRect(),target=rows[2].getBoundingClientRect();
        ({x:handle.left+handle.width/2,y:handle.top+handle.height/2,targetX:target.left+target.width/2,targetY:target.bottom-2})}`);
    await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:touch.x,y:touch.y}]});
    await send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:touch.targetX,y:touch.targetY}]});
    await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('[data-pricing-slot=basic] [data-pricing-spec]')).map(i=>i.value)"),['Second','First','Third'],'touch dragging reorders specifications');
    assert.ok(await evaluate("document.documentElement.scrollWidth")<=391,'pricing controls fit mobile width');
    await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
    await evaluate("document.querySelector('.admin-nav-link[data-admin-section=dashboard]').click()");
    for (const [target,focus] of [['projects','projectName'],['add','blogTitle'],['team','teamName']]) {
        await evaluate(`document.querySelector('.ov-actions [data-overview-target="${target}"]').click()`);
        assert.equal(await evaluate(`document.getElementById('admin-section-${target}').hidden`),false,target+' shortcut opens its management form');
        assert.equal(await evaluate('document.activeElement.id'),focus);
        await evaluate("document.querySelector('.admin-nav-link[data-admin-section=dashboard]').click()");
    }
    await evaluate("document.querySelector('.ov-recent-card [data-overview-target=projects]').click()");
    assert.equal(await evaluate("document.getElementById('admin-section-projects').hidden"),false);
    await evaluate("document.querySelector('.admin-nav-link[data-admin-section=dashboard]').click()");
    if (process.env.VTF_OVERVIEW_SCREENSHOT) {
        const image = await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});
        await fs.writeFile(process.env.VTF_OVERVIEW_SCREENSHOT,Buffer.from(image.data,'base64'));
    }
    const before = requests.length;
    await refresh();
    const refreshCalls = requests.slice(before);
    assert.equal(refreshCalls.filter(call => call==='GET /api/projects?admin=1').length,1);
    assert.equal(refreshCalls.filter(call => call==='GET /api/blogs?admin=1').length,1);
    assert.equal(refreshCalls.filter(call => call==='GET /api/team?admin=1').length,1);
    assert.equal(refreshCalls.length,3,'each refresh makes only three data requests');
    const cleanupBefore = requests.filter(call => call==='POST /api/internal/media-cleanup').length;
    await evaluate("document.getElementById('retryMediaCleanupBtn').click();document.getElementById('retryMediaCleanupBtn').click()");
    assert.equal(await evaluate("document.getElementById('retryMediaCleanupBtn').disabled"),true);
    await waitFor("!document.getElementById('retryMediaCleanupBtn').disabled");
    assert.equal(requests.filter(call => call==='POST /api/internal/media-cleanup').length,cleanupBefore+1);
    assert.match(await evaluate("document.getElementById('mediaCleanupStatus').textContent"),/0 completed/);
    cleanupFailure=true;
    await evaluate("document.getElementById('retryMediaCleanupBtn').click()");
    await waitFor("!document.getElementById('retryMediaCleanupBtn').disabled");
    assert.match(await evaluate("document.getElementById('mediaCleanupStatus').textContent"),/Cleanup unavailable: Cleanup offline/);
    cleanupFailure=false;
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
    await refresh();
    await sleep(800);
    assert.equal(await evaluate("document.getElementById('overviewTotal').textContent"),'7');
    assert.equal(await evaluate("getComputedStyle(document.querySelector('.ov-donut-segment')).opacity"),'1');
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    projectFailure=true;
    await refresh();
    assert.equal(await evaluate("document.getElementById('overviewTotal').textContent"),'--');
    assert.equal(await evaluate("document.getElementById('overviewBlogs').textContent"),'2');
    assert.match(await evaluate("document.getElementById('overviewLoadStatus').textContent"),/Projects offline/);
    assert.match(await evaluate("document.getElementById('overviewStatusChart').textContent"),/unavailable/);
    projectFailure=false;blogFailure=true;teamFailure=true;
    await refresh();
    assert.equal(await evaluate("document.getElementById('overviewTotal').textContent"),'7');
    assert.equal(await evaluate("document.getElementById('overviewBlogs').textContent"),'--');
    assert.equal(await evaluate("document.getElementById('overviewTeam').textContent"),'--');
    blogFailure=false;teamFailure=false;
    projects=[{id:'missing',name:'Missing dates <img src=x onerror=alert(1)>',location:'City',status:'delivered',media:[]}];
    posts=[];members=[];
    await refresh();
    assert.equal(await evaluate("document.querySelectorAll('#overviewRecentProjects img').length"),0,'names are escaped');
    assert.match(await evaluate("document.getElementById('overviewRecentProjects').textContent"),/Date unavailable/);
    assert.match(await evaluate("document.getElementById('overviewGrowthNote').textContent"),/no creation date/);
    assert.equal(await evaluate("document.getElementById('overviewGrowthLegend').textContent.includes('completed')"),false);
    projects=[];
    await refresh();
    assert.equal(await evaluate("document.getElementById('overviewTotal').textContent"),'0');
    assert.match(await evaluate("document.getElementById('overviewRecentProjects').textContent"),/No projects yet/);
    assert.match(await evaluate("document.getElementById('overviewUpdates').textContent"),/No dated content updates/);
    assert.deepEqual(exceptions,[]);
});
