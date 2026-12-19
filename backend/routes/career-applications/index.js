'use strict';

const crypto = require('node:crypto');
const { PutObjectCommand, HeadObjectCommand, GetObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const { prepare, respond, readJson } = require('../../middleware/auth-http');
const { createR2Client } = require('../../services/cloudflare/r2-client');
const {
    EmailConfigurationError,
    sendJobApplicationEmail
} = require('../../services/resend/email-service');

const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;
const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;
const preparedUploads = new Map();
const submittedApplications = new Map();
const submissionRates = new Map();
const MIME_TYPES = new Set([
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
]);
const EXTENSIONS = {
    'application/pdf': 'pdf',
    'application/msword': 'doc',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx'
};

function safeText(value, maxLength, required) {
    if (typeof value !== 'string') return null;
    const text = value.trim();
    if ((required && !text) || text.length > maxLength) return null;
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text)) return null;
    return text;
}

function validateApplication(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
    const personal = body.personal;
    const education = body.education;
    const documents = body.documents;
    const job = body.job || {};
    if (!personal || !education || !documents) return null;

    const personalResult = {
        name: safeText(personal.name, 100, true),
        email: safeText(personal.email, 160, true),
        mobile: safeText(personal.mobile, 18, true),
        city: safeText(personal.city, 100, true),
        state: safeText(personal.state, 100, true)
    };
    if (Object.values(personalResult).some(function (value) { return value === null; })) return null;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(personalResult.email)) return null;
    const phoneDigits = personalResult.mobile.replace(/\D/g, '');
    let normalizedPhone = phoneDigits;
    if (normalizedPhone.startsWith('91') && normalizedPhone.length === 12) normalizedPhone = normalizedPhone.slice(2);
    if (!/^[6-9]\d{9}$/.test(normalizedPhone)) return null;

    const educationResult = {
        qualification: safeText(education.qualification, 40, true),
        institutionName: safeText(education.institutionName, 140, true),
        passingYear: Number(education.passingYear),
        experienceLevel: safeText(education.experienceLevel, 20, true),
        years: Number(education.years),
        previousCompany: safeText(education.previousCompany || '', 140, false),
        workExperience: safeText(education.workExperience || '', 1200, false)
    };
    if (['BE', 'B.Tech', 'Diploma'].indexOf(educationResult.qualification) === -1) return null;
    if (!Number.isInteger(educationResult.passingYear) || educationResult.passingYear < 1950 || educationResult.passingYear > new Date().getFullYear() + 1) return null;
    if (!['Fresher', 'Experienced'].includes(educationResult.experienceLevel)) return null;
    if (educationResult.experienceLevel === 'Experienced') {
        if (!Number.isInteger(educationResult.years) || educationResult.years < 1 || educationResult.years > 60) return null;
        if (!educationResult.previousCompany || !educationResult.workExperience) return null;
    } else {
        educationResult.years = 0;
        educationResult.previousCompany = '';
        educationResult.workExperience = '';
    }
    if (Object.values(educationResult).some(function (value) { return value === null; })) return null;

    if (typeof documents !== 'object' || !Array.isArray(documents.resume) ||
        documents.resume.length !== 1) return null;
    const categories = ['resume', 'certificates', 'experienceCertificates', 'portfolio'];
    for (const category of categories) {
        if (!Array.isArray(documents[category])) documents[category] = [];
        if ((category === 'resume' && documents[category].length !== 1) ||
            (category !== 'resume' && documents[category].length > 2)) return null;
    }
    if (body.consent !== true) return null;

    return {
        personal: personalResult,
        education: educationResult,
        documents,
        job: {
            jobId: safeText(job.jobId || '', 80, false) || '',
            title: safeText(job.title || 'General Application', 180, true),
            department: safeText(job.department || '', 80, false) || '',
            employmentType: safeText(job.employmentType || 'Full-time', 40, true)
        },
        consent: true
    };
}

