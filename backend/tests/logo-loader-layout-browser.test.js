'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const { spawn } = require('node:child_process');

test('loader layout and animation respect screen size and motion preference', { timeout: 60000 }, async t => {
    const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
    try { await fs.access(edge); } catch { t.skip('Microsoft Edge is unavailable'); return; }
    const root = path.resolve(__dirname, '../../frontend');
    const html = await fs.readFile(path.join(root, 'index.html'), 'utf8');
    const markup = html.match(/<div id="logoLoader"[\s\S]*?<\/div>\s*<\/div>/)[0].replace(' hidden>', '>');
    const css = await fs.readFile(path.join(root, 'assets/css/logo-loader.css'), 'utf8');
    const bootstrap = await fs.readFile(path.join(root, 'assets/css/bootstrap.min.css'), 'utf8');
    const theme = await fs.readFile(path.join(root, 'assets/css/style.min.css'), 'utf8');
    const frame = '<!doctype html><meta name="viewport" content="width=device-width">' +
        '<style>' + bootstrap + theme + css + '</style>' + markup;
    const document = '<!doctype html><body><script>' +
        'const frame=' + JSON.stringify(frame) + ';let done=0;const results=[];' +
        '[320,390,768,1280].forEach(width=>{const el=document.createElement("iframe");' +
        'el.width=width;el.height=800;el.onload=async()=>{const doc=el.contentDocument;' +
        'await doc.fonts.ready;const wrap=doc.querySelector(".logo-loader-image-wrap");' +
        'wrap.getAnimations().forEach(animation=>animation.finish());' +
        'const text=doc.querySelector(".logo-loader-tagline");' +
        'text.getAnimations().forEach(animation=>animation.finish());' +
        'const rect=text.getBoundingClientRect();' +
        'const loader=doc.querySelector(".logo-loader").getBoundingClientRect();' +
        'const range=doc.createRange();range.selectNodeContents(text);const bounds=range.getBoundingClientRect();' +
        'const noMotion=el.contentWindow.matchMedia("(prefers-reduced-motion: reduce)").matches;' +
        'const animation=el.contentWindow.getComputedStyle(wrap).animationName;' +
        'const shine=el.contentWindow.getComputedStyle(wrap,"::after").animationName;' +
        'const logo=doc.querySelector(".logo-loader-image");' +
        'const logoRect=logo.getBoundingClientRect();' +
        'results.push({width,text:text.textContent.trim(),singleLine:bounds.height<=parseFloat(getComputedStyle(text).lineHeight)+1,' +
        'fits:bounds.left>=loader.left&&bounds.right<=loader.right&&rect.width>=bounds.width,' +
        'centerOffset:Math.abs((bounds.left+bounds.right-loader.left-loader.right)/2),' +
        'logoCenterOffset:Math.abs((bounds.left+bounds.right-logoRect.left-logoRect.right)/2),' +
        'bannerWidthDifference:Math.abs(rect.width-logoRect.width),' +
        'fontWeight:getComputedStyle(text).fontWeight,spanWeight:getComputedStyle(text.querySelector("span")).fontWeight,' +
        'gradient:getComputedStyle(text).backgroundImage,spanFill:getComputedStyle(text.querySelector("span")).webkitTextFillColor,' +
        'progressGradient:getComputedStyle(doc.querySelector(".logo-loader-progress span")).backgroundImage,' +
        'fontSize:parseFloat(getComputedStyle(text).fontSize),animation,shine,noMotion,clipping:getComputedStyle(wrap).overflow,logoWidth:getComputedStyle(logo).width,wrapWidth:getComputedStyle(wrap).width});' +
        'if(++done===4)document.body.dataset.result=JSON.stringify(results)};el.srcdoc=frame;document.body.appendChild(el)});' +
        '</script>';
    const server = http.createServer((req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(document));
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());
    const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'vtf-logo-layout-'));
    try {
        async function run(reduced) {
            const output = await new Promise((resolve, reject) => {
                const child = spawn(edge, ['--headless', '--disable-gpu', '--no-first-run',
                    '--user-data-dir=' + profile, '--virtual-time-budget=2000', '--dump-dom',
                    ...(reduced ? ['--force-prefers-reduced-motion'] : []),
                    'http://127.0.0.1:' + server.address().port], { windowsHide: true });
                let stdout = '', stderr = '';
                child.stdout.on('data', data => { stdout += data; });
                child.stderr.on('data', data => { stderr += data; });
                child.on('error', reject);
                child.on('close', code => code === 0 ? resolve(stdout) : reject(new Error(stderr)));
            });
            const result = output.match(/data-result="([^"]+)"/);
            assert.ok(result, 'browser did not report layout results');
            return JSON.parse(result[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
        }
        for (const reduced of [false, true]) {
            const entries = await run(reduced);
            assert.equal(entries.length, 4);
            for (const entry of entries) {
                assert.equal(entry.text, 'The Address To Your New Life Style.');
                assert.equal(entry.singleLine, true, entry.width + 'px must remain on one line');
                assert.equal(entry.fits, true, entry.width + 'px must not clip');
                assert.ok(entry.centerOffset < 1, entry.width + 'px tagline must be centered');
                assert.ok(entry.logoCenterOffset < 1, entry.width + 'px tagline must be centered under the banner');
                assert.ok(entry.bannerWidthDifference < 1, entry.width + 'px tagline and banner must share the same width');
                assert.equal(entry.fontWeight, '700');
                assert.equal(entry.spanWeight, '700');
                assert.match(entry.gradient, /linear-gradient\(90deg, rgb\(23, 78, 128\), rgb\(230, 107, 0\)\)/);
                assert.equal(entry.spanFill, 'rgba(0, 0, 0, 0)');
                assert.match(entry.progressGradient, /rgb\(230, 107, 0\)/);
                if (entry.width >= 768) assert.ok(Math.abs(entry.fontSize - Math.min(27.8, entry.width * .035)) < .1, 'desktop font follows responsive sizing');
                assert.equal(entry.noMotion, reduced);
                assert.equal(entry.animation, reduced ? 'none' : 'logo-loader-depth');
                assert.equal(entry.shine, reduced ? 'none' : 'logo-loader-sweep');
                assert.equal(entry.clipping, 'visible');
                assert.equal(entry.logoWidth, entry.wrapWidth);
            }
        }
    } finally {
        await fs.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
});
