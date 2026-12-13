'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

const BLOGS_API = 'https://api.vfassociates.com/api/blogs?public=1';
const SITE = 'https://vfassociates.com';
const DEFAULT_IMAGE = SITE + '/assets/images/header-banner.720.webp';
const templatePath = path.join(__dirname, '../blog-details.html');

function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, character => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
}

function imageUrl(post) {
    const image = Array.isArray(post.media) && post.media.find(item =>
        item && item.media_role === 'featured' && item.media_type === 'image');
    if (!image) return DEFAULT_IMAGE;
    try {
        const url = new URL(image.public_url || image.legacy_url);
        return url.protocol === 'https:' ? url.href : DEFAULT_IMAGE;
    } catch (error) {
        return DEFAULT_IMAGE;
    }
}

function render(template, post) {
    template = template.replace(/\r\n/g, '\n');
    const required = [
        '    <meta name="description" content="Construction blog details from Vision To Future.">\n    <title>Blog Details | Vision To Future</title>',
        '<h1 class="blog-detail-title" id="blogDetailTitle">Loading...</h1>',
        '<article class="blog-detail-content" id="blogDetailContent"></article>'
    ];
    if (required.some(marker => template.split(marker).length !== 2)) {
        throw new Error('Blog page template is incompatible.');
    }
    const title = (post.seo_title || '').trim() || post.title + ' | Vision To Future';
    const description = (post.seo_description || '').trim() || (post.short_description || '').trim() ||
        'Read ' + post.title + ' from Vision To Future.';
    const canonical = SITE + '/blog-details?slug=' + encodeURIComponent(post.slug);
    const image = imageUrl(post);
    const article = {
        '@context': 'https://schema.org', '@type': 'BlogPosting', headline: post.title,
        description, mainEntityOfPage: canonical,
        publisher: { '@type': 'Organization', name: 'Vision To Future', url: SITE + '/' }
    };
    if (post.author && post.author.trim()) article.author = { '@type': 'Person', name: post.author.trim() };
    if (post.published_at && !Number.isNaN(new Date(post.published_at).getTime())) article.datePublished = post.published_at;
    if (post.updated_at && !Number.isNaN(new Date(post.updated_at).getTime())) article.dateModified = post.updated_at;
    if (image !== DEFAULT_IMAGE) article.image = image;
    const metas = [
        ['property', 'og:type', 'article'], ['property', 'og:site_name', 'Vision To Future'],
        ['property', 'og:title', title], ['property', 'og:description', description],
        ['property', 'og:url', canonical], ['property', 'og:image', image],
        ['name', 'twitter:card', 'summary_large_image'], ['name', 'twitter:title', title],
        ['name', 'twitter:description', description], ['name', 'twitter:image', image]
    ].map(([kind, key, value]) => '    <meta ' + kind + '="' + key + '" content="' + escapeHtml(value) + '">').join('\n');
    const head = '    <meta name="description" content="' + escapeHtml(description) + '">\n' +
        '    <title>' + escapeHtml(title) + '</title>\n' +
        '    <link rel="canonical" href="' + escapeHtml(canonical) + '">\n' +
        '    <meta name="robots" content="index, follow">\n' + metas + '\n' +
        '    <script id="blogStructuredData" type="application/ld+json">' +
        JSON.stringify(article).replace(/</g, '\\u003c') + '</script>';
    return template
        .replace(required[0], () => head)
        .replace(required[1],
            () => '<h1 class="blog-detail-title" id="blogDetailTitle">' + escapeHtml(post.title) + '</h1>')
        .replace(required[2],
            () => '<article class="blog-detail-content" id="blogDetailContent">' + post.content_html + '</article>');
}

function send(res, method, status, body) {
    res.statusCode = status;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (status !== 200) res.setHeader('X-Robots-Tag', 'noindex');
    return res.end(method === 'HEAD' ? undefined : body);
}

module.exports = async function blogPage(req, res) {
    if (!['GET', 'HEAD'].includes(req.method)) {
        res.setHeader('Allow', 'GET, HEAD');
        return send(res, req.method, 405, 'Method not allowed.');
    }
    const params = new URL(req.url, 'http://localhost').searchParams;
    const slugs = params.getAll('slug');
    if (slugs.length !== 1 || slugs[0].length > 200 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slugs[0])) {
        return send(res, req.method, 404, 'Blog not found.');
    }
    try {
        const response = await fetch(BLOGS_API, { signal: AbortSignal.timeout(8000) });
        if (!response.ok) throw new Error('Public blog API returned HTTP ' + response.status);
        const posts = await response.json();
        if (!Array.isArray(posts)) throw new Error('Invalid public blog API response.');
        const matches = posts.filter(post => post && post.status === 'published' && post.slug === slugs[0]);
        if (!matches.length) return send(res, req.method, 404, 'Blog not found.');
        const post = matches[0];
        if (matches.length !== 1 || typeof post.title !== 'string' || typeof post.content_html !== 'string' ||
            ['seo_title', 'seo_description', 'short_description', 'author'].some(key =>
                post[key] != null && typeof post[key] !== 'string')) throw new Error('Invalid public blog data.');
        return send(res, req.method, 200, render(await fs.readFile(templatePath, 'utf8'), post));
    } catch (error) {
        console.error('[blog-page] Unable to render blog:', error);
        return send(res, req.method, 503, 'Blog temporarily unavailable.');
    }
};
