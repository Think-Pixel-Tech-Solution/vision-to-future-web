'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const edge = process.env.VTF_TEST_BROWSER || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const root = path.resolve(__dirname,'../../frontend');
const id = '11111111-1111-4111-8111-111111111111';
const other = {id:'22222222-2222-4222-8222-222222222222',title:'Other Draft',slug:'other-draft',
    status:'draft',author:'Author',content_html:'<p>Other content</p>',media:[]};
const imageURL = '/assets/images/team-placeholder.svg';
const videoURL = '/assets/video/approval-service.optimized.mp4';
const articleContent = '<p>Public content</p><p><img src="' + imageURL + '" alt="Inline image"></p>' +
    '<video src="' + videoURL + '" autoplay loop></video>';
function publicPost(legacy) {
    return {id,title:'Public Blog Example',slug:'public-blog-example',status:'published',
        short_description:'Project update summary',
        content_html:articleContent,author:'Author',media:[
            {media_role:'featured',media_type:legacy ? 'video' : 'image',public_url:legacy ? videoURL : imageURL},
            {media_role:'image',media_type:'image',public_url:imageURL},
            {media_role:'image',media_type:'image',public_url:imageURL},
            {media_role:'video',media_type:'video',public_url:videoURL},
            {media_role:'video',media_type:'video',public_url:videoURL}
        ]};
}

