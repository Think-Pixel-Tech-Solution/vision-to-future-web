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
    const files=[{type:'image/png',size:12},{type:'image/png',size:12}], completed=[];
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
    const file={type:'image/png',size:12};
    await assert.rejects(api.addMediaFiles([file]),/Temporary finalization error/);
    assert.equal(completions,2,'one bounded automatic retry');
    fail=false;
    const records=await api.addMediaFiles([file]);
    assert.equal(records.length,1);
    assert.equal(prepares,1);
    assert.equal(puts,1);
    assert.equal(completions,3);
});
