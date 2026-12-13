'use strict';

const { validateOrigin } = require('../utils/allowed-origin');

const MAX_BODY_BYTES = 4096;

function respond(res, status, payload, cacheControl = 'no-store') {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', cacheControl);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(JSON.stringify(payload));
}

function respondPublic(req, res, payload) {
    const url = new URL(req.url, 'http://localhost');
    const params = [...url.searchParams.entries()];
    const cacheable = req.method === 'GET' && params.length === 1 &&
        params[0][0] === 'public' && params[0][1] === '1';
    return respond(res, 200, payload, cacheable ? 'private, max-age=15, must-revalidate' : 'no-store');
}

function prepare(req, res, method) {
    res.setHeader('Cache-Control', 'no-store');
    const origin = req.headers.origin;
    const { configured, matched } = validateOrigin(origin);
    res.setHeader('Vary', 'Origin');
    if (!configured || (origin && !matched)) {
        respond(res, 403, { error: 'Request origin is not allowed.' });
        return false;
    }
    if (origin) {
        res.setHeader('Access-Control-Allow-Origin', matched);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
    }
    res.setHeader('Access-Control-Allow-Methods', method + ', OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-VTF-CSRF');
    if (req.method === 'OPTIONS') {
        if (!origin) {
            respond(res, 403, { error: 'Request origin is required.' });
        } else {
            res.statusCode = 204;
            res.end();
        }
        return false;
    }
    if (req.method !== method) {
        res.setHeader('Allow', method + ', OPTIONS');
        respond(res, 405, { error: 'Method not allowed.' });
        return false;
    }
    if (method !== 'GET' && (!matched || req.headers['x-vtf-csrf'] !== '1')) {
        respond(res, 403, { error: 'Request origin or security header is invalid.' });
        return false;
    }
    return true;
}

async function readJson(req, maxBytes = MAX_BODY_BYTES) {
    if (!/^application\/json(?:\s*;|$)/i.test(String(req.headers['content-type'] || ''))) {
        const error = new Error('Content-Type must be application/json.');
        error.status = 415;
        throw error;
    }
    let raw = '';
    if (req.body !== undefined && req.body !== null) {
        raw = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
        if (Buffer.byteLength(raw, 'utf8') > maxBytes) {
            const error = new Error('Request body is too large.');
            error.status = 413;
            throw error;
        }
    } else {
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
            size += chunk.length;
            if (size > maxBytes) {
                const error = new Error('Request body is too large.');
                error.status = 413;
                throw error;
            }
            chunks.push(chunk);
        }
        raw = Buffer.concat(chunks).toString('utf8');
    }
    try {
        const body = JSON.parse(raw);
        if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Invalid body');
        return body;
    } catch (error) {
        const invalid = new Error('Request body must be a JSON object.');
        invalid.status = 400;
        throw invalid;
    }
}

module.exports = { respond, respondPublic, prepare, readJson };