test('admin cover validation and draft retry, responsive image and video sections', {timeout:180000}, async t => {
    try { await fs.access(edge); } catch { t.skip('Configured browser unavailable'); return; }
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
            if (req.method === 'GET') return json([{id,file_name:'video.mp4',public_url:videoURL,
                content_type:'video/mp4',file_size:224494}]);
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
            return json([publicPost((req.headers.referer || '').includes('legacy=1'))]);
        }
        const file=path.resolve(root,'.'+decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
        if (!file.startsWith(root+path.sep)) {res.writeHead(403).end();return;}
        try {
            let content=await fs.readFile(file);
            if (file.endsWith('.html')) {
                let html=content.toString().replace('<head>','<head><script>window.VTF_API_BASE_URL=location.origin</script>')
                    .replace(/<script[^>]+src="https?:[^"]+"[^>]*><\/script>/g,'')
                    .replace(/<link[^>]+href="https?:[^"]+"[^>]*>/g,'');
                if (url.pathname === '/blog-preview.html') {
                    const legacy = url.searchParams.has('legacy');
                    html = html.replace('<head>', '<head><script>localStorage.setItem("vtf_blog_preview_v1",JSON.stringify(' +
                        JSON.stringify({title:'Preview',shortDescription:'Project update summary',contentHtml:articleContent,
                            featuredMedia:{source:'asset',type:legacy ? 'video' : 'image',url:legacy ? videoURL : imageURL},
                            additionalMedia:[{source:'asset',type:'image',url:imageURL},{source:'asset',type:'image',url:imageURL}],
                            videoMedia:[{source:'asset',type:'video',url:videoURL},{source:'asset',type:'video',url:videoURL}]}) +
                        '));</script>');
                }
                if (url.searchParams.has('layout')) html=html.replace('</body>',`<script>
                    var playbackStarted=false, playbackTime=0, lightboxChecked=false;
                    window.addEventListener('error',function(event){document.body.dataset.layoutResult='script: '+event.message;clearInterval(layoutTimer);});
                    var layoutTimer=setInterval(function(){
                        var preview=location.pathname.includes('preview');
                        var images=document.getElementById(preview?'previewImages':'blogDetailImageGallery');
                        var videos=document.getElementById(preview?'previewVideos':'blogDetailVideos');
                        var featured=document.getElementById(preview?'previewFeatured':'blogDetailFeaturedMedia');
                        var content=document.getElementById(preview?'previewContent':'blogDetailContent');
                        var intro=document.getElementById(preview?'previewIntro':'blogDetailIntro');
                        var players=[...videos.querySelectorAll('video')];
                        document.body.dataset.layoutResult='waiting: '+players.length+' players; states '+players.map(function(v){return v.readyState+'/'+(v.error?v.error.code:0);}).join(',')+'; playback '+playbackStarted+'; time '+players[0]?.currentTime+'; paused '+players[0]?.paused;
                        if(players.length!==(location.search.includes('legacy')?4:3) ||
                            players.some(function(v){return v.readyState<2;})) return;
                        var errors=[];
                        function check(ok,label){if(!ok)errors.push(label);}
                        check(images.querySelectorAll('img').length===3,'image count');
                        check(!content.querySelector('img,video'),'inline media grouped');
                        check(intro.querySelector('.blog-detail-summary').contains(content),'description beside cover');
                        check(!intro.querySelector('.blog-detail-title'),'title above cover section');
                        check(!images.querySelector('video')&&!videos.querySelector('img'),'separate rows');
                        check(!videos.querySelector('.media-3d-carousel,.media-3d-item'),'no video carousel');
                        check(images.getBoundingClientRect().bottom<=videos.getBoundingClientRect().top,'section overlap');
                        check(document.documentElement.scrollWidth<=innerWidth,'horizontal overflow');
                        check(!featured.querySelector('video'),'no video cover');
                        check(videos.querySelector('h2')?.textContent==='Video Moments','video heading');
                        var grid=videos.querySelector('.blog-video-grid');
                        var expectedColumns=innerWidth>=1200?3:innerWidth>=768?2:1;
                        check(getComputedStyle(grid).gridTemplateColumns.split(' ').length===expectedColumns,'video columns');
                        var summary=document.getElementById(preview?'previewDescription':'blogDetailDescription');
                        check(summary.textContent==='Project update summary','cover summary');
                        check(location.search.includes('legacy') ? featured.hidden : !!featured.querySelector('img'),'cover display');
                        var coverImage=featured.querySelector('img');
                        if(coverImage)check(Math.abs(featured.getBoundingClientRect().width-
                            coverImage.getBoundingClientRect().width)<2,'photo-fitted cover frame');
                        if(coverImage){
                            var coverStyle=getComputedStyle(featured);
                            check(coverStyle.borderTopWidth==='0px'&&coverStyle.paddingTop==='0px'&&
                                coverStyle.boxShadow==='none'&&coverStyle.backgroundColor==='rgba(0, 0, 0, 0)','unframed cover photo');
                        }
                        if(!preview){
                            check(!!images.querySelector('.media-3d-carousel[data-carousel-type=image]'),'image carousel');
                            var carousel=images.querySelector('.media-3d-carousel');
                            check(getComputedStyle(carousel).backgroundColor==='rgb(255, 255, 255)','white gallery background');
                            check(Math.abs(carousel.getBoundingClientRect().width-images.getBoundingClientRect().width)<2,'full-width gallery');
                            check(getComputedStyle(carousel).paddingLeft==='0px'&&getComputedStyle(carousel).paddingRight==='0px','edge-aligned gallery');
                            check(!!images.querySelector('.media-3d-item.is-active'),'active image');
                            check(getComputedStyle(images.querySelector('.media-3d-item')).transitionDuration!=='0s','image transitions');
                            var currentImage=[...images.querySelectorAll('.media-3d-item')].findIndex(function(item){return item.classList.contains('is-active');});
                            check(images.querySelector('.blog-gallery-counter').textContent===(currentImage+1)+' / 3','counter follows active image');
                        }
                        check(!!images.querySelector('.blog-gallery-counter')?.textContent.match(/\\d+ \\/ 3/),'image counter');
                        if(!lightboxChecked){
                            var trigger=images.querySelector('[role=button]');
                            trigger.focus();trigger.click();
                            var lightbox=document.querySelector('.blog-lightbox[open]');
                            check(!!lightbox,'lightbox opens');
                            if(lightbox){
                                check(lightbox.querySelector('.blog-lightbox-caption').textContent==='1 / 3','lightbox counter');
                                lightbox.querySelector('.blog-lightbox-next').click();
                                check(lightbox.querySelector('.blog-lightbox-caption').textContent==='2 / 3','lightbox next');
                                lightbox.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true}));
                                check(lightbox.querySelector('.blog-lightbox-caption').textContent==='1 / 3','lightbox keyboard');
                                lightbox.querySelector('.blog-lightbox-prev').click();
                                check(lightbox.querySelector('.blog-lightbox-caption').textContent==='3 / 3','lightbox wrap');
                                check(getComputedStyle(lightbox.querySelector('img')).objectFit==='contain','lightbox proportions');
                                lightbox.querySelector('.blog-lightbox-close').click();
                                check(!lightbox.open,'lightbox closes');
                                if(!preview)images.querySelector('[data-carousel-nav=next]').click();
                            }
                            lightboxChecked=true;
                            if(errors.length){document.body.dataset.layoutResult=errors.join(';');clearInterval(layoutTimer);}
                            return;
                        }
                        players.forEach(function(v){
                            var style=getComputedStyle(v), box=v.getBoundingClientRect();
                            check(v.controls,'native controls');
                            if(!playbackStarted)check(!v.muted&&v.volume===1,'sound enabled');
                            check(!v.autoplay&&!v.loop,'no automatic playback');
                            check(style.objectFit==='contain','contain video');
                            check(style.transform==='none'&&style.animationName==='none'&&style.transitionDuration==='0s'&&style.filter==='none','no video effects');
                            var frameStyle=getComputedStyle(v.parentElement);
                            check(frameStyle.borderTopStyle==='solid'&&parseFloat(frameStyle.paddingTop)===8,'video frame');
                            check(frameStyle.backgroundColor==='rgb(37, 37, 37)','charcoal frame');
                            check(frameStyle.transform==='none'&&frameStyle.animationName==='none','static video frame');
                            check(style.height==='340px','consistent video dimensions');
                            check(box.left>=0&&box.right<=innerWidth&&box.height>0,'visible video');
                        });
                        if(errors.length){document.body.dataset.layoutResult=errors.join(';');clearInterval(layoutTimer);return;}
                        if(!playbackStarted){
                            var expand=players[0].parentElement.querySelector('.blog-video-expand');
                            check(!!expand,'video expand button');
                            if(expand){
                                var originalVideo=players[0], originalCard=originalVideo.parentElement;
                                expand.click();
                                var viewer=document.querySelector('.blog-video-lightbox[open]');
                                check(!!viewer&&viewer.querySelector('video')===originalVideo,'video viewer opens with same player');
                                if(viewer){
                                    check(getComputedStyle(originalVideo).objectFit==='contain'&&originalVideo.controls,'expanded video controls and proportions');
                                    viewer.querySelector('.blog-lightbox-close').click();
                                    check(originalVideo.parentElement===originalCard&&!viewer.open,'video viewer restores player');
                                }
                            }
                            if(errors.length){document.body.dataset.layoutResult=errors.join(';');clearInterval(layoutTimer);return;}
                            playbackStarted=true;players[0].muted=true;playbackTime=players[0].currentTime;
                            players[0].play().catch(function(e){document.body.dataset.layoutResult='playback: '+e.message;clearInterval(layoutTimer);});
                            return;
                        }
                        if(players[0].currentTime<=playbackTime)return;
                        players[0].pause();
                        clearInterval(layoutTimer);
                        var pageURL=location.href, player=players[0], card=player.parentElement;
                        var expandButton=card.querySelector('.blog-video-expand');
                        async function checkBackClosesVideo(){
                            for(var repeat=0;repeat<2;repeat++){
                                document.body.dataset.layoutResult='opening back test '+repeat;
                                expandButton.click();
                                var openViewer=document.querySelector('.blog-video-lightbox[open]');
                                if(!openViewer)throw new Error('viewer did not reopen');
                                document.body.dataset.layoutResult='waiting for Back '+repeat+'; '+JSON.stringify(history.state);
                                await new Promise(function(resolve){
                                    window.addEventListener('popstate',function(){setTimeout(resolve,0);},{once:true});
                                    history.back();
                                });
                                if(location.href!==pageURL||openViewer.open||player.parentElement!==card||
                                    document.documentElement.style.overflow==='hidden')
                                    throw new Error('Back did not restore blog and player');
                            }
                            document.body.dataset.layoutResult='passed';
                        }
                        checkBackClosesVideo().catch(function(error){document.body.dataset.layoutResult=error.message;});
                    },100);
                </script></body>`);
                if (url.searchParams.has('test')) html=html.replace('</body>',`<script>
                    var step=-3; var timer=setInterval(function(){
                        var save=document.getElementById('saveDraftBtn'), category=document.getElementById('saveCategoryBtn');
                        if(step===-3 && !save.disabled && document.getElementById('blogContentEditor').innerHTML){
                            var cover=document.getElementById('featuredFileInput'), transfer=new DataTransfer();
                            transfer.items.add(new File(['video'],'cover.mp4',{type:'video/mp4'}));
                            cover.files=transfer.files;cover.dispatchEvent(new Event('change'));
                            if(cover.accept.includes('video')||!document.getElementById('adminNotice').textContent.includes('covers must be')){
                                document.body.dataset.blogResult='video-cover-upload-allowed';clearInterval(timer);return;
                            }
                            document.getElementById('openMediaPickerFeatured').click();
                            document.getElementById('mediaTypeTabs').value='video';
                            document.getElementById('mediaTypeTabs').dispatchEvent(new Event('change'));step=-2;
                        } else if(step===-2 && document.querySelector('[data-media-select]')){
                            document.querySelector('[data-media-select]').click();step=-1;
                        } else if(step===-1 && document.getElementById('adminNotice').textContent.includes('Blog covers must be images')){
                            if(document.getElementById('selectedFeaturedMedia').querySelector('video')){
                                document.body.dataset.blogResult='video-cover-library-allowed';clearInterval(timer);return;
                            }
                            step=0;
                        } else if(step===0 && !save.disabled && document.getElementById('blogContentEditor').innerHTML){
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
            else if (file.endsWith('.svg')) res.setHeader('content-type','image/svg+xml');
            else if (file.endsWith('.mp4')) {
                res.setHeader('content-type','video/mp4');
                res.setHeader('accept-ranges','bytes');
                const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
                if (range) {
                    const start = Number(range[1]), end = range[2] ? Number(range[2]) : content.length - 1;
                    res.statusCode = 206;
                    res.setHeader('content-range',`bytes ${start}-${end}/${content.length}`);
                    content = content.subarray(start,end+1);
                }
                res.setHeader('content-length',content.length);
            }
            res.end(content);
        } catch {res.writeHead(404).end();}
    });
    await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
    t.after(() => server.close());
    const base='http://127.0.0.1:'+server.address().port;
    for (const [page,size,expected] of [
        ['admin/index.html?test=1','1280,900',/data-blog-result="saved"/],
        ['blogs.html','390,844',/Public Blog Example/],
        ...['1280,900','768,1024','390,844'].flatMap(size => [
            ['blog-details.html?slug=public-blog-example&layout=1',size,/data-layout-result="passed"/],
            ['blog-preview.html?layout=1',size,/data-layout-result="passed"/]
        ]),
        ['blog-details.html?slug=public-blog-example&layout=1&legacy=1','390,844',/data-layout-result="passed"/],
        ['blog-preview.html?layout=1&legacy=1','390,844',/data-layout-result="passed"/],
        ['blog-details.html?slug=public-blog-example&layout=1&zoom=1','1280,900',/data-layout-result="passed"/]
    ]) {
        const profile=await fs.mkdtemp(path.join(os.tmpdir(),'vtf-blog-browser-'));
        try {
            const html=await new Promise((resolve,reject) => {
                const child=spawn(edge,['--headless','--disable-gpu','--no-first-run','--user-data-dir='+profile,
                    '--force-device-scale-factor='+(page.includes('zoom=1')?'1.25':'1'),
                    '--autoplay-policy=no-user-gesture-required',
                    '--window-size='+size,'--virtual-time-budget=7000','--dump-dom',base+'/'+page],{windowsHide:true});
                const timeout=setTimeout(() => child.kill(),25000);
                let out='',err=''; child.stdout.on('data',d => out+=d); child.stderr.on('data',d => err+=d);
                child.on('error',reject); child.on('close',code => {
                    clearTimeout(timeout);
                    code===0 ? resolve(out) : reject(new Error(page+' ('+size+') failed: '+err));
                });
            });
            assert.ok(expected.test(html),page+' failed; status: '+((html.match(/<[^>]*id="blogLoadStatus"[^>]*>[^<]*/)||[])[0]||'unavailable')+
                '; auth: '+((html.match(/<[^>]*id="adminAuthStatus"[^>]*>[^<]*/)||[])[0]||'unavailable')+
                '; notice: '+((html.match(/<[^>]*id="adminNotice"[^>]*>[^<]*/)||[])[0]||'unavailable')+
                '; layout: '+((html.match(/data-layout-result="[^"]*"/)||[])[0]||'not completed'));
        } finally { await fs.rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200}); }
    }
    assert.equal(saves,2);
    assert.equal(uploads,3);
    assert.equal(posts[0].status,'draft');
});
