'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../../frontend/assets/js/careers/careers-data.js'), 'utf8');

function setup(initial = {}) {
    const storage = new Map(Object.entries(initial));
    const window = { localStorage: {
        getItem: key => storage.has(key) ? storage.get(key) : null,
        setItem: (key, value) => storage.set(key, value)
    } };
    vm.runInNewContext(source, { window, console });
    return { data: window.VTFCareerData, storage };
}

test('junior civil engineer is a fresher role and other sample vacancies require 2+ years', () => {
    const { data } = setup();
    assert.ok(data.jobs.length);
    for (const job of data.jobs) {
        if (job.id === 'job-junior-civil-engineer') {
            assert.equal(job.experienceLevel, 'Fresher');
            assert.equal(job.minExperience, 0);
            assert.equal(job.maxExperience, 2);
            continue;
        }
        assert.equal(job.experienceLevel, 'Experienced', job.id);
        assert.equal(job.minExperience, 2, job.id);
        assert.equal(job.maxExperience, 2, job.id);
    }
});

test('saved junior vacancy is restored without changing other jobs', () => {
    const old = [
        { id: 'job-civil-engineer', demo: true, status: 'Closed', experienceLevel: 'Experienced', minExperience: 3, maxExperience: 6 },
        { id: 'job-junior-civil-engineer', demo: true, status: 'Published', experienceLevel: 'Experienced', minExperience: 2, maxExperience: 2 },
        { id: 'custom-job', demo: false, experienceLevel: 'Fresher', minExperience: 0, maxExperience: 1 }
    ];
    const { data, storage } = setup({ vtf_career_jobs_v1: JSON.stringify(old), vtf_career_sample_experience_v2: '1' });
    const jobs = data.loadJobs();
    assert.equal(jobs[0].status, 'Closed');
    assert.equal(jobs[0].minExperience, 3);
    assert.equal(jobs[0].maxExperience, 6);
    assert.equal(jobs[1].experienceLevel, 'Fresher');
    assert.equal(jobs[1].minExperience, 0);
    assert.equal(jobs[2].experienceLevel, 'Fresher');
    assert.equal(jobs[2].minExperience, 0);
    assert.equal(JSON.parse(storage.get('vtf_career_jobs_v1'))[1].minExperience, 0);
    jobs[0].minExperience = 5;
    storage.set('vtf_career_jobs_v1', JSON.stringify(jobs));
    assert.equal(data.loadJobs()[0].minExperience, 5);
});
