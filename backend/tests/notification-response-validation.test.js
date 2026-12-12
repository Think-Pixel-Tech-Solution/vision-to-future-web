'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function client(file, data, failure) {
    const location = {hostname: 'example.test', origin: 'https://example.test', protocol: 'https:'};
    const window = {location, VTFBlogData: {slugify: value => value, formatBytes: value => value}};
    const context = vm.createContext({
        window, location,
        fetch: async () => {
            if (failure) throw new Error('network unavailable');
            return {ok: true, status: 200, json: async () => data};
        }
    });
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../../frontend/assets/js', file), 'utf8'), context);
    return window;
}

test('admin API clients reject unsuccessful or malformed application responses', async () => {
    let w = client('common/pricing-api.js', {success: false});
    await assert.rejects(w.VTFPricingAPI.remove('basic'));
    w = client('common/pricing-api.js', {});
    await assert.rejects(w.VTFPricingAPI.create({id: 'basic'}));
    w = client('common/homepage-stats-api.js', {});
    await assert.rejects(w.VTFHomepageStatsAPI.clear());
    await assert.rejects(w.VTFHomepageStatsAPI.save([]));
    w = client('common/projects-api.js', {success: false});
    await assert.rejects(w.VTFProjectsAPI.save([], 'v1'));
    w = client('common/team-api.js', {error: 'failed'});
    await assert.rejects(w.VTFTeamAPI.save([], 'v1'));
    w = client('blog/blog-api-data.js', {});
    await assert.rejects(w.VTFBlogData.deleteMedia('id'));
    w = client('common/pricing-api.js', null, true);
    await assert.rejects(w.VTFPricingAPI.remove('basic'), /network unavailable/);
});
