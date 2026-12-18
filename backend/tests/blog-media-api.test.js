'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const client = require('../services/supabase/client');
const auth = require('../middleware/admin-auth');
const r2 = require('../services/cloudflare/r2-client');
const signer = require('@aws-sdk/s3-request-presigner');
const { HeadObjectCommand, GetObjectCommand, CopyObjectCommand, DeleteObjectCommand } = require('@aws-sdk/client-s3');
let operation, asset, failCopy = false, failInsert = false, failMark = false, calls = [];
let fileBytes = Buffer.from('89504e470d0a1a0a00000000','hex');
const assets = new Map();
client.createBackendClient = () => ({
    from: name => {
        assert.ok(['media_assets','team_upload_operations'].includes(name));
        const filters = [];
        let update;
        const execute = () => {
            const row = name === 'media_assets' ? assets.get(filters.find(([key]) => key === 'id')[1]) : operation;
            if (!row || filters.some(([key,value]) => row[key] !== value)) return {data:null};
            if (update) {
                if (failMark && update.status === 'complete') return {error:new Error('mark failed')};
                Object.assign(row,update);
            }
            return {data:{...row}};
        };
        const chain = {
            insert:async value => {
                if (name === 'media_assets') {
                    if (failInsert) return {error:new Error('insert failed')};
                    asset=value; assets.set(value.id,value);
                } else operation={...value,updated_at:new Date().toISOString()};
                return {};
            },
            select:() => chain, update:value => {update=value; return chain;},
            eq:(key,value) => {filters.push([key,value]); return chain;},
            maybeSingle:async () => execute(),
            then:resolve => resolve(execute())
        };
        return chain;
    }
});
auth.authenticateAdmin = async req => req.headers.cookie === 'valid-session' ? {} : null;
signer.getSignedUrl = async () => 'https://upload.example.test/signed';
r2.createR2Client = () => ({bucket:'bucket',publicBaseUrl:'https://media.example.test',client:{
    send:async command => {
        calls.push(command);
        if (command instanceof HeadObjectCommand) return { ContentLength:12, ContentType:'image/png', ETag:'"etag"' };
        if (command instanceof GetObjectCommand) return { Body:{transformToByteArray:async () => fileBytes} };
        if (command instanceof CopyObjectCommand && failCopy) {
            throw Object.assign(new Error('Sensitive upstream URL https://private.example/?signature=secret'), {
                name:'AccessDenied', code:'AccessDenied', $metadata:{httpStatusCode:403}
            });
        }
        return {};
    },destroy() {}
}});
const handler = require('../routes/blog-media');
test('direct media upload stages, validates, copies and registers immutable media', async t => {
    const logs = [];
    t.mock.method(console, 'error', (...args) => logs.push(args));
    process.env.ALLOWED_ORIGIN = 'http://localhost:5500';
    const server = http.createServer((req,res) => handler(req,res));
    await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
    t.after(() => server.close());
    const base = 'http://127.0.0.1:' + server.address().port;
    const headers = {origin:process.env.ALLOWED_ORIGIN,cookie:'valid-session','x-vtf-csrf':'1','content-type':'application/json'};
    async function post(data,extra={}) { const r = await fetch(base+'/api/blog-media',{method:'POST',headers:{...headers,...extra},body:JSON.stringify(data)}); return {status:r.status,body:await r.json()}; }
    assert.equal((await post({action:'prepare',type:'image/png',size:12},{cookie:''})).status,401);
    assert.equal((await post({action:'prepare',type:'image/svg+xml',size:12})).status,400);
    const prepared = await post({action:'prepare',type:'image/png',size:12});
    assert.equal(prepared.status,200);
    assert.match(operation.object_key,/^blog-staging\//);
    const done = await post({action:'complete',id:prepared.body.id,type:'image/png',size:12});
    assert.equal(done.status,201);
    assert.match(asset.object_key,/^blogs\//);
    assert.equal(operation.status,'complete');
    assert.ok(calls.some(c => c instanceof CopyObjectCommand && c.input.CopySourceIfMatch === '"etag"'));
    assert.ok(calls.some(c => c instanceof DeleteObjectCommand));
    const copies = () => calls.filter(c => c instanceof CopyObjectCommand).length;
    const beforeRepeat = copies();
    assert.equal((await post({action:'complete',id:prepared.body.id,type:'image/png',size:12})).status,200);
    assert.equal(copies(),beforeRepeat,'lost successful response must not recopy registered media');
    failCopy = true;
    const retry = await post({action:'prepare',type:'image/png',size:12});
    const failed = await post({action:'complete',id:retry.body.id,type:'image/png',size:12});
    assert.equal(failed.status,503);
    assert.match(failed.body.reference,/^[0-9a-f-]{36}$/);
    assert.equal(logs.at(-1)[1].reference,failed.body.reference);
    assert.equal(logs.at(-1)[1].stage,'copy-upload');
    assert.equal(logs.at(-1)[1].code,'AccessDenied');
    assert.equal(logs.at(-1)[1].status,403);
    assert.doesNotMatch(JSON.stringify(logs) + JSON.stringify(failed.body),/signature|secret|private\.example/);
    assert.equal(operation.status,'pending');
    failCopy = false;
    assert.equal((await post({action:'complete',id:retry.body.id,type:'image/png',size:12})).status,201);

    const metadata = await post({action:'prepare',type:'image/png',size:12});
    const metadataBody = {action:'complete',id:metadata.body.id,type:'image/png',size:12};
    failInsert = true;
    assert.equal((await post(metadataBody)).status,503);
    assert.equal(logs.at(-1)[1].stage,'register-media');
    assert.equal(operation.status,'pending');
    failInsert = false;
    assert.equal((await post(metadataBody)).status,201);

    const marking = await post({action:'prepare',type:'image/png',size:12});
    const markingBody = {action:'complete',id:marking.body.id,type:'image/png',size:12};
    failMark = true;
    assert.equal((await post(markingBody)).status,503);
    assert.equal(logs.at(-1)[1].stage,'complete-upload-operation');
    const beforeMarkRetry = copies();
    failMark = false;
    assert.equal((await post(markingBody)).status,201);
    assert.equal(copies(),beforeMarkRetry,'registered assets must not be overwritten during recovery');

    const interrupted = await post({action:'prepare',type:'image/png',size:12});
    const interruptedBody = {action:'complete',id:interrupted.body.id,type:'image/png',size:12};
    operation.status = 'uploaded';
    const beforeBusy = copies();
    assert.equal((await post(interruptedBody)).status,409,'active worker is protected');
    assert.equal(copies(),beforeBusy);
    operation.updated_at = new Date(Date.now()-11*60*1000).toISOString();
    assert.equal((await post(interruptedBody)).status,201,'expired worker can be recovered');
    assets.delete(interrupted.body.id);
    assert.equal((await post(interruptedBody)).status,409,'deleted media must not be resurrected');

    for (const [bytes, detected] of [
        [Buffer.from('GIF89a'), 'image/gif'],
        [Buffer.alloc(0), 'unknown']
    ]) {
        const invalid = await post({action:'prepare',type:'image/png',size:12});
        fileBytes = bytes;
        const beforeInvalid = copies();
        assert.equal((await post({action:'complete',id:invalid.body.id,type:'image/png',size:12})).status,422);
        assert.equal(logs.at(-1)[1].stage,'verify-upload-content');
        assert.equal(logs.at(-1)[1].code,'INVALID_MEDIA_SIGNATURE');
        assert.equal(logs.at(-1)[1].expectedType,'image/png');
        assert.equal(logs.at(-1)[1].detectedType,detected);
        assert.equal(logs.at(-1)[1].bytesRead,bytes.length);
        assert.equal(copies(),beforeInvalid,'invalid content must not be copied');
        assert.equal(operation.status,'pending');
    }
});
