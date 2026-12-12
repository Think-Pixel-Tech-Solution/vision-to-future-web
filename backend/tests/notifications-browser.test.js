'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {execFile} = require('node:child_process');
const {promisify} = require('node:util');

const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const run = promisify(execFile);

test('notifications and asynchronous confirmations handle timers, cancellation and retry', {timeout: 60000}, async t => {
    try { await fs.access(edge); } catch { t.skip('Microsoft Edge unavailable'); return; }
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'vtf-notifications-'));
    t.after(() => fs.rm(dir, {recursive: true, force: true, maxRetries: 10, retryDelay: 200}));
    const source = await fs.readFile(path.join(__dirname, '../../frontend/assets/js/common/notifications.js'), 'utf8');
    const html = `<!doctype html><button id="origin">Open</button><script>${source}</script><script>
    (async function () {
        const check = (v, m) => { if (!v) throw new Error(m); };
        const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
        try {
            const n = window.VTFNotifications;
            n.showSuccess('Saved', 'Saved safely.');
            n.showSuccess('Saved', 'Saved safely.');
            n.showError('Failed', 'Try again.');
            check(document.querySelectorAll('.vtf-notification').length === 2, 'deduplication');
            await wait(3100);
            await wait(250);
            check(document.querySelectorAll('.vtf-notification').length === 1, 'success timeout');
            check(document.querySelector('.vtf-notification--error'), 'error remains until six seconds');
            const origin = document.getElementById('origin');
            origin.focus();
            let calls = 0;
            let resolveAction;
            const result = n.showConfirm({ title: 'Delete project?', onConfirm: function () {
                calls++;
                if (calls === 1) return Promise.reject(new Error('private data'));
                return new Promise(resolve => { resolveAction = resolve; });
            }, successMessage: 'Project deleted.' });
            check(document.activeElement.classList.contains('vtf-confirm__cancel'), 'initial focus');
            document.querySelector('.vtf-confirm__ok').click();
            await wait(10);
            check(document.querySelector('.vtf-confirm'), 'failed action keeps dialog open');
            check(!document.querySelector('.vtf-notifications').textContent.includes('private data'), 'error details hidden');
            const ok = document.querySelector('.vtf-confirm__ok');
            ok.click(); ok.click();
            check(calls === 2 && ok.disabled, 'pending action prevents duplicate requests');
            resolveAction();
            check(await result === true, 'successful confirmation');
            check(!document.querySelector('.vtf-confirm'), 'success closes dialog');
            check(document.activeElement === origin, 'focus restored');
            let cancelledCalls = 0;
            const cancelled = n.showConfirm({onConfirm: () => { cancelledCalls++; }});
            document.querySelector('.vtf-confirm__cancel').click();
            check(await cancelled === false && cancelledCalls === 0, 'cancel prevents operation');
            const first = n.showConfirm({title: 'First'});
            const second = n.showConfirm({title: 'Second'});
            check(document.querySelectorAll('.vtf-confirm').length === 1, 'confirmations do not overlap');
            document.querySelector('.vtf-confirm__cancel').click();
            check(await first === false && document.querySelector('.vtf-confirm h2').textContent === 'Second', 'queued confirmation');
            document.querySelector('.vtf-confirm__cancel').click();
            check(await second === false, 'queued confirmation cancelled');
            n.showError('Persistent', 'Manual dismissal required.', {persistent: true});
            await wait(3000);
            check(!Array.from(document.querySelectorAll('.vtf-notification__content strong')).some(e => e.textContent === 'Failed'), 'error timeout');
            check(Array.from(document.querySelectorAll('.vtf-notification__content strong')).some(e => e.textContent === 'Persistent'), 'persistent error remains');
            const persistent = Array.from(document.querySelectorAll('.vtf-notification')).find(e => e.textContent.includes('Manual dismissal required.'));
            persistent.querySelector('button').click();
            await wait(250);
            check(!persistent.isConnected, 'manual dismissal');
            document.body.dataset.result = 'passed';
        } catch (error) { document.body.dataset.result = 'FAILED: ' + error.message; }
    })();
    </script>`;
    const file = path.join(dir, 'test.html');
    await fs.writeFile(file, html);
    const {stdout} = await run(edge, [
        '--headless', '--disable-gpu', '--no-first-run', '--no-sandbox',
        '--user-data-dir=' + path.join(dir, 'profile'), '--virtual-time-budget=9000',
        '--dump-dom', require('node:url').pathToFileURL(file).href
    ], {timeout: 45000, maxBuffer: 1024 * 1024});
    assert.match(stdout, /data-result="passed"/, stdout.slice(-2000));
});
