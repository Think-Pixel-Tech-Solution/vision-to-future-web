'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const client = require('../services/supabase/client');
const auth = require('../middleware/admin-auth');
const r2 = require('../services/cloudflare/r2-client');
let snapshot;
let failUpload = false;
let uploaded = [];
let saveError;
client.createBackendClient = () => ({
    rpc: async (name, args) => {
        if (name === 'project_snapshot') return { data: snapshot };
        if (name === 'project_finish_upload') return { data: { id: args.p_id } };
        if (name === 'project_save') {
            if (saveError) return { error: saveError };
            if (args.p_version !== snapshot.version) return { error: { code: '40001' } };
            snapshot = { version: 'b'.repeat(32), projects: args.p_projects };
            return { data: snapshot };
        }
        throw new Error('Unexpected RPC');
    },
    from: name => {
        assert.equal(name, 'team_upload_operations');
        return {
            insert: async () => ({ error: null }),
            update: () => ({ eq: () => ({ then: resolve => resolve({ error: null }), in: async () => ({ error: null }) }) })
        };
    }
});
auth.authenticateAdmin = async req => req.headers.cookie === 'valid-session' ? { username: 'admin' } : null;
r2.createR2Client = () => ({ bucket: 'bucket', publicBaseUrl: 'https://media.example.test', client: {
    async send(command) {
        if (failUpload) throw new Error('R2 failure');
        const chunks = [];
        for await (const chunk of command.input.Body) chunks.push(chunk);
        uploaded.push(command.input.Key);
    }, destroy() {}
} });
const projects = require('../api/projects');
const image = require('../api/[image]');

test('project access, validation, conflicts and project image upload failures', async t => {
    process.env.ALLOWED_ORIGIN = 'http://localhost:5500';
    snapshot = { version: 'a'.repeat(32), projects: [{ id: 'public', name: 'House', client_name: 'Private',
        media: [{ media_role: 'cover', public_url: 'https://example.test/a', object_key: 'secret' }],
        updates: [{ update_text: 'Progress', media_asset_id: 'private' }] }] };
    const server = http.createServer((req, res) => {
        (req.url.startsWith('/api/project-image') ? image : projects)(req, res).catch(() => { res.statusCode = 500; res.end(); });
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());
    const base = 'http://127.0.0.1:' + server.address().port;
    const headers = { origin: process.env.ALLOWED_ORIGIN, 'x-vtf-csrf': '1', cookie: 'valid-session' };
    async function request(url, options) { const r = await fetch(base + url, options); return { status: r.status, body: await r.json() }; }
    const visible = await request('/api/projects');
    assert.equal(visible.body[0].name, 'House');
    assert.equal(visible.body[0].client_name, undefined);
    assert.equal(visible.body[0].media[0].object_key, undefined);
    assert.equal(visible.body[0].updates[0].media_asset_id, undefined);
    assert.equal((await request('/api/projects?admin=1')).status, 401);
    assert.equal((await request('/api/projects?admin=1', { headers })).body.version, snapshot.version);
    const project = { id: null, name: 'House', location: 'Town', category: '', description: '', built_up_area: '',
        progress: '', featured: false, lifecycle_status: 'planning', progress_percent: 0, media: [] };
    const put = (body, extra = {}) => request('/api/projects', { method: 'PUT',
        headers: { ...headers, 'content-type': 'application/json', ...extra }, body: JSON.stringify(body) });
    assert.equal((await put({ projects: [project], version: snapshot.version }, { cookie: '' })).status, 401);
    assert.equal((await put({ projects: [project], version: snapshot.version }, { 'x-vtf-csrf': '' })).status, 403);
    assert.equal((await put({ projects: [{ ...project, name: '' }], version: snapshot.version })).status, 400);
    assert.equal((await put({ projects: [project], version: 'c'.repeat(32) })).status, 409);
    assert.equal((await put({ projects: [project], version: snapshot.version })).status, 200);
    const logs = [];
    const originalError = console.error;
    console.error = (...args) => logs.push(args);
    try {
        saveError = { code: '23505', message: 'private project details', details: 'secret database record',
            hint: 'sensitive hint', cause: { code: 'ECONNRESET', message: 'private connection URL' } };
        const failed = await put({ projects: [project], version: snapshot.version });
        assert.equal(failed.status, 503);
        assert.match(failed.body.reference, /^[0-9a-f-]{36}$/);
        assert.ok(failed.body.error.includes(failed.body.reference));
        assert.equal(logs[0][1].reference, failed.body.reference);
        assert.equal(logs[0][1].stage, 'project-save');
        assert.equal(logs[0][1].code, '23505');
        assert.equal(logs[0][1].causeCode, 'ECONNRESET');
        saveError = { code: 'https://private.example/secret', name: 'private project name' };
        await put({ projects: [project], version: snapshot.version });
        assert.equal(logs[1][1].code, undefined);
        assert.equal(logs[1][1].name, undefined);
        assert.doesNotMatch(JSON.stringify(logs) + JSON.stringify(failed.body), /private|secret|sensitive/);
    } finally {
        saveError = null;
        console.error = originalError;
    }
    const png = Buffer.from('89504e470d0a1a0a00000000', 'hex');
    const post = () => request('/api/project-image', { method: 'POST', headers: { ...headers, 'content-type': 'image/png' }, body: png });
    const oversized = await request('/api/project-image', { method: 'POST', headers: { ...headers, 'content-type': 'image/png' }, body: Buffer.alloc(4 * 1024 * 1024 + 1) });
    assert.equal(oversized.status, 413);
    assert.match(oversized.body.error, /4 MiB/);
    assert.match((await post()).body.public_url, /\/projects\/[0-9a-f-]+\.png$/);
    assert.match(uploaded[0], /^projects\//);
    failUpload = true;
    assert.equal((await post()).status, 503);
});
