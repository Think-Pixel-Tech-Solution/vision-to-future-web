'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const pages = Object.freeze({
    '/': 'index.html', '/about': 'about.html', '/services': 'services.html', '/planning': 'planning.html',
    '/approval-works': 'approval-works.html', '/construction-works': 'construction-works.html',
    '/projects': 'projects.html', '/blogs': 'blogs.html', '/pricing': 'pricing.html', '/contact': 'contact.html'
});
const site = 'https://vfassociates.com';
function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, character => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
}
function replaceOne(html, expression, value) {
    const matches = html.match(new RegExp(expression.source, 'g'));
    if (!matches || matches.length !== 1) throw new Error('Static SEO template is incompatible.');
    return html.replace(expression, () => value);
}
function render(html, record, route) {
    const title = record.seo_title, description = record.meta_description;
    const ogTitle = record.og_title || title, ogDescription = record.og_description || description;
    const image = record.og_image || site + '/assets/images/header-banner.720.webp';
    const values = {
        'name:description': description, 'name:robots': record.robots_directive,
        'property:og:title': ogTitle, 'property:og:description': ogDescription,
        'property:og:image': image, 'name:twitter:card': record.twitter_card,
        'name:twitter:title': ogTitle, 'name:twitter:description': ogDescription, 'name:twitter:image': image
    };
    html = replaceOne(html, /<title>[^<]*<\/title>/, '<title>' + escapeHtml(title) + '</title>');
    for (const [key, value] of Object.entries(values)) {
        const attribute = key.slice(0, key.indexOf(':'));
        const fullName = key.slice(attribute.length + 1);
        const expression = new RegExp('<meta ' + attribute + '="' + fullName + '" content="[^"]*">');
        html = replaceOne(html, expression, '<meta ' + attribute + '="' + fullName + '" content="' + escapeHtml(value) + '">');
    }
    const canonical = '<link rel="canonical" href="' + site + route + '">';
    html = replaceOne(html, /<link rel="canonical" href="[^"]*">/, canonical);
    return html;
}
module.exports = async function staticPage(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    if (!['GET', 'HEAD'].includes(req.method)) {
        res.setHeader('Allow', 'GET, HEAD');
        res.statusCode = 405;
        return res.end();
    }
    const route = new URL(req.url, 'http://localhost').searchParams.get('seo_page');
    if (!Object.prototype.hasOwnProperty.call(pages, route)) {
        res.statusCode = 404;
        return res.end(req.method === 'HEAD' ? undefined : 'Page not found.');
    }
    try {
        const [html, response] = await Promise.all([
            fs.readFile(path.join(__dirname, '..', pages[route]), 'utf8'),
            fetch('https://api.vfassociates.com/api/homepage-stats?seo=1&public=1', { signal: AbortSignal.timeout(8000) })
        ]);
        if (!response.ok) throw new Error('SEO settings API returned HTTP ' + response.status);
        const records = await response.json();
        if (!Array.isArray(records)) throw new Error('Invalid SEO settings response.');
        const matches = records.filter(record => record && record.page_path === route && record.published === true);
        if (matches.length > 1) throw new Error('Duplicate SEO settings.');
        const record = matches[0];
        if (record && (['seo_title', 'meta_description', 'robots_directive', 'og_title', 'og_description', 'og_image', 'twitter_card']
            .some(key => typeof record[key] !== 'string') ||
            !['index, follow', 'noindex, follow', 'index, nofollow', 'noindex, nofollow'].includes(record.robots_directive) ||
            !['summary', 'summary_large_image'].includes(record.twitter_card))) throw new Error('Invalid SEO settings.');
        res.statusCode = 200;
        return res.end(req.method === 'HEAD' ? undefined : record ? render(html, record, route) : html);
    } catch (error) {
        console.error('[static-page] Unable to render page:', error);
        res.statusCode = 503;
        res.setHeader('X-Robots-Tag', 'noindex');
        return res.end(req.method === 'HEAD' ? undefined : 'Page temporarily unavailable.');
    }
};
