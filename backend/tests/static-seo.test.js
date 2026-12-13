'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const frontend = path.join(__dirname, '../../frontend');
const routes = {
    'index.html': '/',
    'about.html': '/about',
    'services.html': '/services',
    'planning.html': '/planning',
    'approval-works.html': '/approval-works',
    'construction-works.html': '/construction-works',
    'projects.html': '/projects',
    'blogs.html': '/blogs',
    'pricing.html': '/pricing',
    'contact.html': '/contact'
};

test('public static pages expose unique metadata and apex canonical URLs', () => {
    const titles = new Set();
    const descriptions = new Set();
    for (const [file, route] of Object.entries(routes)) {
        const html = fs.readFileSync(path.join(frontend, file), 'utf8');
        const titlesFound = [...html.matchAll(/<title>([^<]+)<\/title>/g)];
        const descriptionsFound = [...html.matchAll(/<meta name="description" content="([^"]+)">/g)];
        const canonicals = [...html.matchAll(/<link rel="canonical" href="([^"]+)">/g)];
        const headings = [...html.matchAll(/<h1(?:\s[^>]*)?>/gi)];
        assert.equal(titlesFound.length, 1, file);
        assert.equal(descriptionsFound.length, 1, file);
        assert.equal(canonicals.length, 1, file);
        assert.equal(headings.length, 1, file + ' should have one H1');
        assert.equal(canonicals[0][1], 'https://vfassociates.com' + route);
        titles.add(titlesFound[0][1]);
        descriptions.add(descriptionsFound[0][1]);
        assert.match(html, /<meta name="robots" content="index, follow">/);
        assert.match(html, /<meta property="og:type" content="website">/);
        assert.ok(html.includes('<meta property="og:url" content="https://vfassociates.com' + route + '">'));
        for (const property of ['og:title', 'og:description', 'og:image']) {
            assert.equal([...html.matchAll(new RegExp('<meta property="' + property + '" ', 'g'))].length, 1, file);
        }
        for (const name of ['twitter:card', 'twitter:title', 'twitter:description', 'twitter:image']) {
            assert.equal([...html.matchAll(new RegExp('<meta name="' + name + '" ', 'g'))].length, 1, file);
        }
    }
    assert.equal(titles.size, Object.keys(routes).length);
    assert.equal(descriptions.size, Object.keys(routes).length);
});

test('homepage organization structured data is valid JSON and uses the public domain', () => {
    const html = fs.readFileSync(path.join(frontend, 'index.html'), 'utf8');
    const scripts = [...html.matchAll(/<script type="application\/ld\+json">([^<]+)<\/script>/g)];
    assert.equal(scripts.length, 1);
    const organization = JSON.parse(scripts[0][1]);
    assert.equal(organization['@type'], 'Organization');
    assert.equal(organization.url, 'https://vfassociates.com/');
    assert.equal(new URL(organization.logo).origin, 'https://vfassociates.com');
});

test('public page breadcrumbs and service structured data describe canonical routes', () => {
    for (const [file, route] of Object.entries(routes)) {
        if (route === '/') continue;
        const html = fs.readFileSync(path.join(frontend, file), 'utf8');
        const records = [...html.matchAll(/<script type="application\/ld\+json">([^<]+)<\/script>/g)]
            .map(match => JSON.parse(match[1]));
        const breadcrumb = records.filter(record => record['@type'] === 'BreadcrumbList');
        assert.equal(breadcrumb.length, 1, file);
        assert.equal(breadcrumb[0].itemListElement[0].item, 'https://vfassociates.com/');
        assert.equal(breadcrumb[0].itemListElement.at(-1).item, 'https://vfassociates.com' + route);
        breadcrumb[0].itemListElement.forEach((item, index) => {
            assert.equal(item.position, index + 1);
            assert.equal(new URL(item.item).origin, 'https://vfassociates.com');
        });
        const service = records.filter(record => record['@type'] === 'Service');
        assert.equal(service.length, ['/planning', '/approval-works', '/construction-works'].includes(route) ? 1 : 0, file);
        if (service.length) assert.equal(service[0].url, 'https://vfassociates.com' + route);
    }
});
