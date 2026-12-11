'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const { Transform } = require('node:stream');
const { PutObjectCommand, GetObjectCommand } = require('@aws-sdk/client-s3');
const { createBackendClient } = require('../../services/supabase/client');
const { authenticateAdmin } = require('../../middleware/admin-auth');
const { prepare, respond } = require('../../middleware/auth-http');
const { createR2Client } = require('../../services/cloudflare/r2-client');

const types = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

function isImage(type, bytes) {
    if (type === 'image/jpeg') return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    if (type === 'image/png') return bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'));
    return type === 'image/webp' && bytes.length >= 12 &&
        bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
}

async function handleImage(req, res, category) {
    const method = req.method === 'OPTIONS' ? req.headers['access-control-request-method'] : req.method;
    if (!['GET', 'POST'].includes(method)) {
        res.setHeader('Allow', 'GET, POST, OPTIONS');
        return respond(res, 405, { error: 'Method not allowed.' });
    }
    if (!prepare(req, res, method)) return;
    let dir;
    let connection;
    let operation;
    let db;
    try {
        if (!await authenticateAdmin(req)) return respond(res, 401, { error: 'Admin authentication required.' });
        if (method === 'GET') {
            const id = new URL(req.url, 'http://localhost').searchParams.get('id') || '';
            if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
                return respond(res, 400, { error: 'Invalid image identifier.' });
            }
            db = createBackendClient();
            const result = await db.from('media_assets').select('object_key,content_type').eq('id', id).eq('category', category).maybeSingle();
            if (result.error) throw result.error;
            if (!result.data) return respond(res, 404, { error: category === 'team' ? 'Team image not found.' : 'Project image not found.' });
            if (!types[result.data.content_type]) throw new Error('Unsupported stored image type.');
            connection = createR2Client();
            const object = await connection.client.send(new GetObjectCommand({ Bucket: connection.bucket, Key: result.data.object_key }));
            res.setHeader('Content-Type', result.data.content_type);
            res.setHeader('X-Content-Type-Options', 'nosniff');
            await pipeline(object.Body, res);
            return;
        }
        const type = String(req.headers['content-type'] || '').toLowerCase();
        const length = Number(req.headers['content-length']);
        if (!types[type] || !Number.isSafeInteger(length) || length < 1) {
            return respond(res, 400, { error: 'Upload a JPEG, PNG or WebP image with a known content length.' });
        }
        if (length > MAX_IMAGE_BYTES) {
            return respond(res, 413, { error: 'Image must be 4 MiB or smaller.' });
        }
        db = createBackendClient();
        connection = createR2Client();
        const id = crypto.randomUUID();
        const objectKey = category + '/' + id + '.' + types[type];
        operation = { id, object_key: objectKey, status: 'pending' };
        const created = await db.from('team_upload_operations').insert(operation);
        if (created.error) throw created.error;

        dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'vtf-team-'));
        const file = path.join(dir, 'upload');
        let size = 0;
        let signature = Buffer.alloc(0);
        const counter = new Transform({
            transform(chunk, encoding, callback) {
                size += chunk.length;
                if (size > length) return callback(new Error('Invalid upload length.'));
                if (signature.length < 12) signature = Buffer.concat([signature, chunk.subarray(0, 12 - signature.length)]);
                callback(null, chunk);
            }
        });
        await pipeline(req, counter, fs.createWriteStream(file, { flags: 'wx' }));
        if (size !== length || !isImage(type, signature)) {
            const failed = await db.from('team_upload_operations').update({ status: 'failed', last_error: 'Invalid image content.', updated_at: new Date().toISOString() }).eq('id', id);
            if (failed.error) throw failed.error;
            operation = null;
            return respond(res, 400, { error: 'Image content is invalid.' });
        }
        await connection.client.send(new PutObjectCommand({
            Bucket: connection.bucket, Key: objectKey, Body: fs.createReadStream(file),
            ContentLength: size, ContentType: type
        }));
        const marked = await db.from('team_upload_operations').update({ status: 'uploaded', updated_at: new Date().toISOString() }).eq('id', id);
        if (marked.error) throw marked.error;
        const publicUrl = connection.publicBaseUrl + '/' + objectKey;
        const finished = await db.rpc(category === 'team' ? 'team_finish_upload' : 'project_finish_upload', {
            p_id: id, p_file_name: id + '.' + types[type], p_object_key: objectKey,
            p_public_url: publicUrl, p_content_type: type, p_file_size: size
        });
        if (finished.error) throw finished.error;
        operation = null;
        return respond(res, 201, { id, public_url: publicUrl });
    } catch (error) {
        if (operation && db) {
            try {
                const result = await db.from('team_upload_operations').update({
                    status: 'failed', last_error: 'Upload or metadata registration failed.', updated_at: new Date().toISOString()
                }).eq('id', operation.id).in('status', ['pending', 'uploaded']);
                if (result.error) console.error('[team-image] Could not update upload operation state.');
            } catch (stateError) {
                console.error('[team-image] Could not update upload operation state.');
            }
        }
        console.error('[team-image] Upload or service unavailable.');
        if (!res.headersSent && !res.destroyed) respond(res, 503, { error: category === 'team' ? 'Unable to upload the team image. Please try again.' : 'Unable to upload the project image. Please try again.' });
    } finally {
        if (connection) connection.client.destroy();
        if (dir) {
            try {
                await fsp.unlink(path.join(dir, 'upload')).catch(error => { if (error.code !== 'ENOENT') throw error; });
                await fsp.rmdir(dir);
            } catch (error) {
                console.error('[team-image] Temporary upload cleanup failed.');
            }
        }
    }
}

module.exports = (req, res) => handleImage(req, res, 'team');
module.exports.handleImage = handleImage;
module.exports.isImage = isImage;
