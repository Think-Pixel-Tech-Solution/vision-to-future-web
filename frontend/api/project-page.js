'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const SITE = 'https://vfassociates.com';
const API = 'https://api.vfassociates.com/api/';
const templatePath = path.join(__dirname, '../blog-details.html');

function escapeHtml(value) {
    return String(value || '').replace(/[&<>"']/g, character => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
}

async function getJson(endpoint) {
    const response = await fetch(API + endpoint + '?public=1', { signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error(endpoint + ' returned HTTP ' + response.status);
    const result = await response.json();
    if (!Array.isArray(result)) throw new Error('Invalid ' + endpoint + ' response.');
    return result;
}

function render(template, record, project) {
    const title = record.seo_title.trim() || project.name + ' | Vision To Future';
    const description = record.seo_description.trim() || (project.description || '').trim() ||
        'Explore ' + project.name + ' by Vision To Future.';
    const canonical = SITE + '/project?slug=' + encodeURIComponent(record.slug);
    const meta = [
        ['property', 'og:type', 'website'], ['property', 'og:site_name', 'Vision To Future'],
        ['property', 'og:title', title], ['property', 'og:description', description],
        ['property', 'og:url', canonical], ['property', 'og:image', SITE + '/assets/images/header-banner.720.webp'],
        ['name', 'twitter:card', 'summary'], ['name', 'twitter:title', title],
        ['name', 'twitter:description', description], ['name', 'twitter:image', SITE + '/assets/images/header-banner.720.webp']
    ].map(([kind, key, value]) => '    <meta ' + kind + '="' + key + '" content="' + escapeHtml(value) + '">').join('\n');
    const breadcrumb = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: SITE + '/' },
        { '@type': 'ListItem', position: 2, name: 'Projects', item: SITE + '/projects' },
        { '@type': 'ListItem', position: 3, name: project.name, item: canonical }
    ] };
    const head = '    <meta name="description" content="' + escapeHtml(description) + '">\n' +
        '    <title>' + escapeHtml(title) + '</title>\n    <link rel="canonical" href="' + escapeHtml(canonical) + '">\n' +
        '    <meta name="robots" content="index, follow">\n' + meta +
        '\n    <script type="application/ld+json">' + JSON.stringify(breadcrumb).replace(/</g, '\\u003c') + '</script>';
    const markers = [
        '    <meta name="description" content="Construction blog details from Vision To Future.">\n    <title>Blog Details | Vision To Future</title>',
        '<h1 class="blog-detail-title" id="blogDetailTitle">Loading...</h1>',
        '<article class="blog-detail-content" id="blogDetailContent"></article>'
    ];
    template = template.replace(/\r\n/g, '\n');
    if (markers.some(marker => template.split(marker).length !== 2)) throw new Error('Project template is incompatible.');
    let body = '';
    const cover = Array.isArray(project.media) && project.media.find(item => item && item.media_role === 'cover');
    if (cover) {
        try {
            const image = new URL(cover.public_url || cover.legacy_url);
            if (image.protocol === 'https:') body += '<img src="' + escapeHtml(image.href) + '" alt="' +
                escapeHtml(project.name) + '" loading="lazy">';
        } catch (error) {
            console.warn('[project-page] Invalid project image URL.');
        }
    }
    for (const [label, value] of [['Location', project.location], ['Category', project.category],
        ['Description', project.description], ['Overview', project.overview], ['Built-up area', project.built_up_area]]) {
        if (typeof value === 'string' && value.trim()) body += '<h2>' + label + '</h2><p>' + escapeHtml(value) + '</p>';
    }
    body += '<p><a href="/projects">Explore all projects</a></p>';
    return template.replace(markers[0], () => head)
        .replace(markers[1], () => '<h1 class="blog-detail-title" id="blogDetailTitle">' + escapeHtml(project.name) + '</h1>')
        .replace(markers[2], () => '<article class="blog-detail-content" id="blogDetailContent">' + body + '</article>')
        .replace(' data-page-data="blogs"', '')
        .replace(/    <script src="assets\/js\/blog\/[^"]+"><\/script>\n/g, '');
}

function send(res, method, status, body) {
    res.statusCode = status;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (status !== 200) res.setHeader('X-Robots-Tag', 'noindex');
    return res.end(method === 'HEAD' ? undefined : body);
}

module.exports = async function projectPage(req, res) {
    if (!['GET', 'HEAD'].includes(req.method)) {
        res.setHeader('Allow', 'GET, HEAD');
        return send(res, req.method, 405, 'Method not allowed.');
    }
    const slugs = new URL(req.url, 'http://localhost').searchParams.getAll('slug');
    if (slugs.length !== 1 || slugs[0].length > 200 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slugs[0]))
        return send(res, req.method, 404, 'Project not found.');
    try {
        const [publications, projects] = await Promise.all([getJson('projects?publication=1'), getJson('projects')]);
        const matches = publications.filter(item => item && item.published === true && item.slug === slugs[0]);
        if (!matches.length) return send(res, req.method, 404, 'Project not found.');
        const record = matches[0];
        const matchingProjects = projects.filter(item => item && item.id === record.project_id);
        if (matches.length !== 1 || matchingProjects.length !== 1 || typeof record.seo_title !== 'string' ||
            typeof record.seo_description !== 'string' || typeof matchingProjects[0].name !== 'string')
            throw new Error('Invalid published project data.');
        return send(res, req.method, 200, render(await fs.readFile(templatePath, 'utf8'), record, matchingProjects[0]));
    } catch (error) {
        console.error('[project-page] Unable to render project:', error);
        return send(res, req.method, 503, 'Project temporarily unavailable.');
    }
};
