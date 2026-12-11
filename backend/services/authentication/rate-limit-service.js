'use strict';

const crypto = require('node:crypto');
const net = require('node:net');
const { createBackendClient } = require('../supabase/client');

async function retryAfter(req) {
    const address = process.env.VERCEL === '1'
        ? req.headers['x-vercel-forwarded-for']
        : req.socket && req.socket.remoteAddress;
    const secret = process.env.ADMIN_PASSWORD_HASH;
    if (typeof address !== 'string' || !net.isIP(address) || !secret) {
        throw new Error('Cannot identify the login request.');
    }
    const key = crypto.createHmac('sha256', secret).update(address).digest('hex');
    const { data, error } = await createBackendClient().rpc('admin_login_retry_after', { p_key: key });
    if (error || !Number.isInteger(data) || data < 0 || data > 900) {
        throw new Error('Login rate limit is unavailable.');
    }
    return data;
}

module.exports = { retryAfter };
