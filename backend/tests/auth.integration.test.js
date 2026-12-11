'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { createClient } = require('@supabase/supabase-js');
const { hashPassword } = require('../services/authentication/password-service');

async function unusedPort() {
    const server = net.createServer();
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;
    await new Promise(resolve => server.close(resolve));
    return port;
}

test('authentication against the configured Supabase session table', { timeout: 90000 }, async t => {
    assert.ok(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY, 'Set backend Supabase credentials before running this test.');
    const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false }
    });
    const username = 'auth-test-' + crypto.randomBytes(12).toString('hex');
    const password = crypto.randomBytes(20).toString('hex');
    const port = await unusedPort();
    const origin = 'http://localhost:5500';
    const base = 'http://127.0.0.1:' + port;
    const child = spawn(process.execPath, ['backend/server.js'], {
        env: {
            ...process.env,
            NODE_ENV: 'development',
            PORT: String(port),
            ALLOWED_ORIGIN: origin,
            ADMIN_USERNAME: username,
            ADMIN_PASSWORD_HASH: await hashPassword(password),
            SESSION_DURATION_HOURS: '24'
        },
        stdio: 'ignore'
    });
    t.after(async () => {
        child.kill();
        const { error } = await supabase.from('admin_sessions').delete().eq('username', username);
        assert.ifError(error);
    });

    async function call(path, options) {
        const response = await fetch(base + path, options);
        return { status: response.status, headers: response.headers, body: await response.json() };
    }
    const stateHeaders = { Origin: origin, 'X-VTF-CSRF': '1', 'Content-Type': 'application/json' };
    async function login(user, pass, headers = stateHeaders) {
        return call('/api/auth/login', {
            method: 'POST', headers, body: JSON.stringify({ username: user, password: pass })
        });
    }
    let ready = false;
    for (let i = 0; i < 100; i++) {
        try {
            await fetch(base + '/api/auth/me');
            ready = true;
            break;
        } catch (error) {
            await new Promise(resolve => setTimeout(resolve, 100));
        }
    }
    assert.ok(ready, 'Local backend did not start.');

    assert.equal((await call('/api/auth/me')).status, 401);
    const enquiry = await call('/api/enquiries', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}'
    });
    assert.equal(enquiry.status, 400);
    assert.equal((await login('', password)).status, 400);
    assert.equal((await login(username, '')).status, 400);
    const badUser = await login('incorrect', password);
    const badPassword = await login(username, 'incorrect');
    assert.equal(badUser.status, 401);
    assert.deepEqual(badUser.body, badPassword.body);
    assert.equal((await login(username, password, { ...stateHeaders, Origin: 'https://invalid.example' })).status, 403);
    assert.equal((await login(username, password, { Origin: origin, 'Content-Type': 'application/json' })).status, 403);

    const good = await login(username, password);
    assert.equal(good.status, 200);
    assert.deepEqual(good.body, { authenticated: true, username });
    const setCookie = good.headers.get('set-cookie');
    assert.match(setCookie, /HttpOnly/);
    assert.match(setCookie, /SameSite=Strict/);
    assert.match(setCookie, /Max-Age=86400/);
    assert.doesNotMatch(setCookie, /;\s*Secure/i);
    let cookie = setCookie.split(';')[0];
    let token = cookie.slice(cookie.indexOf('=') + 1);
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const row = await supabase.from('admin_sessions').select('username,token_hash,revoked_at').eq('token_hash', tokenHash).single();
    assert.ifError(row.error);
    assert.equal(row.data.username, username);
    assert.equal(row.data.token_hash, tokenHash);
    assert.notEqual(row.data.token_hash, token);
    assert.equal(row.data.revoked_at, null);
    assert.equal((await call('/api/auth/me', { headers: { Cookie: cookie } })).status, 200);
    assert.equal((await call('/api/auth/me', { headers: { Cookie: 'vtf_admin_session=' + '0'.repeat(64) } })).status, 401);
    const rotated = await login(username, password, { ...stateHeaders, Cookie: cookie });
    assert.equal(rotated.status, 200);
    assert.equal((await call('/api/auth/me', { headers: { Cookie: cookie } })).status, 401);
    cookie = rotated.headers.get('set-cookie').split(';')[0];
    token = cookie.slice(cookie.indexOf('=') + 1);
    const rotatedHash = crypto.createHash('sha256').update(token).digest('hex');
    assert.notEqual(rotatedHash, tokenHash);

    const expiredToken = crypto.randomBytes(32).toString('hex');
    const revokedToken = crypto.randomBytes(32).toString('hex');
    const rows = [
        { token: expiredToken, created: new Date(Date.now() - 7200000), expires: new Date(Date.now() - 3600000), revoked: null },
        { token: revokedToken, created: new Date(Date.now() - 1000), expires: new Date(Date.now() + 3600000), revoked: new Date() }
    ].map(item => ({
        username, token_hash: crypto.createHash('sha256').update(item.token).digest('hex'),
        created_at: item.created.toISOString(), expires_at: item.expires.toISOString(),
        revoked_at: item.revoked && item.revoked.toISOString()
    }));
    const insertion = await supabase.from('admin_sessions').insert(rows);
    assert.ifError(insertion.error);
    for (const invalid of [expiredToken, revokedToken]) {
        assert.equal((await call('/api/auth/me', { headers: { Cookie: 'vtf_admin_session=' + invalid } })).status, 401);
    }
    const logoutExpired = await call('/api/auth/logout', {
        method: 'POST', headers: { ...stateHeaders, Cookie: 'vtf_admin_session=' + expiredToken }
    });
    assert.equal(logoutExpired.status, 200);
    const logout = await call('/api/auth/logout', { method: 'POST', headers: { ...stateHeaders, Cookie: cookie } });
    assert.equal(logout.status, 200);
    assert.match(logout.headers.get('set-cookie'), /Max-Age=0/);
    assert.equal((await call('/api/auth/me', { headers: { Cookie: cookie } })).status, 401);
    assert.equal((await call('/api/auth/logout', { method: 'POST', headers: stateHeaders })).status, 200);
    const revoked = await supabase.from('admin_sessions').select('revoked_at').eq('token_hash', rotatedHash).single();
    assert.ifError(revoked.error);
    assert.ok(revoked.data.revoked_at);
    for (let i = 0; i < 4; i++) await login('incorrect', 'incorrect');
    assert.equal((await login('incorrect', 'incorrect')).status, 429);

    const original = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    const { cookie: cookieHeader } = require('../middleware/admin-auth');
    assert.match(cookieHeader('test', 10), /;\s*Secure/);
    if (original === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = original;
});

