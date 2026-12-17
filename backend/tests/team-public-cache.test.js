'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../../frontend/assets/js/public/team.js'), 'utf8');

function createPage(cached) {
    const values = new Map();
    if (cached) values.set('vtf_public_team_v1', JSON.stringify(cached));
    const errors = [];
    const requests = [];
    const listeners = {};
    function element() {
        return {
            children: [], attributes: {}, hidden: false,
            set textContent(value) { this.text = value; this.children = []; },
            get textContent() { return this.text || ''; },
            set src(value) { this.attributes.src = value; this.srcChanges = (this.srcChanges || 0) + 1; },
            getAttribute(name) { return this.attributes[name] || null; },
            appendChild(child) { this.children.push(child); }
        };
    }
    const container = element();
    const lead = element();
    lead.attributes.src = 'assets/images/about/about.jpg';
    const directorBio = element();
    const elements = {
        'team-profiles': container, aboutLeadImage: lead,
        aboutDirectorDetails: element(), aboutDirectorName: element(),
        aboutDirectorRole: element(), aboutDirectorBio: directorBio,
        aboutDirectorSkills: element()
    };
    const document = {
        hidden: false,
        getElementById: id => elements[id] || null,
        createElement: element,
        addEventListener: (name, callback) => { listeners[name] = callback; }
    };
    const storage = {
        getItem: key => values.get(key) || null,
        setItem: (key, value) => values.set(key, value)
    };
    const window = { VTFTeamAPI: { list: () => new Promise((resolve, reject) => requests.push({ resolve, reject })) } };
    vm.runInNewContext(source, {
        document, window, sessionStorage: storage, Date, JSON, Number, Array, Boolean, Infinity,
        console: { error: (...args) => errors.push(args), warn: (...args) => errors.push(args) }
    });
    return { container, lead, directorBio, requests, listeners, values, errors };
}

const director = { name: 'Director', role: 'Director', director: true, image: 'https://example.test/director.webp' };
const employee = { name: 'Engineer', role: 'Engineer', director: false, image: 'https://example.test/engineer.webp' };
const flush = () => new Promise(resolve => setImmediate(resolve));

test('director and team biographies preserve multiline text without interpreting HTML', async () => {
    const bio = 'Registered Engineer\n\nMember - Association of Civil Engineers\n<script>not markup</script>';
    const page = createPage();
    page.requests[0].resolve([{ ...director, bio }, { ...employee, bio }]);
    await flush();
    assert.equal(page.directorBio.textContent, bio);
    assert.equal(page.directorBio.children.length, 0);
    const card = page.container.children[0].children[0];
    const biography = card.children[1].children.find(child => child.className === 'team-bio');
    assert.equal(biography.textContent, bio);
    assert.equal(biography.children.length, 0);
    const css = fs.readFileSync(path.join(__dirname, '../../frontend/assets/css/style.css'), 'utf8');
    assert.match(css, /\.about-director-bio,\s*\.team-bio\s*\{[^}]*white-space:\s*pre-line;[^}]*overflow-wrap:\s*anywhere;/);
});

test('cached public team displays immediately and refreshes without rebuilding unchanged profiles', async () => {
    const page = createPage({ savedAt: Date.now(), team: [director, employee] });
    assert.equal(page.container.children.length, 1);
    assert.equal(page.lead.getAttribute('src'), director.image);
    const originalGrid = page.container.children[0];
    page.requests[0].resolve([director, employee]);
    await flush();
    assert.equal(page.container.children[0], originalGrid);
    assert.equal(page.lead.srcChanges, 1);

    page.listeners.visibilitychange();
    page.requests[1].resolve([{ ...director, name: 'Updated' }, employee]);
    await flush();
    assert.notEqual(page.container.children[0], originalGrid);
    assert.equal(page.lead.alt, 'Managing Director Updated');
    assert.equal(page.lead.srcChanges, 1);
    assert.equal(JSON.parse(page.values.get('vtf_public_team_v1')).team[0].name, 'Updated');
});

test('expired cache is ignored and refresh failures preserve already displayed profiles', async () => {
    const page = createPage({ savedAt: Date.now() - 300001, team: [director] });
    assert.equal(page.container.textContent, 'Loading team profiles...');
    page.requests[0].resolve([employee]);
    await flush();
    const originalGrid = page.container.children[0];
    page.listeners.visibilitychange();
    page.requests[1].reject(new Error('offline'));
    await flush();
    assert.equal(page.container.children[0], originalGrid);
    assert.equal(page.errors.length, 1);
});

test('initial errors are visible and older requests cannot overwrite newer results', async () => {
    const failed = createPage();
    failed.requests[0].reject(new Error('offline'));
    await flush();
    assert.equal(failed.container.textContent, 'Team profiles are temporarily unavailable.');

    const page = createPage();
    page.listeners.visibilitychange();
    page.requests[1].resolve([director]);
    await flush();
    page.requests[0].resolve([employee]);
    await flush();
    assert.equal(page.lead.getAttribute('src'), director.image);
    assert.equal(JSON.parse(page.values.get('vtf_public_team_v1')).team[0].name, 'Director');
});
