'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const client = require('../services/supabase/client');
const auth = require('../middleware/admin-auth');

let fail = false;
client.createBackendClient = () => ({
    rpc: async name => {
        if (fail) return { error: {} };
        if (name === 'blog_snapshot') return { data: { posts: [] } };
        if (name === 'blog_category_snapshot') return { data: { categories: [], version: 'private' } };
        if (name === 'project_snapshot') return { data: { projects: [], version: 'private' } };
        throw new Error('Unexpected RPC: ' + name);
    },
    from: name => ({
        select: () => name === 'homepage_stats'
            ? { order: async () => ({ data: [], error: fail ? {} : null }) }
            : Promise.resolve({ data: [], error: fail ? {} : null })
    })
});
auth.authenticateAdmin = async req => req.headers.cookie === 'valid-session' ? {} : null;
const handlers = {
    '/api/blogs': require('../routes/blogs'),
    '/api/blog-categories': require('../routes/blog-categories'),
    '/api/projects': require('../routes/projects'),
    '/api/homepage-stats': require('../routes/homepage-stats'),
    '/api/pricing-packages': require('../routes/pricing-packages')
};

test('only explicit successful public reads are privately cached', async t => {
    process.env.ALLOWED_ORIGIN = 'http://localhost:5500';
    const server = http.createServer((req, res) => handlers[new URL(req.url, 'http://localhost').pathname](req, res));
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());
    const base = 'http://127.0.0.1:' + server.address().port;
    for (const path of Object.keys(handlers)) {
        const get = (query, options) => fetch(base + path + query, options);
        let response = await get('?public=1', { headers: { origin: process.env.ALLOWED_ORIGIN } });
        assert.equal(response.status, 200, path);
        assert.equal(response.headers.get('cache-control'), 'private, max-age=15, must-revalidate', path);
        assert.equal(response.headers.get('vary'), 'Origin', path);
        for (const query of ['', '?public=1&admin=1', '?public=1&public=1', '?public=1&other=1']) {
            response = await get(query, { headers: { cookie: 'valid-session' } });
            assert.equal(response.headers.get('cache-control'), 'no-store', path + query);
        }
        response = await get('?public=1', { headers: { origin: 'https://other.invalid' } });
        assert.equal(response.status, 403, path);
        assert.equal(response.headers.get('cache-control'), 'no-store', path);
        response = await get('?public=1', { method: 'POST' });
        assert.notEqual(response.status, 200, path);
        assert.equal(response.headers.get('cache-control'), 'no-store', path);
        fail = true;
        response = await get('?public=1');
        assert.equal(response.status, 503, path);
        assert.equal(response.headers.get('cache-control'), 'no-store', path);
        fail = false;
    }
});

test('browser reuses public data but always fetches admin reads', { timeout: 60000 }, async t => {
    const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
    try { await fs.access(edge); } catch { t.skip('Microsoft Edge unavailable'); return; }
    process.env.ALLOWED_ORIGIN = 'http://localhost:5500';
    const source = await fs.readFile(path.join(__dirname, '../../frontend/assets/js/common/homepage-stats-api.js'));
    const requests = { public: 0, admin: 0 };
    const server = http.createServer((req, res) => {
        if (req.url.startsWith('/api/homepage-stats')) {
            requests[req.url.includes('?public=1') ? 'public' : 'admin']++;
            return handlers['/api/homepage-stats'](req, res);
        }
        if (req.url === '/client.js') {
            res.setHeader('content-type', 'application/javascript');
            return res.end(source);
        }
        res.setHeader('content-type', 'text/html');
        res.end(`<!doctype html><body><script>window.VTF_API_BASE_URL=location.origin</script><script src="/client.js"></script><script>
            (async () => {
                await VTFHomepageStatsAPI.list(true);
                await VTFHomepageStatsAPI.list(true);
                await VTFHomepageStatsAPI.list();
                await VTFHomepageStatsAPI.list();
                document.body.dataset.result = 'done';
            })().catch(error => { document.body.dataset.result = error.message; });
        </script></body>`);
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());
    const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'vtf-public-cache-'));
    try {
        const output = await new Promise((resolve, reject) => {
            const child = spawn(edge, ['--headless', '--disable-gpu', '--no-first-run',
                '--user-data-dir=' + profile, '--virtual-time-budget=5000', '--dump-dom',
                'http://127.0.0.1:' + server.address().port], { windowsHide: true });
            let stdout = '', stderr = '';
            child.stdout.on('data', chunk => { stdout += chunk; });
            child.stderr.on('data', chunk => { stderr += chunk; });
            child.on('error', reject);
            child.on('close', code => code === 0 ? resolve(stdout) : reject(new Error(stderr)));
        });
        assert.match(output, /data-result="done"/);
        assert.deepEqual(requests, { public: 1, admin: 2 });
    } finally {
        await fs.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
});