test('session store failures do not authenticate', { timeout: 30000 }, async t => {
    const port = await unusedPort();
    const origin = 'http://localhost:5500';
    const password = 'a-test-password-long-enough';
    const child = spawn(process.execPath, ['backend/server.js'], {
        env: {
            ...process.env, PORT: String(port), ALLOWED_ORIGIN: origin,
            SUPABASE_URL: 'http://127.0.0.1:1', SUPABASE_SERVICE_ROLE_KEY: 'test',
            ADMIN_USERNAME: 'test', ADMIN_PASSWORD_HASH: await hashPassword(password)
        },
        stdio: 'ignore'
    });
    t.after(() => child.kill());
    const base = 'http://127.0.0.1:' + port;
    let ready = false;
    for (let i = 0; i < 100; i++) {
        try { await fetch(base + '/api/auth/me'); ready = true; break; }
        catch (error) { await new Promise(resolve => setTimeout(resolve, 100)); }
    }
    assert.ok(ready);
    const response = await fetch(base + '/api/auth/login', {
        method: 'POST',
        headers: { Origin: origin, 'X-VTF-CSRF': '1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'test', password })
    });
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('set-cookie'), null);
    const me = await fetch(base + '/api/auth/me', {
        headers: { Cookie: 'vtf_admin_session=' + 'a'.repeat(64) }
    });
    assert.equal(me.status, 503);
});
