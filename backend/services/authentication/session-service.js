'use strict';

const crypto = require('node:crypto');
const { createBackendClient } = require('../supabase/client');

function client() {
    return createBackendClient();
}

function hashToken(token) {
    return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

function validToken(token) {
    return typeof token === 'string' && /^[a-f0-9]{64}$/.test(token);
}

async function createSession(username, durationSeconds) {
    const token = crypto.randomBytes(32).toString('hex');
    const now = new Date();
    const expires = new Date(now.getTime() + durationSeconds * 1000);
    const { error } = await client().from('admin_sessions').insert({
        username: username,
        token_hash: hashToken(token),
        created_at: now.toISOString(),
        expires_at: expires.toISOString(),
        revoked_at: null
    });
    if (error) throw new Error('Could not create admin session.');
    return token;
}

async function findSession(token) {
    if (!validToken(token)) return null;
    const { data, error } = await client().from('admin_sessions')
        .select('username,expires_at,revoked_at')
        .eq('token_hash', hashToken(token))
        .maybeSingle();
    if (error) throw new Error('Could not validate admin session.');
    if (!data || data.revoked_at !== null || !Number.isFinite(Date.parse(data.expires_at)) || Date.parse(data.expires_at) <= Date.now()) return null;
    return { username: data.username };
}

async function revokeSession(token) {
    if (!validToken(token)) return;
    const { error } = await client().from('admin_sessions')
        .update({ revoked_at: new Date().toISOString() })
        .eq('token_hash', hashToken(token)).is('revoked_at', null);
    if (error) throw new Error('Could not revoke admin session.');
}

module.exports = { createSession, findSession, revokeSession, hashToken, validToken };
