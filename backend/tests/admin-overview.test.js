'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const overview = require('../../frontend/assets/js/admin/admin-overview');

test('overview status totals are disjoint and include planning and on-hold in ongoing', () => {
    assert.deepEqual(overview.summarize([
        {lifecycleStatus:'completed',status:'ongoing'}, {lifecycleStatus:'planning',status:'delivered'},
        {lifecycleStatus:'on_hold'}, {lifecycleStatus:'in_progress'}, {status:'delivered'},
        {status:'ongoing'}, {status:'unrecognized'}
    ]),{total:7,delivered:2,ongoing:4,unknown:1});
    assert.deepEqual(overview.summarize([]),{total:0,delivered:0,ongoing:0,unknown:0});
});

test('growth uses recorded dates, month boundaries and delivered completions without fabricating missing dates', () => {
    const now = new Date(2026, 11, 9, 12);
    const model = overview.growth([
        {createdAt:new Date(2026,11,1).toISOString(),lifecycleStatus:'completed',completionDate:'2026-12-05'},
        {createdAt:new Date(2026,10,30).toISOString(),lifecycleStatus:'in_progress',completionDate:'2026-12-01'},
        {createdAt:'2026-01-01',lifecycleStatus:'completed',completionDate:'2026-11-01'},
        {createdAt:'invalid',lifecycleStatus:'completed'},
        {createdAt:'2027-01-01',lifecycleStatus:'completed',completionDate:'2027-02-01'}
    ],6,now);
    assert.equal(model.series.length,6);
    assert.equal(model.series[0].key,'2026-07');
    assert.equal(model.series[5].created,1);
    assert.equal(model.series[5].completed,1);
    assert.equal(model.series[4].created,1);
    assert.equal(model.series[4].completed,1);
    assert.equal(model.missingCreated,1);
    assert.equal(model.hasCompletions,true);
    const missing = overview.growth([{createdAt:null,lifecycleStatus:'completed'}],12,now);
    assert.equal(missing.hasCompletions,false);
    assert.equal(missing.missingCreated,1);
    assert.equal(missing.series.reduce((sum,item) => sum+item.created+item.completed,0),0);
    assert.equal(overview.growth([],24,new Date(2026,0,1)).series[0].key,'2024-02');
});

test('recent projects sort by creation, not edits, and return no more than five', () => {
    const records = Array.from({length:7},(_,i) => ({
        id:String(i),createdAt:new Date(2026,0,i+1).toISOString(),updatedAt:'2026-12-01'
    }));
    records.push({id:'missing',updatedAt:'2027-01-01'});
    assert.deepEqual(overview.recentProjects(records).map(item => item.id),['6','5','4','3','2']);
    assert.equal(records.length,8,'sorting must not mutate management data');
});

test('updates use saved timestamps, exclude future events, and never invent team creation events', () => {
    const events = overview.recentUpdates([
        {name:'Project',createdAt:'2026-11-01',updatedAt:'2026-11-02'},
        {name:'Future',createdAt:'2027-01-01'},
        {name:'Missing'}
    ],[
        {title:'Published',status:'published',created_at:'2026-10-01',published_at:'2026-10-03',updated_at:'2026-10-04'},
        {title:'Draft',status:'draft',created_at:'2026-11-03',updated_at:'2026-11-03'}
    ],[{name:'Team',updated_at:'2026-12-01'},{name:'No date'}],new Date(2026,11,9));
    assert.deepEqual(events.map(event => event.label),
        ['Team member updated','Project updated','Project added','Blog updated','Blog published']);
    assert.equal(events.some(event => event.label==='Team member added'),false);
    assert.deepEqual(overview.recentUpdates([],[],[],new Date()),[]);
});
