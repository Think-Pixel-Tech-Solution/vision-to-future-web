'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { HeadObjectCommand, GetObjectCommand } = require('@aws-sdk/client-s3');
const r2 = require('../services/cloudflare/r2-client');

test('reduced application validates, retrieves the resume and sends a matching email', async t => {
    const oldEnv = {
        ALLOWED_ORIGIN: process.env.ALLOWED_ORIGIN,
        RESEND_API_KEY: process.env.RESEND_API_KEY,
        RESEND_FROM_EMAIL: process.env.RESEND_FROM_EMAIL,
        ENQUIRY_RECEIVER_EMAIL: process.env.ENQUIRY_RECEIVER_EMAIL
    };
    t.after(() => {
        for (const [key, value] of Object.entries(oldEnv)) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    });
    process.env.ALLOWED_ORIGIN = 'http://localhost:5500';
    process.env.RESEND_API_KEY = 'test-key';
    process.env.RESEND_FROM_EMAIL = 'sender@example.test';
    process.env.ENQUIRY_RECEIVER_EMAIL = 'recruitment@example.test';
    const pdf = Buffer.from('%PDF-test');
    t.mock.method(r2, 'createR2Client', () => ({
        bucket: 'test-bucket',
        client: {
            async send(command) {
                if (command instanceof HeadObjectCommand) return { ContentLength: pdf.length, ContentType: 'application/pdf' };
                if (command instanceof GetObjectCommand) return { Body: { transformToByteArray: async () => pdf } };
                throw new Error('Unexpected R2 command');
            },
            destroy() {}
        }
    }));
    let email;
    t.mock.method(globalThis, 'fetch', async (url, options) => {
        email = JSON.parse(options.body);
        return new Response(JSON.stringify({ id: 'email-id' }), { status: 200, headers: { 'content-type': 'application/json' } });
    });
    const handler = require('../routes/career-applications');
    const uploadId = 'c0d0e0f0-1234-4567-8123-123456789abc';
    const application = {
        personal: { name: 'Test Candidate', email: 'candidate@example.test', mobile: '9876543210', city: 'Madurai', state: 'Tamil Nadu' },
        education: { qualification: 'BE', institutionName: 'Test Institute', passingYear: 2020, experienceLevel: 'Fresher', years: 0 },
        documents: { resume: [{ uploadId, key: 'career-applications/' + uploadId + '/resume/file.pdf', category: 'resume',
            originalName: 'resume.pdf', type: 'application/pdf', size: pdf.length }] },
        job: { title: 'Engineer', department: 'Engineering', employmentType: 'Full-time' },
        consent: true
    };
    async function submit(value) {
        const req = { method: 'POST', headers: { origin: process.env.ALLOWED_ORIGIN, 'x-vtf-csrf': '1',
            'content-type': 'application/json' }, body: { action: 'submit', application: value }, socket: { remoteAddress: '127.0.0.1' } };
        const res = { setHeader() {}, end(body) { this.body = JSON.parse(body); } };
        await handler(req, res);
        return res;
    }
    assert.equal((await submit({ ...application, documents: { resume: [] } })).statusCode, 400);
    assert.equal((await submit({ ...application, personal: { ...application.personal, city: '' } })).statusCode, 400);
    const response = await submit(application);
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.status, 'submitted');
    assert.equal(email.attachments.length, 1);
    assert.equal(email.attachments[0].filename, 'resume.pdf');
    assert.equal(email.attachments[0].content_type, 'application/pdf');
    assert.equal(Buffer.from(email.attachments[0].content, 'base64').toString(), pdf.toString());
    for (const text of [email.html, email.text]) {
        assert.match(text, /resume\.pdf/);
        assert.doesNotMatch(text, /Date of Birth|Degree \/ Course|Specialisation|Relevant Skills|Educational Certificates|Experience Certificates|Portfolio/);
    }
});
