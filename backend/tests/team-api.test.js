'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { Readable } = require('node:stream');
const client = require('../services/supabase/client');
const auth = require('../middleware/admin-auth');
const r2 = require('../services/cloudflare/r2-client');

const adminCookie = 'valid-session';
let snapshot;
let uploads;
let operations;
let failUpload;
client.createBackendClient = () => ({
    rpc: async (name, args) => {
        if (name === 'team_snapshot') return { data: snapshot, error: null };
        if (name === 'team_save') {
            if (args.p_version !== snapshot.version) return { error: { code: '40001' } };
            snapshot = { version: 'b'.repeat(32), members: args.p_members };
            return { data: snapshot, error: null };
        }
        if (name === 'team_finish_upload') return { data: { id: args.p_id }, error: null };
        throw new Error('Unexpected RPC');
    },
    from: name => {
        if (name === 'media_assets') return {
            select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({
                data: { object_key: 'team/test.png', content_type: 'image/png' }, error: null
            }) }) }) })
        };
        assert.equal(name, 'team_upload_operations');
        return {
            insert: async value => { operations.push(value); return { error: null }; },
            update: value => ({
                eq: () => {
                    operations.push(value);
                    return { then: resolve => resolve({ error: null }), in: async () => ({ error: null }) };
                }
            })
        };
    }
});
auth.authenticateAdmin = async req => req.headers.cookie === adminCookie ? { username: 'admin' } : null;
r2.createR2Client = () => ({
    bucket: 'bucket', publicBaseUrl: 'https://media.example.test',
    client: {
        async send(command) {
            if (failUpload) throw new Error('R2 failure');
            if (!command.input.Body) return { Body: Readable.from([Buffer.from('89504e470d0a1a0a', 'hex')]) };
            const chunks = [];
            for await (const chunk of command.input.Body) chunks.push(chunk);
            uploads.push({ key: command.input.Key, bytes: Buffer.concat(chunks) });
        },
        destroy() {}
    }
});
const team = require('../api/team');
const image = require('../api/[image]');

test('team reads, validation, authentication, conflicts and image uploads', async t => {
    process.env.ALLOWED_ORIGIN = 'http://localhost:5500';
    snapshot = {
        version: 'a'.repeat(32),
        members: [{ name: 'Public', role: 'Architect', status: 'active' },
            { name: 'Private', status: 'inactive' }]
    };
    uploads = [];
    operations = [];
    failUpload = false;
    const server = http.createServer((req, res) => {
        const handler = req.url.startsWith('/api/team-image') ? image : team;
        handler(req, res).catch(() => { res.statusCode = 500; res.end(); });
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());
    const base = 'http://127.0.0.1:' + server.address().port;
    const headers = { origin: process.env.ALLOWED_ORIGIN, 'x-vtf-csrf': '1', cookie: adminCookie };
    async function request(url, options = {}) {
        const result = await fetch(base + url, options);
        return { status: result.status, body: await result.json() };
    }
    const publicTeam = await request('/api/team');
    assert.equal(publicTeam.status, 200);
    assert.equal(publicTeam.body.length, 1);
    assert.equal(publicTeam.body[0].name, 'Public');
    assert.equal((await request('/api/team?admin=1')).status, 401);
    assert.equal((await request('/api/team?admin=1', { headers })).body.version, snapshot.version);
    const member = { id: null, name: 'New', role: 'Engineer', experience: '', bio: '', skills: '',
        display_order: 0, status: 'active', director: false, media_asset_id: null, preserve_legacy: false };
    const put = (body, extra = {}) => request('/api/team', { method: 'PUT',
        headers: { ...headers, 'content-type': 'application/json', ...extra }, body: JSON.stringify(body) });
    assert.equal((await put({ members: [member], version: snapshot.version }, { cookie: '' })).status, 401);
    assert.equal((await put({ members: [member], version: snapshot.version }, { 'x-vtf-csrf': '' })).status, 403);
    assert.equal((await put({ members: [member, { ...member, name: '' }], version: snapshot.version })).status, 400);
    assert.equal(snapshot.members[0].name, 'Public');
    assert.equal((await put({ members: [member], version: 'c'.repeat(32) })).status, 409);
    assert.equal((await put({ members: [member], version: snapshot.version })).status, 200);
    const png = Buffer.from('89504e470d0a1a0a00000000', 'hex');
    const post = (body, contentType = 'image/png', extra = {}) => request('/api/team-image', {
        method: 'POST', headers: { ...headers, 'content-type': contentType, ...extra }, body
    });
    assert.equal((await post(png, 'image/png', { cookie: '' })).status, 401);
    const imageUrl = base + '/api/team-image?id=00000000-0000-0000-0000-000000000001';
    assert.equal((await fetch(imageUrl)).status, 401);
    const fetchedImage = await fetch(imageUrl, { headers });
    assert.equal(fetchedImage.status, 200);
    assert.equal(fetchedImage.headers.get('content-type'), 'image/png');
    assert.deepEqual(Buffer.from(await fetchedImage.arrayBuffer()), Buffer.from('89504e470d0a1a0a', 'hex'));
    assert.equal((await post(png, 'image/svg+xml')).status, 400);
    const oversized = await post(Buffer.alloc(4 * 1024 * 1024 + 1));
    assert.equal(oversized.status, 413);
    assert.match(oversized.body.error, /4 MiB/);
    assert.equal((await post(Buffer.from('not a png'))).status, 400);
    const result = await post(png);
    assert.equal(result.status, 201);
    assert.match(result.body.public_url, /\/team\/[0-9a-f-]+\.png$/);
    assert.deepEqual(uploads[0].bytes, png);
    assert.equal(operations[0].status, 'pending');
    failUpload = true;
    assert.equal((await post(png)).status, 503);
    assert.equal(operations.at(-1).status, 'failed');
});
