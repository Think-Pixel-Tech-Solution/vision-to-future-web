'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const client = require('../services/supabase/client');
const auth = require('../middleware/admin-auth');
let stored, saveError;
client.createBackendClient = () => ({
    rpc: async (name, args) => {
        if (name === 'blog_snapshot') return { data: { version:'a'.repeat(32), posts: args.p_admin ? stored : stored.filter(p => p.status === 'published') } };
        if (args.p_version !== 'a'.repeat(32)) return { error:{code:'40001'} };
        if (saveError) return {error:saveError};
        stored = [args.p_post];
        return { data:{version:'b'.repeat(32),posts:stored} };
    }
});
auth.authenticateAdmin = async req => req.headers.cookie === 'valid-session' ? {} : null;
const blogs = require('../routes/blogs');
test('blogs restrict drafts and sanitize content before publication', async t => {
    process.env.ALLOWED_ORIGIN = 'http://localhost:5500';
    stored = [{ id:'private', title:'Draft', status:'draft', content_html:'x', media:[] },
        { id:'public', title:'Public', status:'published', content_html:'<p>Text</p><script>bad()</script>', media:[], legacy_id:'secret' }];
    const server = http.createServer((req,res) => blogs(req,res));
    await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
    t.after(() => server.close());
    const base = 'http://127.0.0.1:' + server.address().port;
    async function request(url, options) { const r = await fetch(base + url,options); return {status:r.status,body:await r.json()}; }
    const result = await request('/api/blogs');
    assert.equal(result.body.length,1);
    assert.equal(result.body[0].legacy_id,undefined);
    assert.equal(result.body[0].content_html,'<p>Text</p>');
    assert.equal((await request('/api/blogs?admin=1')).status,401);
    const post = {id:null,title:'Article',slug:'article',short_description:'',content_html:'<p>Safe</p><img src=x onerror=alert(1)>',
        category_id:null,author:'Author',status:'published',seo_title:'',seo_description:'',media:[]};
    const headers = {origin:process.env.ALLOWED_ORIGIN,cookie:'valid-session','x-vtf-csrf':'1','content-type':'application/json'};
    const save = (version,extra={}) => request('/api/blogs',{method:'POST',headers:{...headers,...extra},body:JSON.stringify({action:'save',post,version})});
    assert.equal((await save('a'.repeat(32),{cookie:''})).status,401);
    assert.equal((await save('a'.repeat(32),{'x-vtf-csrf':''})).status,403);
    assert.equal((await save('c'.repeat(32))).status,409);
    assert.equal((await save('a'.repeat(32))).status,200);
    assert.doesNotMatch(stored[0].content_html,/onerror/);
    post.media = [{id:null,media_asset_id:'11111111-1111-4111-8111-111111111111',role:'featured',type:'video'}];
    assert.equal((await save('a'.repeat(32))).status,400,'video covers are rejected');
    post.media[0].type = 'image';
    assert.equal((await save('a'.repeat(32))).status,200,'image covers remain supported');
    post.media[0].role = 'video';
    post.media[0].type = 'video';
    assert.equal((await save('a'.repeat(32))).status,200,'content videos remain supported');
    saveError = {code:'23505',message:'Slug already exists'};
    assert.match((await save('a'.repeat(32))).body.error,/slug is already in use/);
    saveError = {code:'23505',message:'duplicate key value violates unique constraint "one_featured_per_blog"'};
    const conflict = await save('a'.repeat(32));
    assert.equal(conflict.status,409);
    assert.doesNotMatch(conflict.body.error,/slug is already in use|one_featured_per_blog/);
    assert.match(conflict.body.error,/media conflicts/);
    saveError = undefined;
});
