'use strict';

const SITE = 'https://vfassociates.com';
const BLOGS_API = 'https://api.vfassociates.com/api/blogs?public=1';
const PAGES = ['/', '/about', '/services', '/planning', '/approval-works',
    '/construction-works', '/projects', '/blogs', '/pricing', '/contact'];

function escapeXml(value) {
    return value.replace(/[<>&'"]/g, character => ({
        '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;'
    })[character]);
}

function entry(location, lastmod) {
    return '  <url><loc>' + escapeXml(location) + '</loc>' +
        (lastmod ? '<lastmod>' + lastmod + '</lastmod>' : '') + '</url>';
}

function generateSitemap(posts) {
    if (!Array.isArray(posts)) throw new Error('Public blog API did not return an array.');
    const entries = PAGES.map(path => entry(SITE + path));
    const seen = new Set();
    for (const post of posts) {
        if (!post || post.status !== 'published') continue;
        if (typeof post.slug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(post.slug)) {
            throw new Error('Published blog has an invalid slug.');
        }
        if (seen.has(post.slug)) throw new Error('Public blog API returned a duplicate slug.');
        seen.add(post.slug);
        const updated = post.updated_at || post.published_at || post.created_at;
        const date = updated && new Date(updated);
        if (updated && Number.isNaN(date.getTime())) throw new Error('Published blog has an invalid modification date.');
        entries.push(entry(SITE + '/blog-details?slug=' + encodeURIComponent(post.slug),
            date ? date.toISOString() : ''));
    }
    if (entries.length > 50000) throw new Error('Sitemap exceeds the 50,000 URL limit.');
    const xml = '<?xml version="1.0" encoding="UTF-8"?>\n' +
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
        entries.join('\n') + '\n</urlset>\n';
    if (Buffer.byteLength(xml, 'utf8') > 50 * 1024 * 1024) throw new Error('Sitemap exceeds the 50 MiB limit.');
    return xml;
}

module.exports = async function sitemap(req, res) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.setHeader('Allow', 'GET, HEAD');
        res.statusCode = 405;
        return res.end();
    }
    try {
        const response = await fetch(BLOGS_API, { signal: AbortSignal.timeout(8000) });
        if (!response.ok) throw new Error('Public blog API returned HTTP ' + response.status + '.');
        const xml = generateSitemap(await response.json());
        res.setHeader('Content-Type', 'application/xml; charset=utf-8');
        res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=300');
        res.statusCode = 200;
        return res.end(req.method === 'HEAD' ? undefined : xml);
    } catch (error) {
        console.error('[sitemap] Unable to generate sitemap:', error);
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.statusCode = 503;
        return res.end(req.method === 'HEAD' ? undefined : 'Sitemap temporarily unavailable.');
    }
};
