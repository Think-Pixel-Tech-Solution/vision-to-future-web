'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { createClient } = require('@supabase/supabase-js');

async function unusedPort() {
    const server = net.createServer();
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;
    await new Promise(resolve => server.close(resolve));
    return port;
}

test('pricing API against configured Supabase', { timeout: 90000 }, async t => {
    assert.ok(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY, 'Supabase configuration is required.');
    const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
    const initial = await db.from('pricing_packages').select('id');
    assert.ifError(initial.error);
    const freeId = ['basic', 'modern', 'premium'].find(id => !initial.data.some(row => row.id === id));
    if (!freeId) return t.skip('No unused package slot; existing pricing data will not be changed.');
    const marker = 'pricing-test-' + crypto.randomBytes(12).toString('hex');
    const token = crypto.randomBytes(32).toString('hex');
    const hash = crypto.createHash('sha256').update(token).digest('hex');
    const session = await db.from('admin_sessions').insert({
        username: marker, token_hash: hash, created_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + 3600000).toISOString(), revoked_at: null
    });
    assert.ifError(session.error);
    let ownsPackage = false;
    const port = await unusedPort();
    const origin = 'http://localhost:5500';
    const backend = spawn(process.execPath, ['backend/server.js'], {
        env: { ...process.env, PORT: String(port), ALLOWED_ORIGIN: origin }, stdio: 'ignore'
    });
    t.after(async () => {
        backend.kill();
        if (ownsPackage) {
            const cleanup = await db.from('pricing_packages').delete().eq('id', freeId).eq('name', marker);
            assert.ifError(cleanup.error);
        }
        const cleanupSession = await db.from('admin_sessions').delete().eq('token_hash', hash);
        assert.ifError(cleanupSession.error);
    });
    const base = 'http://127.0.0.1:' + port + '/api/pricing-packages';
    const headers = { Origin: origin, 'X-VTF-CSRF': '1', Cookie: 'vtf_admin_session=' + token, 'Content-Type': 'application/json' };
    async function request(method, suffix, body, requestHeaders = headers) {
        const response = await fetch(base + suffix, { method, headers: requestHeaders, body: body === undefined ? undefined : JSON.stringify(body) });
        return { status: response.status, data: await response.json() };
    }
    let ready = false;
    for (let i = 0; i < 100; i++) {
        try { await fetch(base); ready = true; break; } catch (_) { await new Promise(resolve => setTimeout(resolve, 100)); }
    }
    assert.ok(ready);
    const list = await request('GET', '', undefined, {});
    assert.equal(list.status, 200);
    assert.ok(Array.isArray(list.data));
    if (!initial.data.length) assert.deepEqual(list.data, []);
    const valid = { id: freeId, name: marker, price: 2500, specs: ['Foundation', 'Roof'] };
    for (const [method, suffix, body] of [['POST', '', valid], ['PUT', '/' + freeId, { name: marker, price: 1, specs: ['x'] }], ['DELETE', '/' + freeId, undefined]]) {
        assert.equal((await request(method, suffix, body, { ...headers, Cookie: '' })).status, 401);
    }
    assert.equal((await request('POST', '', valid, { ...headers, 'X-VTF-CSRF': '' })).status, 403);
    for (const invalid of [
        { ...valid, id: 'invalid' }, { ...valid, name: '' }, { ...valid, price: -1 },
        { ...valid, price: 1.5 }, { ...valid, specs: [''] }, { ...valid, specs: [] }
    ]) assert.equal((await request('POST', '', invalid)).status, 400);
    assert.equal((await request('PUT', '/' + freeId, { ...valid })).status, 400);
    assert.equal((await request('PUT', '/' + freeId, { name: marker, price: 1, specs: ['x'] })).status, 404);
    assert.equal((await request('DELETE', '/' + freeId)).status, 404);
    const created = await request('POST', '', valid);
    assert.equal(created.status, 201);
    ownsPackage = true;
    assert.equal(created.data.name, marker);
    const persisted = await db.from('pricing_packages').select('name').eq('id', freeId).single();
    assert.ifError(persisted.error);
    assert.equal(persisted.data.name, marker);
    assert.equal((await request('POST', '', valid)).status, 409);
    const updated = await request('PUT', '/' + freeId, { name: marker, price: 3200, specs: ['Updated spec'] });
    assert.equal(updated.status, 200);
    assert.equal(Number(updated.data.price), 3200);
    assert.ok((await request('GET', '', undefined, {})).data.some(item => item.id === freeId && Number(item.price) === 3200));
    const current = await db.from('pricing_packages').select('name').eq('id', freeId).single();
    assert.ifError(current.error);
    assert.equal(current.data.name, marker, 'Refusing to delete another user’s package.');
    assert.equal((await request('DELETE', '/' + freeId)).status, 200);
    ownsPackage = false;
    assert.equal((await request('GET', '', undefined, {})).data.some(item => item.id === freeId), false);
});

test('pricing API reports Supabase failures safely', { timeout: 30000 }, async t => {
    const port = await unusedPort();
    const backend = spawn(process.execPath, ['backend/server.js'], {
        env: { ...process.env, PORT: String(port), ALLOWED_ORIGIN: 'http://localhost:5500', SUPABASE_URL: 'http://127.0.0.1:1', SUPABASE_SERVICE_ROLE_KEY: 'test' },
        stdio: 'ignore'
    });
    t.after(() => backend.kill());
    const url = 'http://127.0.0.1:' + port + '/api/pricing-packages';
    let result;
    for (let i = 0; i < 100; i++) {
        try { result = await fetch(url); break; } catch (_) { await new Promise(resolve => setTimeout(resolve, 100)); }
    }
    assert.ok(result);
    assert.equal(result.status, 503);
    assert.deepEqual(await result.json(), { error: 'Pricing service is temporarily unavailable.' });
});
