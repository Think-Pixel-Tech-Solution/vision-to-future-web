'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const auth = require('../middleware/admin-auth');
const db = require('../services/supabase/client');
const r2 = require('../services/cloudflare/r2-client');

let states;
let finish;
let failR2;
let deletions;
db.createBackendClient = () => ({
    rpc(name, args) {
        if (name === 'media_cleanup_claim') return Promise.resolve({ data: states.shift() || { state: 'empty' }, error: null });
        if (name === 'media_cleanup_finish') { finish.push(args); return Promise.resolve({ data: true, error: null }); }
        if (name === 'media_cleanup_status') return Promise.resolve({ data: { waiting: 0, manual_review: 0 }, error: null });
        if (name === 'media_cleanup_legacy_urls') return { limit: async () => ({ data: [{ source: 'team_members', record_id: 'id', url: 'https://example.test/legacy' }], error: null }) };
        throw new Error('Unexpected RPC');
    }
});
auth.authenticateAdmin = async req => req.headers.cookie === 'valid-session' ? { username: 'admin' } : null;
r2.createR2Client = () => ({
    bucket: 'bucket',
    client: {
        async send(command) {
            if (failR2) throw Object.assign(new Error('private details'), { name: 'R2Failure' });
            deletions.push(command.input.Key);
        },
        destroy() {}
    }
});
const handler = require('../routes/internal/media-cleanup');

test('cleanup authenticates cron and admin, batches, and reports failures safely', async t => {
    process.env.CRON_SECRET = 'test-secret';
    process.env.ALLOWED_ORIGIN = 'http://localhost:5500';
    states = [];
    finish = [];
    deletions = [];
    failR2 = false;
    const server = http.createServer((req, res) => handler(req, res));
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());
    const base = 'http://127.0.0.1:' + server.address().port;
    async function request(options = {}) {
        const response = await fetch(base, options);
        return { status: response.status, body: await response.json() };
    }
    const headers = { origin: process.env.ALLOWED_ORIGIN, cookie: 'valid-session', 'x-vtf-csrf': '1' };
    assert.equal((await request()).status, 401);
    assert.equal((await request({ headers: { authorization: 'Bearer wrong' } })).status, 401);
    assert.equal((await request({ method: 'POST', headers: { ...headers, cookie: '' } })).status, 401);
    assert.equal((await request({ method: 'POST', headers: { ...headers, 'x-vtf-csrf': '' } })).status, 403);
    states = [{ state: 'legacy_blocked' }];
    const blocked = await request({ method: 'POST', headers });
    assert.equal(blocked.body.legacyBlocked, true);
    assert.equal(blocked.body.legacyUrls[0].source, 'team_members');
    assert.equal(deletions.length, 0);
    states = [{ state: 'legacy_blocked' }];
    const cronBlocked = await request({ headers: { authorization: 'Bearer test-secret' } });
    assert.equal(cronBlocked.status, 200);
    assert.equal(cronBlocked.body.legacyUrls, undefined);
    const job = i => ({ state: 'claimed', id: 'id' + i, lease_token: 'token' + i, object_key: 'team/key' + i });
    states = [job(1), job(2), job(3), job(4)];
    const cron = await request({ headers: { authorization: 'Bearer test-secret' } });
    assert.equal(cron.body.processed, 3);
    assert.deepEqual(deletions, ['team/key1', 'team/key2', 'team/key3']);
    assert.equal(states.length, 1);
    states = [job(5), { state: 'empty' }];
    failR2 = true;
    const failure = await request({ method: 'POST', headers });
    assert.equal(failure.body.failed, 1);
    assert.equal(finish.at(-1).p_error, 'R2 deletion failed: R2Failure');
    assert.equal(JSON.stringify(failure.body).includes('private details'), false);
    states = [{ state: 'schema_blocked' }];
    assert.equal((await request({ method: 'POST', headers })).body.schemaBlocked, true);
});
