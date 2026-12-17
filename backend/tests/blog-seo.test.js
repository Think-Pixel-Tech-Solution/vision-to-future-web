'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../../frontend/assets/js/blog/blog-public.js'), 'utf8');

async function render(post) {
    let ready;
    const nodes = new Map();
    const headChildren = [];
    for (const id of ['blogDetailTitle', 'blogDetailMeta', 'blogDetailContent', 'blogDetailFeaturedMedia',
        'blogDetailIntro', 'blogDetailImageGallery', 'blogDetailVideos']) {
        nodes.set(id, { innerHTML: '', textContent: '', hidden: false, classList: { add() {} }, querySelectorAll: () => [] });
    }
    const description = { tag: 'meta', attributes: { name: 'description', content: 'generic' },
        setAttribute(name, value) { this.attributes[name] = value; } };
    headChildren.push(description);
    const document = {
        title: '',
        head: {
            appendChild(node) { headChildren.push(node); if (node.id) nodes.set(node.id, node); },
            querySelector(selector) {
                const match = /^(\w+)\[(\w+)="([^"]+)"\]$/.exec(selector);
                return headChildren.find(node => node.tag === match[1] && node.attributes[match[2]] === match[3]) || null;
            }
        },
        createElement(tag) {
            return { tag, attributes: {}, setAttribute(name, value) { this.attributes[name] = value; } };
        },
        getElementById(id) { return nodes.get(id) || null; },
        addEventListener(name, callback) { if (name === 'DOMContentLoaded') ready = callback; }
    };
    const data = {
        load: () => Promise.resolve(),
        getBlogBySlug: slug => post && post.slug === slug ? post : null,
        getCategories: () => []
    };
    const window = { VTFBlogData: data, location: { search: '?slug=example' } };
    vm.runInNewContext(source, { window, document, URL, URLSearchParams, Promise, console });
    ready();
    await new Promise(resolve => setImmediate(resolve));
    return { document, nodes, headChildren };
}

test('published blog uses editor SEO fields, canonical and safe structured data', async () => {
    const { document, nodes, headChildren } = await render({
        slug: 'example', status: 'published', title: 'Plans </script><script>alert(1)</script>',
        seoTitle: '  Building plans  ', seoDescription: '  Editorial description  ',
        author: 'Editor', publishedAt: '2025-01-03T00:00:00Z', updatedAt: '2025-02-01T00:00:00Z',
        featuredMedia: { source: 'asset', type: 'image', url: 'https://media.example.com/photo.webp' },
        contentHtml: '<p>Article body</p>'
    });
    const tag = (type, key, value) => headChildren.find(node =>
        node.tag === type && node.attributes[key] === value);
    assert.equal(document.title, 'Building plans');
    assert.equal(tag('meta', 'name', 'description').attributes.content, 'Editorial description');
    assert.equal(headChildren.filter(node => node.attributes.name === 'description').length, 1);
    assert.equal(tag('link', 'rel', 'canonical').attributes.href, 'https://vfassociates.com/blog-details?slug=example');
    assert.equal(tag('meta', 'property', 'og:image').attributes.content, 'https://media.example.com/photo.webp');
    assert.equal(tag('meta', 'name', 'robots').attributes.content, 'index, follow');
    const json = nodes.get('blogStructuredData').textContent;
    assert.doesNotMatch(json, /<\/script/i);
    const article = JSON.parse(json);
    assert.equal(article['@type'], 'BlogPosting');
    assert.equal(article.author.name, 'Editor');
    assert.equal(article.datePublished, '2025-01-03T00:00:00Z');
    assert.equal(article.image, 'https://media.example.com/photo.webp');
    assert.equal(nodes.get('blogDetailContent').innerHTML, '<p>Article body</p>');
});

test('published blog falls back safely, and drafts do not acquire article metadata', async () => {
    const published = await render({ slug: 'example', status: 'published', title: 'Example',
        shortDescription: 'Summary', featuredMedia: { type: 'image', url: 'javascript:alert(1)' } });
    assert.equal(published.document.title, 'Example | Vision To Future');
    const article = JSON.parse(published.nodes.get('blogStructuredData').textContent);
    assert.equal(article.description, 'Summary');
    assert.equal(article.image, undefined);
    const draft = await render({ slug: 'example', status: 'draft', title: 'Private draft' });
    assert.equal(draft.nodes.get('blogDetailTitle').textContent, 'Blog not found');
    assert.equal(draft.nodes.has('blogStructuredData'), false);
    assert.equal(draft.headChildren.some(node => node.attributes.rel === 'canonical'), false);
});

test('a later API failure does not erase server-rendered article content', async () => {
    let ready;
    const body = { textContent: 'Server-rendered article' };
    const structured = {};
    const document = {
        getElementById(id) {
            if (id === 'blogDetailContent') return body;
            if (id === 'blogStructuredData') return structured;
            return null;
        },
        addEventListener(name, callback) { if (name === 'DOMContentLoaded') ready = callback; }
    };
    const window = { VTFBlogData: { load: () => Promise.reject(new Error('Unavailable')) } };
    const errors = [];
    vm.runInNewContext(source, { window, document, Promise, console: { error: (...args) => errors.push(args) } });
    ready();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(body.textContent, 'Server-rendered article');
    assert.equal(errors.length, 1);
});
