'use strict';

const { createBackendClient } = require('../../services/supabase/client');
const { authenticateAdmin } = require('../../middleware/admin-auth');
const { prepare, respond, readJson } = require('../../middleware/auth-http');

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const allowed = ['id', 'name', 'role', 'experience', 'bio', 'skills', 'display_order',
    'status', 'director', 'media_asset_id', 'preserve_legacy'];

function validMembers(members) {
    if (!Array.isArray(members) || members.length > 100) return false;
    const ids = new Set();
    let directors = 0;
    return members.every(member => {
        if (!member || typeof member !== 'object' || Array.isArray(member) ||
            Object.keys(member).some(key => !allowed.includes(key))) return false;
        if (member.id !== null && (typeof member.id !== 'string' || !uuid.test(member.id) || ids.has(member.id.toLowerCase()))) return false;
        if (member.id) ids.add(member.id.toLowerCase());
        if (member.media_asset_id !== null && (typeof member.media_asset_id !== 'string' || !uuid.test(member.media_asset_id))) return false;
        if (typeof member.name !== 'string' || !member.name.trim() || member.name.trim().length > 160 ||
            typeof member.role !== 'string' || !member.role.trim() || member.role.trim().length > 160 ||
            typeof member.experience !== 'string' || member.experience.length > 200 ||
            typeof member.bio !== 'string' || member.bio.length > 2000 ||
            typeof member.skills !== 'string' || member.skills.length > 500 ||
            !Number.isInteger(member.display_order) || member.display_order < 0 || member.display_order > 999999999 ||
            !['active', 'inactive'].includes(member.status) ||
            typeof member.director !== 'boolean' || typeof member.preserve_legacy !== 'boolean') return false;
        if (member.director) directors++;
        return directors <= 1;
    });
}

module.exports = async function team(req, res) {
    const method = req.method === 'OPTIONS' ? req.headers['access-control-request-method'] : req.method;
    if (!['GET', 'PUT'].includes(method)) {
        res.setHeader('Allow', 'GET, PUT, OPTIONS');
        return respond(res, 405, { error: 'Method not allowed.' });
    }
    if (!prepare(req, res, method)) return;
    try {
        if (method === 'PUT' && !await authenticateAdmin(req)) return respond(res, 401, { error: 'Admin authentication required.' });
        const db = createBackendClient();
        if (method === 'GET') {
            const admin = new URL(req.url, 'http://localhost').searchParams.get('admin') === '1';
            if (admin && !await authenticateAdmin(req)) return respond(res, 401, { error: 'Admin authentication required.' });
            const { data, error } = await db.rpc('team_snapshot');
            if (error) throw error;
            if (admin) return respond(res, 200, data);
            return respond(res, 200, data.members.filter(member => member.status === 'active').map(member => ({
                name: member.name, role: member.role, experience: member.experience,
                bio: member.bio, skills: member.skills, display_order: member.display_order,
                director: member.director, image: member.public_url || member.legacy_image_url || ''
            })));
        }
        let body;
        try {
            body = await readJson(req, 512 * 1024);
        } catch (error) {
            return respond(res, error.status || 400, { error: error.status ? error.message : 'Invalid request body.' });
        }
        if (Object.keys(body).some(key => !['members', 'version'].includes(key)) ||
            !/^[a-f0-9]{32}$/.test(body.version || '') || !validMembers(body.members)) {
            return respond(res, 400, { error: 'The team draft contains invalid or incomplete information.' });
        }
        const { data, error } = await db.rpc('team_save', { p_members: body.members, p_version: body.version });
        if (error && error.code === '40001') return respond(res, 409, { error: 'Team data changed elsewhere. Reload before saving.' });
        if (error && ['22023', '22P02', '23503'].includes(error.code)) return respond(res, 400, { error: 'The team draft contains invalid or unavailable information.' });
        if (error) throw error;
        return respond(res, 200, data);
    } catch (error) {
        console.error('[team] Database or session service unavailable.');
        return respond(res, 503, { error: 'Team service is temporarily unavailable.' });
    }
};

module.exports.validMembers = validMembers;