function validReference(value) {
    return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function cleanPreparedUploads(now) {
    for (const [key, entry] of preparedUploads) {
        if (entry.expires < now) preparedUploads.delete(key);
    }
}

function cleanSubmissionState(now) {
    for (const [key, entry] of submittedApplications) {
        if (entry.expires < now) submittedApplications.delete(key);
    }
    for (const [key, entry] of submissionRates) {
        if (entry.expires < now) submissionRates.delete(key);
    }
}

async function prepareUpload(body) {
    if (!body || typeof body !== 'object') throw Object.assign(new Error('Invalid upload details.'), { status: 400 });
    if (Object.keys(body).some(function (key) { return !['action', 'category', 'filename', 'type', 'size'].includes(key); })) {
        throw Object.assign(new Error('Invalid upload details.'), { status: 400 });
    }
    const filename = safeText(body.filename, 180, true);
    const category = safeText(body.category, 40, true);
    if (!filename || !['resume', 'certificates', 'experienceCertificates', 'portfolio'].includes(category) ||
        !MIME_TYPES.has(body.type) || !Number.isSafeInteger(body.size) ||
        body.size < 1 || body.size > MAX_DOCUMENT_BYTES) {
        throw Object.assign(new Error('Choose a PDF, DOC or DOCX file up to 5 MB.'), { status: 400 });
    }
    const now = Date.now();
    cleanPreparedUploads(now);
    const uploadId = crypto.randomUUID();
    const safeName = filename.replace(/[^a-z0-9_. -]/gi, '_').replace(/\.{2,}/g, '_');
    const extension = EXTENSIONS[body.type];
    const key = 'career-applications/' + uploadId + '/' + category + '/' + crypto.randomBytes(8).toString('hex') + '.' + extension;
    const connection = createR2Client();
    let url;
    try {
        url = await getSignedUrl(connection.client, new PutObjectCommand({
            Bucket: connection.bucket,
            Key: key,
            ContentType: body.type,
            ContentLength: body.size,
            CacheControl: 'no-store'
        }), { expiresIn: 600 });
    } finally {
        connection.client.destroy();
    }
    preparedUploads.set(key, {
        expires: now + 600000,
        type: body.type,
        size: body.size,
        originalName: filename,
        category
    });
    return { uploadId, key, uploadUrl: url, originalName: filename, type: body.type, size: body.size };
}

async function retrieveAttachment(connection, documentRef) {
    if (!documentRef || typeof documentRef !== 'object') throw Object.assign(new Error('A required document reference is missing.'), { status: 400 });
    const key = safeText(documentRef.key, 500, true);
    if (!['resume', 'certificates', 'experienceCertificates', 'portfolio'].includes(documentRef.category) ||
        !validReference(documentRef.uploadId) ||
        key.indexOf('career-applications/' + documentRef.uploadId + '/' + documentRef.category + '/') !== 0) {
        throw Object.assign(new Error('Document reference could not be verified.'), { status: 400 });
    }
    if (!MIME_TYPES.has(documentRef.type) ||
        !Number.isSafeInteger(documentRef.size) ||
        documentRef.size < 1 ||
        documentRef.size > MAX_DOCUMENT_BYTES ||
        typeof documentRef.originalName !== 'string' ||
        documentRef.originalName.length > 180) {
        throw Object.assign(new Error('Uploaded document metadata could not be verified.'), { status: 400 });
    }
    const extension = documentRef.originalName.match(/\.(pdf|doc|docx)$/i);
    if (!extension || EXTENSIONS[documentRef.type] !== extension[1].toLowerCase()) {
        throw Object.assign(new Error('Uploaded document filename could not be verified.'), { status: 400 });
    }
    const head = await connection.client.send(new HeadObjectCommand({
        Bucket: connection.bucket,
        Key: key
    }));
    if (head.ContentLength !== documentRef.size || head.ContentType !== documentRef.type) {
        throw Object.assign(new Error('Uploaded document could not be verified.'), { status: 400 });
    }
    const object = await connection.client.send(new GetObjectCommand({
        Bucket: connection.bucket,
        Key: key
    }));
    const content = Buffer.from(await object.Body.transformToByteArray());
    if (!content.length || content.length !== documentRef.size) {
        throw Object.assign(new Error('The uploaded resume could not be retrieved.'), { status: 502 });
    }
    let validContent = false;
    if (documentRef.type === 'application/pdf') validContent = content.subarray(0, 5).toString('ascii') === '%PDF-' ;
    if (documentRef.type === 'application/msword') {
        validContent = content.subarray(0, 8).equals(Buffer.from('d0cf11e0a1b11ae1', 'hex'));
    }
    if (documentRef.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
        validContent = content.subarray(0, 4).equals(Buffer.from('504b0304', 'hex'));
    }
    if (!validContent) {
        throw Object.assign(new Error('Uploaded document content could not be verified.'), { status: 422 });
    }
    return {
        originalName: documentRef.originalName,
        content,
        contentType: documentRef.type,
        size: documentRef.size
    };
}

module.exports = async function careerApplications(req, res) {
    if (!prepare(req, res, 'POST')) return;

    let body;
    try {
        body = await readJson(req, 64 * 1024);
    } catch (error) {
        return respond(res, error.status || 400, { error: error.message });
    }

    if (body.action === 'prepare') {
        try {
            const result = await prepareUpload(body);
            return respond(res, 200, result);
        } catch (error) {
            if (error.status) return respond(res, error.status, { error: error.message });
            console.error('[career-applications] R2 prepare upload failed.');
            return respond(res, 503, { error: 'Document upload is temporarily unavailable. Please try again.' });
        }
    }
    if (body.action !== 'submit') {
        return respond(res, 400, { error: 'Invalid careers application request.' });
    }

    const application = validateApplication(body.application);
    if (!application) {
        return respond(res, 400, { error: 'Please check the required application details and try again.' });
    }

    const ip = req.socket && req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    cleanSubmissionState(now);
    const fingerprint = crypto.createHash('sha256').update(JSON.stringify(application)).digest('hex');
    let existing = submittedApplications.get(fingerprint);
    if (existing) return respond(res, 200, existing.result);

    const rate = submissionRates.get(ip) || { count: 0, expires: now + 600000 };
    if (rate.count >= 5 || submittedApplications.size >= 5000) {
        res.setHeader('Retry-After', '600');
        return respond(res, 429, { error: 'Too many applications. Please wait before trying again.' });
    }
    rate.count += 1;
    submissionRates.set(ip, rate);

    const reference = crypto.randomUUID();
    const submittedAt = new Intl.DateTimeFormat('en-IN', {
        dateStyle: 'full',
        timeStyle: 'long',
        timeZone: 'Asia/Kolkata'
    }).format(new Date());
    const idempotencyKey = 'vtf-career-' + fingerprint;
    let connection;
    try {
        connection = createR2Client();
        const categories = ['resume', 'certificates', 'experienceCertificates', 'portfolio'];
        const attachmentRefs = [];
        let totalBytes = 0;
        for (const category of categories) {
            for (const ref of application.documents[category]) {
                const attachment = await retrieveAttachment(connection, ref);
                attachmentRefs.push(attachment);
                totalBytes += attachment.size;
            }
        }
        if (totalBytes > MAX_ATTACHMENT_BYTES) {
            throw Object.assign(new Error('The combined attachments exceed the email attachment limit.'), { status: 413 });
        }
        if (!application.documents.resume.length) {
            throw Object.assign(new Error('Resume upload is required.'), { status: 400 });
        }
        application.documents = {
            resume: application.documents.resume.map(function (ref) { return { originalName: ref.originalName }; }),
            certificates: application.documents.certificates.map(function (ref) { return { originalName: ref.originalName }; }),
            experienceCertificates: application.documents.experienceCertificates.map(function (ref) { return { originalName: ref.originalName }; }),
            portfolio: application.documents.portfolio.map(function (ref) { return { originalName: ref.originalName }; })
        };
        const emailId = await sendJobApplicationEmail(application, submittedAt, attachmentRefs, idempotencyKey);
        const result = { reference, status: 'submitted', emailId };
        submittedApplications.set(fingerprint, { expires: now + 86400000, result });
        return respond(res, 200, result);
    } catch (error) {
        if (error instanceof EmailConfigurationError) {
            console.error('[career-applications] Email service configuration is incomplete.');
            return respond(res, 503, { error: 'Application submission is temporarily unavailable. Please try again later.' });
        }
        if (error.status) return respond(res, error.status, { error: error.message });
        console.error('[career-applications] Submission or email delivery failed.');
        return respond(res, 502, { error: 'The application could not be submitted. Please retry; your entered details are preserved.' });
    } finally {
        if (connection) connection.client.destroy();
    }
};
