'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const frontend = path.join(__dirname, '../../frontend');

test('public career links open a separate tab', () => {
    for (const page of ['index.html', 'about.html', 'approval-works.html', 'blog-details.html',
        'blogs.html', 'construction-works.html', 'contact.html', 'planning.html',
        'pricing.html', 'projects.html']) {
        const html = fs.readFileSync(path.join(frontend, page), 'utf8');
        const links = html.match(/<a\b[^>]*href="\/careers"[^>]*>/g) || [];
        assert.ok(links.length, page);
        for (const link of links) {
            assert.match(link, /target="_blank"/, page);
            assert.match(link, /rel="noopener noreferrer"/, page);
        }
    }
});

test('the careers portal has independent navigation and footer', () => {
    const html = fs.readFileSync(path.join(frontend, 'careers.html'), 'utf8');
    assert.match(html, /<main id="careersRoot"><\/main>/);
    assert.match(html, /aria-label="Careers navigation"/);
    assert.match(html, /aria-controls="careerPortalMenu"/);
    assert.match(html, /href="\/careers\/jobs"/);
    assert.match(html, /href="\/careers#about-careers"/);
    assert.doesNotMatch(html, /<a[^>]*data-career-nav="(?:career-contact|contact)"/);
    assert.match(html, /class="career-nav-cta" href="\/careers\?apply=general"/);
    assert.match(html, /Back to Main Website/);
    assert.match(html, /<footer class="career-portal-footer" id="career-contact">/);
    assert.doesNotMatch(html, /class="site-header"|class="site-footer"/);
});

test('contact fallback header uses the same apply action without a contact link', () => {
    const html = fs.readFileSync(path.join(frontend, 'careers/contact/index.html'), 'utf8');
    assert.doesNotMatch(html, /<a[^>]*data-career-nav="(?:career-contact|contact)"/);
    assert.match(html, /class="career-nav-cta" href="\/careers\?apply=general"/);
});
