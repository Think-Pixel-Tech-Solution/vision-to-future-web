'use strict';

const {
    EmailConfigurationError,
    sendEnquiryEmail
} = require('../../services/resend/email-service');
const {createHash} = require('node:crypto');
const {validatePopup} = require('../../utils/popup-enquiry');
const popupRequests = new Map();
const popupRates = new Map();

const MAX_BODY_BYTES = 16 * 1024;
const ALLOWED_SERVICES = new Set([
    'Planning',
    'Approval Works',
    'Construction Works',
    'Renovation Works',
    'Consulting'
]);

function respond(res, statusCode, payload) {
    res.statusCode = statusCode;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(payload));
}

function setCorsHeaders(req, res) {
    const origin = req.headers.origin;
    const allowedOrigin = process.env.ALLOWED_ORIGIN || process.env.FRONTEND_URL;

    if (origin && (!allowedOrigin || origin !== allowedOrigin)) {
        return false;
    }

    if (origin) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    return true;
}

async function readJsonBody(req) {
    if (req.body !== undefined && req.body !== null) {
        const body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
        if (Buffer.byteLength(body, 'utf8') > MAX_BODY_BYTES) {
            const error = new Error('Request body is too large.');
            error.statusCode = 413;
            throw error;
        }
        try {
            return typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
        } catch (error) {
            const invalidJson = new Error('Request body must be valid JSON.');
            invalidJson.statusCode = 400;
            throw invalidJson;
        }
    }

    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
        size += chunk.length;
        if (size > MAX_BODY_BYTES) {
            const error = new Error('Request body is too large.');
            error.statusCode = 413;
            throw error;
        }
        chunks.push(chunk);
    }

    try {
        return JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch (error) {
        const invalidJson = new Error('Request body must be valid JSON.');
        invalidJson.statusCode = 400;
        throw invalidJson;
    }
}

function validateEnquiry(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return null;
    }
    if (body.kind === 'project-popup') return validatePopup(body);
    if (body.kind !== undefined) return null;

    const fields = ['name', 'email', 'phone', 'city', 'service', 'message'];
    const enquiry = {};
    for (const field of fields) {
        if (typeof body[field] !== 'string') {
            return null;
        }
        enquiry[field] = body[field].trim();
    }

    const phoneDigits = enquiry.phone.replace(/\D/g, '');
    if (!enquiry.name || enquiry.name.length > 120
        || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(enquiry.email) || enquiry.email.length > 254
        || !/^[+\d\s().-]+$/.test(enquiry.phone) || phoneDigits.length < 7 || phoneDigits.length > 15
        || !enquiry.city || enquiry.city.length > 120
        || !ALLOWED_SERVICES.has(enquiry.service)
        || !enquiry.message || enquiry.message.length > 5000) {
        return null;
    }

    return enquiry;
}

async function handleEnquiry(req, res) {
    if (!setCorsHeaders(req, res)) {
        respond(res, 403, { error: 'This website is not allowed to submit enquiries.' });
        return;
    }

    if (req.method === 'OPTIONS') {
        res.statusCode = 204;
        res.end();
        return;
    }

    if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST, OPTIONS');
        respond(res, 405, { error: 'Method not allowed.' });
        return;
    }

    if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
        respond(res, 415, { error: 'Please submit the enquiry using the website form.' });
        return;
    }

    let enquiry;
    try {
        enquiry = validateEnquiry(await readJsonBody(req));
    } catch (error) {
        respond(res, error.statusCode || 400, {
            error: error.statusCode === 413 ? 'Your enquiry is too large.' : 'Please submit valid enquiry details.'
        });
        return;
    }

    if (!enquiry) {
        respond(res, 400, { error: 'Please check the required enquiry details and try again.' });
        return;
    }

    let idempotencyKey;
    if (enquiry.kind === 'project-popup') {
        idempotencyKey = 'vtf-popup-' + createHash('sha256').update(JSON.stringify(enquiry)).digest('hex');
        const now = Date.now();
        for (const [key, entry] of popupRequests) if (entry.expires < now) popupRequests.delete(key);
        for (const [key, entry] of popupRates) if (entry.expires < now) popupRates.delete(key);
        if (!popupRequests.has(idempotencyKey)) {
            // Process-local protection complements Resend's cross-instance idempotency.
            const ip = req.socket && req.socket.remoteAddress || 'unknown';
            const rate = popupRates.get(ip) || {count: 0, expires: now + 600000};
            if (rate.count >= 10 || popupRates.size >= 10000 || popupRequests.size >= 1000) {
                res.setHeader('Retry-After', '600');
                respond(res, 429, {error: 'Too many enquiries. Please wait a few minutes before trying again.'});
                return;
            }
            rate.count += 1;
            popupRates.set(ip, rate);
        }
    }
    const submittedAt = new Intl.DateTimeFormat('en-IN', {
        dateStyle: 'full',
        timeStyle: 'long',
        timeZone: 'Asia/Kolkata'
    }).format(enquiry.kind === 'project-popup' ? new Date(enquiry.submittedAt) : new Date());

    try {
        if (idempotencyKey) {
            let entry = popupRequests.get(idempotencyKey);
            if (!entry) {
                entry = {expires: Date.now() + 86400000, promise: sendEnquiryEmail(enquiry, submittedAt, idempotencyKey)};
                popupRequests.set(idempotencyKey, entry);
            }
            await entry.promise;
        } else {
            await sendEnquiryEmail(enquiry, submittedAt);
        }
        respond(res, 200, { message: 'Your enquiry was sent successfully.' });
    } catch (error) {
        if (idempotencyKey) popupRequests.delete(idempotencyKey);
        if (error instanceof EmailConfigurationError) {
            console.error('[api/enquiries] Email service configuration is incomplete.');
            respond(res, 503, { error: 'We could not send your enquiry right now. Please try again later.' });
            return;
        }

        const details = [];
        if (error.providerStatus) details.push('HTTP ' + error.providerStatus);
        if (error.providerCode) details.push('code ' + error.providerCode);
        console.error('[api/enquiries] Email delivery failed' + (details.length ? ' (' + details.join(', ') + ')' : '') + '.');
        respond(res, 502, { error: 'We could not send your enquiry right now. Please try again later.' });
    }
}

module.exports = handleEnquiry;
