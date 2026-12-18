'use strict';
const crypto = require('node:crypto');
const { PutObjectCommand, HeadObjectCommand, GetObjectCommand, CopyObjectCommand, DeleteObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const { createBackendClient } = require('../../services/supabase/client');
const { authenticateAdmin } = require('../../middleware/admin-auth');
const { prepare, respond, readJson } = require('../../middleware/auth-http');
const { createR2Client } = require('../../services/cloudflare/r2-client');
const types = { 'image/jpeg':'jpg', 'image/png':'png', 'image/webp':'webp', 'video/mp4':'mp4', 'video/webm':'webm', 'video/quicktime':'mov' };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const maxBytes = 5 * 1024 * 1024 * 1024;
const uploadLeaseMs = 10 * 60 * 1000;
function logFailure(reference, stage, error) {
    const identifier = value => typeof value === 'string' && /^[A-Za-z0-9_.-]{1,80}$/.test(value) ? value : undefined;
    const knownReasons = [
        'Cloudflare R2 configuration is incomplete.',
        'Cloudflare R2 endpoint or public URL is invalid.',
        'Registered media metadata mismatch.',
        'Uploaded media metadata mismatch.',
        'Invalid media content.',
        'Upload finalization lease was lost.'
    ];
    console.error('[blog-media] Request failed.', {
        reference, stage,
        code: identifier(error && error.code),
        name: identifier(error && error.name),
        status: Number.isInteger(error && error.$metadata && error.$metadata.httpStatusCode)
            ? error.$metadata.httpStatusCode : undefined,
        reason: error && knownReasons.includes(error.message) ? error.message : undefined,
        expectedType: error && Object.hasOwn(types, error.expectedType) ? error.expectedType : undefined,
        detectedType: error && ['image/jpeg','image/png','image/webp','video/mp4','video/webm',
            'image/gif','image/avif','image/heic','unknown'].includes(error.detectedType) ? error.detectedType : undefined,
        bytesRead: Number.isSafeInteger(error && error.bytesRead) ? error.bytesRead : undefined
    });
}
function validSignature(type, bytes) {
    if (type === 'image/jpeg') return bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
    if (type === 'image/png') return bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'));
    if (type === 'image/webp') return bytes.length >= 12 && bytes.toString('ascii',0,4) === 'RIFF' && bytes.toString('ascii',8,12) === 'WEBP';
    if (type === 'video/webm') return bytes.subarray(0,4).equals(Buffer.from('1a45dfa3','hex'));
    return bytes.length >= 12 && bytes.toString('ascii',4,8) === 'ftyp';
}
function detectedType(bytes) {
    for (const type of ['image/jpeg','image/png','image/webp','video/webm']) {
        if (validSignature(type, bytes)) return type;
    }
    if (['GIF87a','GIF89a'].includes(bytes.toString('ascii',0,6))) return 'image/gif';
    if (validSignature('video/mp4', bytes)) {
        const brand = bytes.toString('ascii',8,12);
        if (['avif','avis'].includes(brand)) return 'image/avif';
        if (['heic','heix','hevc','hevx','mif1','msf1'].includes(brand)) return 'image/heic';
        return 'video/mp4';
    }
    return 'unknown';
}
module.exports = async function blogMedia(req,res) {
    const method = req.method === 'OPTIONS' ? req.headers['access-control-request-method'] : req.method;
    if (!['GET','POST'].includes(method)) { res.setHeader('Allow','GET, POST, OPTIONS'); return respond(res,405,{error:'Method not allowed.'}); }
    if (!prepare(req,res,method)) return;
    let connection, db, lease;
    const reference = crypto.randomUUID();
    let stage = 'authenticate';
    try {
        if (!await authenticateAdmin(req)) return respond(res,401,{error:'Admin authentication required.'});
        stage = 'database-client';
        db = createBackendClient();
        if (method === 'GET') {
            stage = 'list-media';
            const { data,error } = await db.from('media_assets').select('id,file_name,public_url,content_type,file_size,created_at').eq('category','blogs').order('created_at',{ascending:false});
            if (error) throw error;
            return respond(res,200,data);
        }
        let body;
        try { body = await readJson(req); } catch (error) { return respond(res,error.status || 400,{error:error.message}); }
        if (!body || typeof body !== 'object' || Array.isArray(body)) return respond(res,400,{error:'Invalid media request.'});
        if (body.action === 'prepare') {
            if (Object.keys(body).some(k => !['action','type','size'].includes(k)) ||
                !types[body.type] || !Number.isSafeInteger(body.size) || body.size < 1 || body.size > maxBytes)
                return respond(res,400,{error:'Choose a supported file within the R2 single-upload size limit.'});
            stage = 'prepare-r2-client';
            connection = createR2Client();
            const id = crypto.randomUUID();
            const key = 'blog-staging/' + id + '.' + types[body.type];
            stage = 'create-upload-operation';
            const result = await db.from('team_upload_operations').insert({id,object_key:key,status:'pending'});
            if (result.error) throw result.error;
            stage = 'sign-upload';
            const url = await getSignedUrl(connection.client, new PutObjectCommand({
                Bucket:connection.bucket, Key:key, ContentType:body.type, ContentLength:body.size
            }), { expiresIn:3600 });
            return respond(res,200,{id,url});
        }
        if (body.action === 'complete') {
            if (Object.keys(body).some(k => !['action','id','type','size'].includes(k)) ||
                typeof body.id !== 'string' || !uuid.test(body.id) || !types[body.type] ||
                !Number.isSafeInteger(body.size) || body.size < 1 || body.size > maxBytes)
                return respond(res,400,{error:'Invalid upload details.'});
            const staged = 'blog-staging/' + body.id + '.' + types[body.type];
            stage = 'read-upload-operation';
            const operation = await db.from('team_upload_operations').select('status,updated_at')
                .eq('id',body.id).eq('object_key',staged).maybeSingle();
            if (operation.error) throw operation.error;
            if (!operation.data || !['pending','uploaded','complete'].includes(operation.data.status))
                return respond(res,409,{error:'Upload is unavailable.'});
            const key = 'blogs/' + body.id + '.' + types[body.type];
            async function registeredAsset() {
                stage = 'read-registered-media';
                const result = await db.from('media_assets').select('*').eq('id',body.id).eq('object_key',key)
                    .eq('category','blogs').maybeSingle();
                if (result.error) throw result.error;
                if (result.data && (result.data.content_type !== body.type || Number(result.data.file_size) !== body.size))
                    throw new Error('Registered media metadata mismatch.');
                return result.data;
            }
            if (operation.data.status === 'complete') {
                const existing = await registeredAsset();
                if (!existing) return respond(res,409,{error:'Completed media is no longer available.'});
                return respond(res,200,existing);
            }
            if (operation.data.status === 'uploaded' && Date.parse(operation.data.updated_at) > Date.now() - uploadLeaseMs)
                return respond(res,409,{error:'Upload finalization is already processing. Please retry shortly.'});
            const updatedAt = new Date().toISOString();
            stage = 'claim-upload-operation';
            const claim = await db.from('team_upload_operations').update({status:'uploaded',updated_at:updatedAt})
                .eq('id',body.id).eq('object_key',staged).eq('status',operation.data.status)
                .eq('updated_at',operation.data.updated_at).select('id').maybeSingle();
            if (claim.error) throw claim.error;
            if (!claim.data) return respond(res,409,{error:'Upload finalization is already processing. Please retry shortly.'});
            lease = {id:body.id,updatedAt:updatedAt};
            stage = 'complete-r2-client';
            connection = createR2Client();
            let asset = await registeredAsset();
            // Bound R2 work below the lease duration so an interrupted worker can be recovered safely.
            const options = {abortSignal:AbortSignal.timeout(90000)};
            if (!asset) {
                stage = 'verify-upload-metadata';
                const head = await connection.client.send(new HeadObjectCommand({Bucket:connection.bucket,Key:staged}),options);
                if (head.ContentLength !== body.size || head.ContentType !== body.type || !head.ETag) throw new Error('Uploaded media metadata mismatch.');
                stage = 'verify-upload-content';
                const first = await connection.client.send(new GetObjectCommand({Bucket:connection.bucket,Key:staged,Range:'bytes=0-31',IfMatch:head.ETag}),options);
                const bytes = Buffer.from(await first.Body.transformToByteArray());
                if (!validSignature(body.type,bytes)) {
                    throw Object.assign(new Error('Invalid media content.'), {
                        code:'INVALID_MEDIA_SIGNATURE', expectedType:body.type,
                        detectedType:detectedType(bytes), bytesRead:bytes.length
                    });
                }
                stage = 'copy-upload';
                await connection.client.send(new CopyObjectCommand({Bucket:connection.bucket,Key:key,CopySource:encodeURIComponent(connection.bucket) + '/' + staged.split('/').map(encodeURIComponent).join('/'),CopySourceIfMatch:head.ETag,MetadataDirective:'REPLACE',ContentType:body.type}),options);
                asset = {id:body.id,file_name:body.id + '.' + types[body.type],object_key:key,
                    public_url:connection.publicBaseUrl + '/' + key,content_type:body.type,file_size:body.size,category:'blogs'};
                stage = 'register-media';
                const inserted = await db.from('media_assets').insert(asset);
                if (inserted.error) throw inserted.error;
            }
            stage = 'complete-upload-operation';
            const marked = await db.from('team_upload_operations').update({status:'complete',updated_at:new Date().toISOString()})
                .eq('id',body.id).eq('status','uploaded').eq('updated_at',updatedAt).select('id').maybeSingle();
            if (marked.error) throw marked.error;
            if (!marked.data) throw new Error('Upload finalization lease was lost.');
            lease = null;
            try { await connection.client.send(new DeleteObjectCommand({Bucket:connection.bucket,Key:staged}),options); }
            catch (error) { logFailure(reference, 'cleanup-staging', error); }
            return respond(res,201,asset);
        }
        if (body.action === 'delete' && Object.keys(body).every(k => ['action','id'].includes(k)) && typeof body.id === 'string' && uuid.test(body.id)) {
            stage = 'queue-media-deletion';
            const { data,error } = await db.rpc('blog_queue_media',{p_id:body.id});
            if (error) throw error;
            if (!data) return respond(res,404,{error:'Blog media not found.'});
            return respond(res,200,{queued:true});
        }
        return respond(res,400,{error:'Invalid media request.'});
    } catch (error) {
        if (lease) {
            try {
                const released = await db.from('team_upload_operations').update({status:'pending',updated_at:new Date().toISOString()})
                    .eq('id',lease.id).eq('status','uploaded').eq('updated_at',lease.updatedAt);
                if (released.error) throw released.error;
            } catch (releaseError) { logFailure(reference, 'release-upload-lease', releaseError); }
        }
        logFailure(reference, stage, error);
        if (error.code === 'INVALID_MEDIA_SIGNATURE') {
            return respond(res,422,{
                error:'The uploaded file contents do not match its declared format. Export it as a valid JPG, PNG, WebP, MP4, WebM or MOV file and select it again. Reference: ' + reference,
                reference
            });
        }
        return respond(res,503,{error:'Blog media service is temporarily unavailable. Please try again. Reference: ' + reference, reference});
    } finally { if (connection) connection.client.destroy(); }
};
