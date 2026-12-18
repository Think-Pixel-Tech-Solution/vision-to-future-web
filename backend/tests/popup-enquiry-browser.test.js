'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {spawn}=require('node:child_process');
const edge='C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const root=path.resolve(__dirname,'../../frontend');

test('shared enquiry popup supports session entry, every quote, validation, safe retries and contact compatibility', {timeout:120000},async t=>{
    try {await fs.access(edge);} catch {t.skip('Microsoft Edge unavailable');return;}
    const emails=[],requests=[];
    let failEmail=false;
    require.cache[require.resolve('resend')]={exports:{Resend:class {
        constructor() {this.emails={send:async(payload,options)=>{
            emails.push({payload,options});
            await new Promise(resolve=>setTimeout(resolve,150));
            return failEmail ? {error:{name:'provider_error',statusCode:500}} : {data:{id:'accepted'}};
        }};}
    }}};
    const handler=require('../routes/enquiries');
    process.env.RESEND_API_KEY='isolated-test';process.env.RESEND_FROM_EMAIL='from@example.test';
    process.env.ENQUIRY_RECEIVER_EMAIL='company@example.test';
    const server=http.createServer(async(req,res)=>{
        const url=new URL(req.url,'http://localhost');
        if(url.pathname==='/api/enquiries') {
            const chunks=[];for await(const chunk of req) chunks.push(chunk);
            req.body=JSON.parse(Buffer.concat(chunks).toString());
            requests.push(req.body);
            return handler(req,res);
        }
        if(url.pathname.startsWith('/api/')) {
            res.setHeader('content-type','application/json');
            return res.end(JSON.stringify({version:'a'.repeat(32),projects:[],members:[],posts:[],categories:[],packages:[],stats:[]}));
        }
        const file=path.resolve(root,'.'+decodeURIComponent(url.pathname));
        if(!file.startsWith(root+path.sep)) {res.writeHead(403).end();return;}
        try {
            let content=await fs.readFile(file);
            if(file.endsWith('.html')) content=Buffer.from(content.toString().replace('<head>','<head><script>window.VTF_API_BASE_URL=location.origin</script>'));
            if(file.endsWith('.css')) content=Buffer.from(content.toString()+'\n@view-transition {navigation:none;}');
            res.setHeader('content-type',({'.html':'text/html','.js':'application/javascript','.css':'text/css','.jpg':'image/jpeg',
                '.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'})[path.extname(file)]||'application/octet-stream');
            res.end(content);
        } catch {res.writeHead(404).end();}
    });
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const origin='http://127.0.0.1:'+server.address().port;process.env.ALLOWED_ORIGIN=origin;
    t.after(()=>server.close());
    const profile=await fs.mkdtemp(path.join(os.tmpdir(),'vtf-popup-browser-'));
    const browser=spawn(edge,['--headless','--disable-gpu','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true});
    const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    let socket;
    t.after(async()=>{
        if(socket) socket.close();browser.kill();
        await new Promise(resolve=>browser.exitCode!==null ? resolve() : browser.once('close',resolve));
        await fs.rm(profile,{recursive:true,force:true,maxRetries:10,retryDelay:200});
    });
    let port;
    for(let i=0;i<100;i++) {
        try {port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);break;}
        catch(error) {if(!['ENOENT','EBUSY'].includes(error.code)) throw error;await sleep(100);}
    }
    assert.ok(port);
    const targets=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();
    socket=new WebSocket(targets.find(target=>target.type==='page').webSocketDebuggerUrl);
    await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
    const pending=new Map(),exceptions=[];let sequence=0;
    socket.onmessage=event=>{
        const message=JSON.parse(event.data),task=pending.get(message.id);
        if(task) {pending.delete(message.id);if(message.error) task.reject(new Error(message.error.message));else task.resolve(message.result);}
        else if(message.method==='Runtime.exceptionThrown') exceptions.push(message.params.exceptionDetails);
        else if(message.method==='Fetch.requestPaused') send('Fetch.failRequest',{requestId:message.params.requestId,errorReason:'ConnectionFailed'});
    };
    const send=(method,params={})=>new Promise((resolve,reject)=>{
        const id=++sequence;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));
    });
    const evaluate=async expression=>{
        const result=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
        assert.ok(!result.exceptionDetails,JSON.stringify(result.exceptionDetails));return result.result.value;
    };
    async function waitFor(expression) {
        for(let i=0;i<200;i++) {if(await evaluate(expression)) return;await sleep(50);}
        assert.fail('Timed out: '+expression+' '+JSON.stringify(await evaluate(`({active:document.activeElement.outerHTML.slice(0,150),
            popup:document.getElementById('vtf-project-enquiry')?.className,step:document.getElementById('ep-step-label')?.textContent,
            busy:document.querySelector('.ep-next')?.disabled,error:document.querySelector('.ep-submit-error')?.textContent})`)));
    }
    const open="document.getElementById('vtf-project-enquiry')?.open";
    const closed="document.getElementById('vtf-project-enquiry') && !document.getElementById('vtf-project-enquiry').open";
    const click=selector=>evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
    const fill=(name,value)=>evaluate(`{const input=document.querySelector('#ep-form [name="${name}"]');input.value=${JSON.stringify(value)};input.dispatchEvent(new Event('input',{bubbles:true}));}`);
    const choose=(name,value)=>click(`#ep-form input[name="${name}"][value="${value}"]`);
    const submit=()=>evaluate("document.getElementById('ep-form').requestSubmit()");
    const step=n=>waitFor(`document.getElementById('ep-step-label').textContent.startsWith('Step ${n} ')`);
    async function journey() {
        await fill('name','Arun Kumar');await submit();await step(2);
        await fill('city','Madurai');await submit();await step(3);
        await fill('email','arun@gmail.com');await fill('phone','+91 9876543210');await submit();await step(4);
        await choose('mainService','Construction Works');await submit();await step(5);
        await choose('subService','Residential Building');await fill('message','Planning a two-floor home.');
    }
    await send('Page.enable');await send('Runtime.enable');await send('Network.enable');
    await send('Emulation.setFocusEmulationEnabled',{enabled:true});
    await send('Network.setBlockedURLs',{urls:['https://*']});
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
    await send('Page.navigate',{url:origin+'/approval-works.html'});await waitFor(open);
    assert.equal(await evaluate("sessionStorage.getItem('vtf_project_enquiry_seen_v1')"),'1');
    assert.equal(await evaluate("document.body.style.overflow"),'hidden');
    assert.equal(await evaluate("document.querySelectorAll('#vtf-project-enquiry').length"),1);
    assert.equal(await evaluate("document.querySelector('#vtf-project-enquiry .ep-brand')"),null);
    assert.ok(await evaluate("document.getElementById('vtf-project-enquiry').getBoundingClientRect().width")<=580);
    assert.equal(await evaluate("document.querySelector('.ep-next').textContent"),'Next \u2192');
    await click('.ep-close');await waitFor(closed);
    assert.equal(await evaluate("document.body.style.overflow"),'');
    await send('Page.navigate',{url:origin+'/planning.html'});
    await waitFor("!!window.VTFEnquiryPopup");await sleep(1400);assert.equal(await evaluate(open),false);
    const quoteBefore=await evaluate("document.querySelector('.btn-quote').outerHTML");
    await click('.btn-quote');await waitFor(open);await step(1);
    assert.equal(await evaluate("document.querySelector('.btn-quote').outerHTML"),quoteBefore);
    await submit();assert.match(await evaluate("document.getElementById('ep-error-name').textContent"),/full name/);
    await fill('name','12');await submit();await step(1);
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
    const firstAnimation = await evaluate("getComputedStyle(document.querySelector('.ep-question')).animationName");
    await fill('name','Arun Kumar');await submit();await step(2);
    const secondAnimation = await evaluate("getComputedStyle(document.querySelector('.ep-question')).animationName");
    assert.notEqual(firstAnimation,secondAnimation,'consecutive forward transitions restart the animation');
    await fill('city','Madurai');await submit();await step(3);
    assert.equal(await evaluate("getComputedStyle(document.querySelector('.ep-question')).animationName"),firstAnimation);
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    await fill('email','customer@gmail');await fill('phone','1111111111');await submit();
    assert.match(await evaluate("document.getElementById('ep-error-email').textContent"),/valid email/);
    assert.match(await evaluate("document.getElementById('ep-error-phone').textContent"),/Indian/);
    await fill('email','arun@gmail.com');await fill('phone','919876543210');await submit();await step(4);
    await choose('mainService','Other');await submit();await step(4);
    assert.match(await evaluate("document.getElementById('ep-error-customMainService').textContent"),/Describe/);
    await fill('customMainService','Solar Installation');await submit();await step(5);
    await choose('subService','Other');await submit();await step(5);
    await fill('customSubService','Rooftop Installation');
    await click('.ep-back');await step(4);
    assert.equal(await evaluate("document.getElementById('ep-customMainService').value"),'Solar Installation');
    await choose('mainService','Planning & Design');await submit();await step(5);
    assert.equal(await evaluate("document.querySelector('#ep-form [name=subService]:checked')===null"),true);
    await choose('subService','Other');
    assert.equal(await evaluate("document.getElementById('ep-customSubService').value"),'','changing main service clears dependent custom values');
    await fill('customSubService','Special Drawing');await fill('message','Two-floor house');
    for(let i=0;i<18;i++) {
        await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9,modifiers:i%2 ? 8 : 0});
        await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
        assert.equal(await evaluate("document.getElementById('vtf-project-enquiry').contains(document.activeElement)"),true,'focus stays inside the modal');
    }
    for(const [width,height] of [[320,700],[390,844],[768,1024],[1440,1000]]) {
        await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600});await sleep(100);
        assert.ok(await evaluate("document.documentElement.scrollWidth")<=width+1,'page width '+width);
        assert.equal(await evaluate("{const d=document.getElementById('vtf-project-enquiry');d.scrollWidth<=d.clientWidth+1}"),true,'popup width '+width);
        await evaluate("document.getElementById('vtf-project-enquiry').scrollTop=10000");
        assert.equal(await evaluate("{const d=document.getElementById('vtf-project-enquiry').getBoundingClientRect(), b=document.querySelector('.ep-close').getBoundingClientRect();b.top>=d.top && b.bottom<=d.bottom}"),true,'close remains accessible while scrolling '+width);
        await evaluate("document.getElementById('vtf-project-enquiry').scrollTop=0");
        if(process.env.VTF_POPUP_SCREENSHOT && width===390) {
            const image=await send('Page.captureScreenshot',{format:'png'});
            await fs.writeFile(process.env.VTF_POPUP_SCREENSHOT.replace(/\.png$/,'-mobile.png'),Buffer.from(image.data,'base64'));
        }
    }
    if(process.env.VTF_POPUP_SCREENSHOT) {
        const image=await send('Page.captureScreenshot',{format:'png'});
        await fs.writeFile(process.env.VTF_POPUP_SCREENSHOT,Buffer.from(image.data,'base64'));
    }
    await send('Network.setBlockedURLs',{urls:['https://*','*/api/enquiries']});
    await submit();await waitFor("document.querySelector('.ep-next').textContent==='Retry Enquiry'");
    assert.equal(await evaluate("document.getElementById('ep-message').value"),'Two-floor house');
    assert.equal(await evaluate("document.querySelector('.ep-success').hidden"),true);
    await send('Network.setBlockedURLs',{urls:['https://*']});
    failEmail=true;await submit();await waitFor("document.querySelector('.ep-next').textContent==='Retry Enquiry' && !document.querySelector('.ep-next').disabled");
    assert.match(await evaluate("document.querySelector('.ep-submit-error').textContent"),/could not send/);
    const failed=requests.at(-1);
    failEmail=false;const before=requests.length;
    await evaluate("document.getElementById('ep-form').requestSubmit();document.getElementById('ep-form').requestSubmit()");
    assert.equal(await evaluate("document.querySelector('.ep-next').disabled"),true);
    await waitFor("!document.querySelector('.ep-success').hidden");
    assert.equal(requests.length,before+1);
    assert.deepEqual(requests.at(-1),failed,'retry preserves submission identity and data');
    assert.equal(requests.at(-1).source,'Get Quote Button');
    await click('.ep-done');await waitFor(closed);
    assert.equal(await evaluate("document.body.style.overflow"),'');
    await click('.btn-quote');await waitFor(open);await step(1);
    assert.equal(await evaluate("document.getElementById('ep-name').value"),'');
    await journey();
    await send('Fetch.enable',{patterns:[{urlPattern:'*/api/enquiries',requestStage:'Response'}]});
    const emailBefore=emails.length;
    await submit();await waitFor("document.querySelector('.ep-next').textContent==='Retry Enquiry'");
    await send('Fetch.disable');
    await submit();await waitFor("!document.querySelector('.ep-success').hidden");
    assert.equal(emails.length,emailBefore+1,'lost accepted response retry does not send a second email');
    await click('.ep-done');await waitFor(closed);
    await click('.btn-quote');await waitFor(open);
    await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await waitFor(closed);
    assert.equal(await evaluate("document.activeElement.classList.contains('btn-quote')"),true);
    await click('.btn-quote');await waitFor(open);
    await send('Input.dispatchMouseEvent',{type:'mousePressed',x:1,y:1,button:'left',clickCount:1});
    await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:1,y:1,button:'left',clickCount:1});await waitFor(closed);
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
    await click('.btn-quote');await waitFor(open);
    await click('.ep-close');
    assert.equal(await evaluate("document.getElementById('vtf-project-enquiry').classList.contains('ep-closing')"),true);
    await waitFor(closed);
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    for(const page of ['index','about','planning','approval-works','construction-works','projects','contact','blogs','blog-details']) {
        await send('Page.navigate',{url:origin+'/'+page+'.html'});await waitFor("!!window.VTFEnquiryPopup");
        assert.equal(await evaluate(open),false,page+' session dismissal survives navigation');
        const buttons=await evaluate(`Array.from(document.querySelectorAll('a,button')).filter(b=>/\\bget\\s+(?:(?:a|free)\\s+)*(?:quote)\\b/i.test(b.textContent)).length`);
        assert.ok(buttons>0,page);
        for(let i=0;i<buttons;i++) {
            await evaluate(`Array.from(document.querySelectorAll('a,button')).filter(b=>/\\bget\\s+(?:(?:a|free)\\s+)*(?:quote)\\b/i.test(b.textContent))[${i}].click()`);
            await waitFor(open);await step(1);
            assert.equal(await evaluate("document.querySelectorAll('#vtf-project-enquiry').length"),1);
            await click('.ep-close');await waitFor(closed);
        }
    }
    await send('Page.navigate',{url:origin+'/contact.html'});await waitFor("!!window.VTFEnquiryPopup");
    await evaluate(`{const f=document.getElementById('contactForm');for(const [key,value] of Object.entries({name:'Existing Customer',email:'customer@gmail.com',phone:'9876543210',city:'Madurai',service:'Planning',message:'Existing contact works'}))f.elements[key].value=value;f.requestSubmit();}`);
    await waitFor("document.querySelector('.enquiry-dialog.is-success')?.open");
    assert.equal(requests.at(-1).kind,undefined,'legacy contact uses its unchanged payload');
    await click('.enquiry-dialog-action');
    await evaluate("sessionStorage.removeItem('vtf_project_enquiry_seen_v1')");
    await send('Page.navigate',{url:origin+'/approval-works.html'});await waitFor(open);
    await journey();await submit();await waitFor("!document.querySelector('.ep-success').hidden");
    assert.equal(requests.at(-1).source,'Website Enquiry Popup');
    const successAt=Date.now();
    await sleep(1500);
    assert.equal(await evaluate(open),true,'success remains visible before two seconds');
    await waitFor(closed);
    assert.ok(Date.now()-successAt>=1900,'successful submission automatically closes after two seconds');
    assert.equal(await evaluate("document.body.style.overflow"),'');
    await send('Page.navigate',{url:origin+'/index.html'});await waitFor("!!window.VTFEnquiryPopup");
    await evaluate(`{const f=document.getElementById('contactForm');for(const [key,value] of Object.entries({name:'Homepage Customer',email:'customer@gmail.com',phone:'9876543210',city:'Madurai',service:'Planning',message:'Homepage contact unchanged'}))f.elements[key].value=value;f.requestSubmit();}`);
    await waitFor("document.querySelector('.enquiry-dialog.is-success')?.open");
    assert.equal(requests.at(-1).kind,undefined,'homepage contact keeps its existing submission flow');
    assert.deepEqual(exceptions,[]);
});
