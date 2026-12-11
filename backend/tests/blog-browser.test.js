'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const root = path.resolve(__dirname,'../../frontend');
const id = '11111111-1111-4111-8111-111111111111';
const other = {id:'22222222-2222-4222-8222-222222222222',title:'Other Draft',slug:'other-draft',
    status:'draft',author:'Author',content_html:'<p>Other content</p>',media:[]};

test('admin category and draft retry, public pages at desktop and mobile', {timeout:90000}, async t => {
    try { await fs.access(edge); } catch { t.skip('Microsoft Edge unavailable'); return; }
    let saves = 0, uploads = 0, cats = [], posts = [other];
    const server = http.createServer(async (req,res) => {
        const url = new URL(req.url,'http://localhost');
        if (process.env.VTF_TEST_TRACE) console.log(req.method, url.pathname, url.search);
        const json = data => { res.setHeader('content-type','application/json'); res.end(JSON.stringify(data)); };
        if (url.pathname === '/api/auth/me') return json({authenticated:true});
        if (url.pathname === '/api/team') return json({version:'a'.repeat(32),members:[]});
        if (url.pathname === '/api/projects') return json(url.searchParams.has('admin') ? {version:'a'.repeat(32),projects:[]} : []);
        if (url.pathname === '/upload') {
            uploads++;
            for await (const chunk of req) { /* consume test upload */ }
            if (uploads === 2) { res.statusCode=503; res.end(); return; }
            res.end(); return;
        }
        if (url.pathname === '/test.png') { res.setHeader('content-type','image/png'); return res.end(Buffer.from('89504e470d0a1a0a00000000','hex')); }
        if (url.pathname === '/api/blog-media') {
            if (req.method === 'GET') return json([]);
            let raw=''; for await (const chunk of req) raw += chunk;
            const body=JSON.parse(raw);
            if (body.action === 'prepare') return json({id,url:'http://127.0.0.1:'+server.address().port+'/upload'});
            return json({id,file_name:'test.png',public_url:'http://127.0.0.1:'+server.address().port+'/test.png',content_type:'image/png',file_size:12});
        }
        if (url.pathname === '/api/blog-categories') {
            if (req.method === 'POST') {
                let raw=''; for await (const chunk of req) raw += chunk;
                cats=[{id,name:JSON.parse(raw).name}];
            }
            return json(url.searchParams.has('admin') || req.method === 'POST' ? {version:'a'.repeat(32),categories:cats} : cats);
        }
        if (url.pathname === '/api/blogs') {
            if (req.method === 'POST') {
                let raw=''; for await (const chunk of req) raw += chunk;
                saves++;
                if (saves === 1) { res.statusCode=503; return json({error:'Temporary failure'}); }
                posts=[{...JSON.parse(raw).post,id,media:[],updated_at:new Date().toISOString()},other];
                return json({version:'a'.repeat(32),posts});
            }
            if (url.searchParams.has('admin')) return json({version:'a'.repeat(32),posts});
            return json([{id,title:'Public Blog Example',slug:'public-blog-example',status:'published',
                content_html:'<p>Public content</p>',author:'Author',media:[]}]);
        }
        const file=path.resolve(root,'.'+decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
        if (!file.startsWith(root+path.sep)) {res.writeHead(403).end();return;}
        try {
            let content=await fs.readFile(file);
            if (file.endsWith('.html')) {
                let html=content.toString().replace('<head>','<head><script>window.VTF_API_BASE_URL=location.origin</script>')
                    .replace(/<script[^>]+src="https?:[^"]+"[^>]*><\/script>/g,'')
                    .replace(/<link[^>]+href="https?:[^"]+"[^>]*>/g,'');
                if (url.searchParams.has('test')) html=html.replace('</body>',`<script>
                    var step=0; var timer=setInterval(function(){
                        var save=document.getElementById('saveDraftBtn'), category=document.getElementById('saveCategoryBtn');
                        if(step===0 && !save.disabled && document.getElementById('blogContentEditor').innerHTML){
                            document.getElementById('categoryNameInput').value='Construction';
                            document.getElementById('categoryForm').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
                            step=1;
                        } else if(step===1 && !category.disabled && document.getElementById('blogCategory').options.length>1){
                            document.getElementById('blogTitle').value='Draft Browser Article';
                            document.getElementById('blogSlug').value='custom-editorial-slug';
                            document.getElementById('blogAuthor').value='Author';
                            document.getElementById('blogContentEditor').innerHTML='<p>Content</p>';
                            document.getElementById('blogCategory').value='${id}';
                            var input=document.getElementById('additionalImagesInput'), transfer=new DataTransfer();
                            transfer.items.add(new File([new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0])],'test.png',{type:'image/png'}));
                            transfer.items.add(new File([new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0])],'second.png',{type:'image/png'}));
                            input.files=transfer.files; step=2; input.dispatchEvent(new Event('change'));
                        } else if(step===2 && !save.disabled && document.getElementById('adminNotice').textContent.includes('R2 upload failed')){
                            if(document.getElementById('selectedAdditionalImages').querySelectorAll('[data-remove-type=image]').length!==1){
                                document.body.dataset.blogResult='partial-upload-lost';clearInterval(timer);return;
                            }
                            step=3; document.getElementById('retryBlogUploadBtn').click();
                        } else if(step===3 && !save.disabled && document.getElementById('adminNotice').textContent.includes('Media uploaded successfully')){
                            step=4; save.click(); save.click();
                        } else if(step===4 && !save.disabled && document.getElementById('adminNotice').textContent.includes('Temporary failure')){
                            if(document.getElementById('blogTitle').value!=='Draft Browser Article') { document.body.dataset.blogResult='lost'; clearInterval(timer); }
                            else {step=5; save.click(); save.click();}
                        } else if(step===5 && !save.disabled && document.getElementById('adminNotice').textContent.includes('Blog saved as draft')){
                            document.querySelector('[data-action=edit][data-id="${id}"]').click(); step=6;
                        } else if(step===6 && !save.disabled && document.getElementById('blogTitle').value==='Draft Browser Article'){
                            var title=document.getElementById('blogTitle');title.value='Edited title';title.dispatchEvent(new Event('input',{bubbles:true}));
                            if(document.getElementById('blogSlug').value!=='custom-editorial-slug'){
                                document.body.dataset.blogResult='slug-changed';clearInterval(timer);return;
                            }
                            window.VTFAdminUI.confirm=function(){document.body.dataset.discardPrompt='shown';return Promise.resolve(false);};
                            document.querySelector('[data-action=edit][data-id="${other.id}"]').click();step=7;
                        } else if(step===7 && !save.disabled){
                            if(document.body.dataset.discardPrompt!=='shown'||document.getElementById('blogTitle').value!=='Edited title'){
                                document.body.dataset.blogResult='unsaved-edits-lost';clearInterval(timer);return;
                            }
                            window.VTFAdminUI.confirm=function(){return Promise.resolve(true);};
                            document.querySelector('[data-action=edit][data-id="${other.id}"]').click();step=8;
                        } else if(step===8 && !save.disabled && document.getElementById('blogTitle').value==='Other Draft'){
                            window.open=function(url){document.body.dataset.previewUrl=url;};
                            document.querySelector('[data-action=preview][data-id="${other.id}"]').click();
                            if(document.body.dataset.previewUrl!=='../blog-preview.html'||
                                JSON.parse(localStorage.getItem('vtf_blog_preview_v1')).title!=='Other Draft'){
                                document.body.dataset.blogResult='draft-preview-failed';clearInterval(timer);return;
                            }
                            var unnamed=[...document.querySelectorAll('input:not([type=hidden]),select,textarea,[contenteditable=true]')]
                                .filter(function(e){return !e.hidden && !e.labels?.length && !e.getAttribute('aria-label') && !e.getAttribute('aria-labelledby');});
                            document.body.dataset.blogResult=unnamed.length?'unnamed-controls':'saved';clearInterval(timer);
                        }
                    },100);
                </script></body>`);
                content=Buffer.from(html); res.setHeader('content-type','text/html');
            } else if (file.endsWith('.js')) res.setHeader('content-type','application/javascript');
            else if (file.endsWith('.css')) res.setHeader('content-type','text/css');
            res.end(content);
        } catch {res.writeHead(404).end();}
    });
    await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
    t.after(() => server.close());
    const base='http://127.0.0.1:'+server.address().port;
    for (const [page,size,expected] of [
        ['admin/index.html?test=1','1280,900',/data-blog-result="saved"/],
        ['blogs.html','390,844',/Public Blog Example/],
        ['blog-details.html?slug=public-blog-example','1280,900',/Public content/]
    ]) {
        const profile=await fs.mkdtemp(path.join(os.tmpdir(),'vtf-blog-browser-'));
        try {
            const html=await new Promise((resolve,reject) => {
                const child=spawn(edge,['--headless','--disable-gpu','--no-first-run','--user-data-dir='+profile,
                    '--window-size='+size,'--virtual-time-budget=7000','--dump-dom',base+'/'+page],{windowsHide:true});
                const timeout=setTimeout(() => child.kill(),25000);
                let out='',err=''; child.stdout.on('data',d => out+=d); child.stderr.on('data',d => err+=d);
                child.on('error',reject); child.on('close',code => {clearTimeout(timeout); code===0 ? resolve(out) : reject(new Error(err));});
            });
            assert.ok(expected.test(html),page+' failed; status: '+((html.match(/<[^>]*id="blogLoadStatus"[^>]*>[^<]*/)||[])[0]||'unavailable')+
                '; auth: '+((html.match(/<[^>]*id="adminAuthStatus"[^>]*>[^<]*/)||[])[0]||'unavailable')+
                '; notice: '+((html.match(/<[^>]*id="adminNotice"[^>]*>[^<]*/)||[])[0]||'unavailable'));
        } finally { await fs.rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200}); }
    }
    assert.equal(saves,2);
    assert.equal(uploads,3);
    assert.equal(posts[0].status,'draft');
});
