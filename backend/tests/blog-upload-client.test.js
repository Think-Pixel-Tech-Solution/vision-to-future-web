'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function client(fetch) {
    const window = {VTFBlogData:{slugify:value => value,formatBytes:String}};
    vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../../frontend/assets/js/blog/blog-api-data.js'),'utf8'),
        {window,location:{hostname:'example.test',origin:'https://example.test'},fetch});
    return window.VTFBlogData;
}
const response = (data,status=200) => ({ok:status<400,status,json:async () => data});
const asset = id => ({id,file_name:id+'.png',public_url:'https://media.example.test/'+id,
    content_type:'image/png',file_size:12});
const png = () => new Blob([Buffer.from('89504e470d0a1a0a00000000','hex')], {type:'image/png'});

test('save and publish reject video covers without sending a request', async () => {
    const api = client(() => { throw new Error('Unexpected request'); });
    for (const status of ['draft', 'published']) {
        await assert.rejects(api.saveBlog({status,featuredMedia:{type:'video'}}), /Blog covers must be images/);
    }
});

test('partial batches report each completed file and retry only unfinished files', async () => {
    let prepares=0, puts=0, fail=true;
    const api = client(async (url,options) => {
        if (url.startsWith('https://upload.example.test')) {
            puts++;
            return response({},puts===2 && fail ? 503 : 200);
        }
        const body=JSON.parse(options.body);
        if (body.action==='prepare') return response({id:String(++prepares),url:'https://upload.example.test/'+prepares});
        return response(asset(body.id),201);
    });
    const files=[png(),png()], completed=[];
    await assert.rejects(api.addMediaFiles(files,record => completed.push(record)),/R2 upload failed/);
    assert.equal(completed.length,1);
    assert.equal((await api.listMedia()).length,1);
    fail=false;
    await api.addMediaFiles(files.slice(completed.length),record => completed.push(record));
    assert.equal(completed.length,2);
    assert.equal(puts,3);
    assert.equal((await api.listMedia()).length,2);
});

test('finalization retries preserve the operation and do not upload the file again', async () => {
    let prepares=0, puts=0, completions=0, fail=true;
    const api = client(async (url,options) => {
        if (url.startsWith('https://upload.example.test')) { puts++; return response({}); }
        const body=JSON.parse(options.body);
        if (body.action==='prepare') {prepares++; return response({id:'one',url:'https://upload.example.test/one'});}
        completions++;
        if (fail) return response({error:'Temporary finalization error'},503);
        assert.equal(body.id,'one');
        return response(asset(body.id),200);
    });
    const file=png();
    await assert.rejects(api.addMediaFiles([file]),/Temporary finalization error/);
    assert.equal(completions,2,'one bounded automatic retry');
    fail=false;
    const records=await api.addMediaFiles([file]);
    assert.equal(records.length,1);
    assert.equal(prepares,1);
    assert.equal(puts,1);
    assert.equal(completions,3);
});

test('editing a saved blog normalizes mislabeled images before signing, uploading and publishing', async () => {
    for (const status of ['draft','published']) {
        const saved = {id:'existing-blog',title:'Saved blog',slug:'saved-blog',author:'Author',
            content_html:'<p>Existing content</p>',status:'draft',media:[]};
        let uploaded = false, savedPost;
        const api = client(async (url,options) => {
            if (!options.method) {
                if (url.includes('/api/blogs')) return response({version:'a'.repeat(32),posts:[saved]});
                if (url.includes('/api/blog-categories')) return response({version:'a'.repeat(32),categories:[]});
                return response([]);
            }
            if (url === 'https://upload.example.test/image') {
                assert.equal(options.headers['Content-Type'],'image/jpeg');
                assert.equal(options.body.type,'image/webp','the file bytes are not re-encoded');
                uploaded = true;
                return response({});
            }
            const body = JSON.parse(options.body);
            if (body.action === 'prepare') {
                assert.equal(body.type,'image/jpeg');
                return response({id:'new-image',url:'https://upload.example.test/image'});
            }
            if (body.action === 'complete') {
                assert.equal(body.type,'image/jpeg');
                assert.equal(uploaded,true);
                return response({...asset('new-image'),content_type:'image/jpeg'});
            }
            savedPost = body.post;
            return response({version:'b'.repeat(32),posts:[{...saved,...body.post}]});
        });
        await api.load(true);
        const file = new Blob([Buffer.from('ffd8ffe000104a4649460000','hex')],{type:'image/webp'});
        const records = await api.addMediaFiles([file]);
        const post = api.getBlogById(saved.id);
        post.additionalMedia.push({source:'asset',mediaId:records[0].id,type:'image'});
        await api.saveBlog({...post,status});
        assert.equal(savedPost.id,saved.id);
        assert.equal(savedPost.content_html,saved.content_html);
        assert.equal(savedPost.status,status);
        assert.equal(savedPost.media[0].media_asset_id,'new-image');
    }
});

test('unsupported image contents fail before an upload is prepared', async () => {
    const api = client(() => { throw new Error('Unexpected request'); });
    await assert.rejects(api.addMediaFiles([new Blob(['not an image'],{type:'image/png'})]),
        /image contents are not a supported/);
});
