'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateOrigin } = require('../utils/allowed-origin');
const { prepare } = require('../middleware/auth-http');
const enquiry = require('../routes/enquiries');

const apex = 'https://vfassociates.com';
const www = 'https://www.vfassociates.com';
const local = 'http://localhost:5500';

function response() {
    return {
        headers: {},
        statusCode: 200,
        setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
        end(value) { this.body = value; }
    };
}

test('configured origins use trimmed exact matches and single-origin fallback', () => {
    const env = { ALLOWED_ORIGIN: ` , ${apex},, ${www} , ${local}, `, FRONTEND_URL: 'https://ignored.example' };
    for (const origin of [apex, www, local]) {
        assert.deepEqual(validateOrigin(origin, env), { configured: true, matched: origin });
    }
    for (const origin of ['https://unknown.example', 'https://vfassociates.com.evil.example',
        'https://evil-vfassociates.com', 'https://ignored.example', 'null', '']) {
        assert.equal(validateOrigin(origin, env).matched, null);
    }
    assert.deepEqual(validateOrigin(apex, { ALLOWED_ORIGIN: ', ,', FRONTEND_URL: apex }),
        { configured: false, matched: null });
    assert.deepEqual(validateOrigin(www, { FRONTEND_URL: www }), { configured: true, matched: www });
    assert.equal(validateOrigin(apex, { FRONTEND_URL: apex + ',' + www }).matched, null);
    assert.deepEqual(validateOrigin(undefined, {}), { configured: false, matched: null });
});

test('authentication middleware preserves preflight, credentials, CSRF and no-origin behavior', t => {
    const previousAllowed = process.env.ALLOWED_ORIGIN;
    const previousFrontend = process.env.FRONTEND_URL;
    t.after(() => {
        if (previousAllowed === undefined) delete process.env.ALLOWED_ORIGIN;
        else process.env.ALLOWED_ORIGIN = previousAllowed;
        if (previousFrontend === undefined) delete process.env.FRONTEND_URL;
        else process.env.FRONTEND_URL = previousFrontend;
    });
    process.env.ALLOWED_ORIGIN = ` ${apex},, ${www}, ${local} `;
    delete process.env.FRONTEND_URL;
    for (const origin of [apex, www, local]) {
        const preflight = response();
        assert.equal(prepare({ method: 'OPTIONS', headers: { origin } }, preflight, 'POST'), false);
        assert.equal(preflight.statusCode, 204);
        assert.equal(preflight.headers['access-control-allow-origin'], origin);
        assert.equal(preflight.headers['access-control-allow-credentials'], 'true');
        assert.equal(preflight.headers.vary, 'Origin');
        assert.equal(preflight.headers['access-control-allow-methods'], 'POST, OPTIONS');
        assert.equal(preflight.headers['access-control-allow-headers'], 'Content-Type, X-VTF-CSRF');
        assert.equal(prepare({ method: 'POST', headers: { origin, 'x-vtf-csrf': '1' } }, response(), 'POST'), true);
        const noCsrf = response();
        assert.equal(prepare({ method: 'POST', headers: { origin } }, noCsrf, 'POST'), false);
        assert.equal(noCsrf.statusCode, 403);
    }
    for (const origin of ['https://unknown.example', apex + '.evil.example']) {
        const denied = response();
        assert.equal(prepare({ method: 'OPTIONS', headers: { origin } }, denied, 'POST'), false);
        assert.equal(denied.statusCode, 403);
        assert.equal(denied.headers['access-control-allow-origin'], undefined);
    }
    assert.equal(prepare({ method: 'GET', headers: {} }, response(), 'GET'), true);
    const missingOrigin = response();
    assert.equal(prepare({ method: 'POST', headers: { 'x-vtf-csrf': '1' } }, missingOrigin, 'POST'), false);
    assert.equal(missingOrigin.statusCode, 403);
    const missingPreflight = response();
    assert.equal(prepare({ method: 'OPTIONS', headers: {} }, missingPreflight, 'POST'), false);
    assert.equal(missingPreflight.statusCode, 403);
    delete process.env.ALLOWED_ORIGIN;
    const unconfigured = response();
    assert.equal(prepare({ method: 'GET', headers: {} }, unconfigured, 'GET'), false);
    assert.equal(unconfigured.statusCode, 403);
    process.env.FRONTEND_URL = www;
    assert.equal(prepare({ method: 'GET', headers: { origin: www } }, response(), 'GET'), true);
});

test('enquiry preflight accepts only exact origins and preserves requests without Origin', async t => {
    const previousAllowed = process.env.ALLOWED_ORIGIN;
    const previousFrontend = process.env.FRONTEND_URL;
    t.after(() => {
        if (previousAllowed === undefined) delete process.env.ALLOWED_ORIGIN;
        else process.env.ALLOWED_ORIGIN = previousAllowed;
        if (previousFrontend === undefined) delete process.env.FRONTEND_URL;
        else process.env.FRONTEND_URL = previousFrontend;
    });
    process.env.ALLOWED_ORIGIN = ` ${apex}, ${www},, ${local} `;
    for (const origin of [apex, www, local]) {
        const res = response();
        await enquiry({ method: 'OPTIONS', headers: { origin } }, res);
        assert.equal(res.statusCode, 204);
        assert.equal(res.headers['access-control-allow-origin'], origin);
        assert.equal(res.headers.vary, 'Origin');
        assert.equal(res.headers['access-control-allow-methods'], 'POST, OPTIONS');
        assert.equal(res.headers['access-control-allow-headers'], 'Content-Type');
    }
    for (const origin of ['https://unknown.example', apex + '.evil.example']) {
        const res = response();
        await enquiry({ method: 'OPTIONS', headers: { origin } }, res);
        assert.equal(res.statusCode, 403);
        assert.equal(res.headers['access-control-allow-origin'], undefined);
    }
    delete process.env.ALLOWED_ORIGIN;
    delete process.env.FRONTEND_URL;
    const noOrigin = response();
    await enquiry({ method: 'OPTIONS', headers: {} }, noOrigin);
    assert.equal(noOrigin.statusCode, 204);
    process.env.FRONTEND_URL = www;
    const fallback = response();
    await enquiry({ method: 'OPTIONS', headers: { origin: www } }, fallback);
    assert.equal(fallback.statusCode, 204);
    assert.equal(fallback.headers['access-control-allow-origin'], www);
});
