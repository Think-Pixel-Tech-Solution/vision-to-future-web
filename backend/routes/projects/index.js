'use strict';
const crypto = require('node:crypto');
const { createBackendClient } = require('../../services/supabase/client');
const { authenticateAdmin } = require('../../middleware/admin-auth');
const { prepare, respond, respondPublic, readJson } = require('../../middleware/auth-http');
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fields = ['id','name','location','category','description','built_up_area','progress','featured','lifecycle_status','progress_percent','media'];
const publicFields = ['id','name','location','type','category','status','lifecycle_status','progress',
    'progress_percent','description','overview','completion_date','plot_area','built_up_area','floors',
    'construction_type','featured','work_description','objectives','design_features','highlights',
    'key_materials','latest_update','handover_info'];
function publicProject(project) {
    const result = {};
    for (const key of publicFields) result[key] = project[key];
    result.media = (project.media || []).map(m => ({
        media_role: m.media_role, public_url: m.public_url, legacy_url: m.legacy_url
    }));
    result.updates = (project.updates || []).map(u => ({
        update_date: u.update_date, update_text: u.update_text,
        public_url: u.public_url, legacy_image_url: u.legacy_image_url
    }));
    return result;
}

function validProjects(projects) {
    if (!Array.isArray(projects) || projects.length > 100) return false;
    const ids = new Set();
    return projects.every(p => {
        if (!p || typeof p !== 'object' || Array.isArray(p) || Object.keys(p).some(k => !fields.includes(k))) return false;
        if (p.id !== null && (typeof p.id !== 'string' || !uuid.test(p.id) || ids.has(p.id.toLowerCase()))) return false;
        if (p.id) ids.add(p.id.toLowerCase());
        if (typeof p.name !== 'string' || !p.name.trim() || p.name.length > 160 ||
            typeof p.location !== 'string' || !p.location.trim() || p.location.length > 200 ||
            typeof p.category !== 'string' || p.category.length > 160 ||
            typeof p.description !== 'string' || p.description.length > 4000 ||
            typeof p.built_up_area !== 'string' || p.built_up_area.length > 200 ||
            typeof p.progress !== 'string' || p.progress.length > 200 ||
            typeof p.featured !== 'boolean' || !['planning','in_progress','completed','on_hold'].includes(p.lifecycle_status) ||
            !Number.isInteger(p.progress_percent) || p.progress_percent < 0 || p.progress_percent > 100 ||
            !Array.isArray(p.media) || p.media.length > 50) return false;
        let covers = 0;
        const mediaRows = new Set();
        return p.media.every(m => {
            if (!m || typeof m !== 'object' || Array.isArray(m) ||
                Object.keys(m).some(k => !['id','media_asset_id','role'].includes(k)) ||
                !['cover','gallery'].includes(m.role)) return false;
            if (m.role === 'cover') covers++;
            if (m.id !== null && (typeof m.id !== 'string' || !uuid.test(m.id) || mediaRows.has(m.id.toLowerCase()))) return false;
            if (m.id) mediaRows.add(m.id.toLowerCase());
            return covers <= 1 && (m.media_asset_id === null ? Boolean(m.id) : typeof m.media_asset_id === 'string' && uuid.test(m.media_asset_id));
        });
    });
}

function validPublication(value) {
    return value && typeof value === 'object' && !Array.isArray(value) &&
        Object.keys(value).every(key => ['project_id', 'slug', 'published', 'seo_title', 'seo_description'].includes(key)) &&
        typeof value.project_id === 'string' && uuid.test(value.project_id) &&
        typeof value.slug === 'string' && value.slug.length <= 200 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value.slug) &&
        typeof value.published === 'boolean' &&
        typeof value.seo_title === 'string' && value.seo_title.length <= 200 &&
        typeof value.seo_description === 'string' && value.seo_description.length <= 2000;
}

module.exports = async function projects(req, res) {
    const method = req.method === 'OPTIONS' ? req.headers['access-control-request-method'] : req.method;
    if (!['GET','PUT'].includes(method)) {
        res.setHeader('Allow', 'GET, PUT, OPTIONS');
        return respond(res, 405, { error: 'Method not allowed.' });
    }
    if (!prepare(req, res, method)) return;
    const reference = crypto.randomUUID();
    let stage = 'parse-request';
    try {
        const url = new URL(req.url, 'http://localhost');
        const publicationMode = url.searchParams.get('publication') === '1';
        const admin = method === 'PUT' || url.searchParams.get('admin') === '1';
        stage = 'authenticate';
        if (admin && !await authenticateAdmin(req)) return respond(res, 401, { error: 'Admin authentication required.' });
        stage = 'database-client';
        const db = createBackendClient();
        if (publicationMode) {
            if (method === 'GET') {
                stage = 'list-publications';
                let query = db.from('project_publications')
                    .select('project_id,slug,published,seo_title,seo_description,updated_at');
                if (!admin) query = query.eq('published', true);
                const { data, error } = await query;
                if (error) throw error;
                return admin ? respond(res, 200, data) : respondPublic(req, res, data);
            }
            let body;
            try { body = await readJson(req, 8192); }
            catch (error) { return respond(res, error.status || 400, { error: error.message }); }
            if (!validPublication(body)) return respond(res, 400, { error: 'Invalid project publication details.' });
            stage = 'save-publication';
            const { data, error } = await db.from('project_publications')
                .upsert({ ...body, updated_at: new Date().toISOString() }, { onConflict: 'project_id' })
                .select('project_id,slug,published,seo_title,seo_description,updated_at').single();
            if (error && error.code === '23505') return respond(res, 409, { error: 'This project URL is already in use.' });
            if (error && error.code === '23503') return respond(res, 400, { error: 'The project no longer exists.' });
            if (error) throw error;
            return respond(res, 200, data);
        }
        if (method === 'GET') {
            stage = 'project-snapshot';
            const { data, error } = await db.rpc('project_snapshot');
            if (error) throw error;
            return admin ? respond(res, 200, data) : respondPublic(req, res, data.projects.map(publicProject));
        }
        let body;
        try { body = await readJson(req, 1024 * 1024); }
        catch (error) { return respond(res, error.status || 400, { error: error.status ? error.message : 'Invalid request body.' }); }
        if (Object.keys(body).some(k => !['projects','version'].includes(k)) ||
            typeof body.version !== 'string' || !/^[a-f0-9]{32}$/.test(body.version) || !validProjects(body.projects))
            return respond(res, 400, { error: 'The project draft contains invalid or incomplete information.' });
        stage = 'project-save';
        const { data, error } = await db.rpc('project_save', { p_projects: body.projects, p_version: body.version });
        if (error && error.code === '40001') return respond(res, 409, { error: 'Projects changed elsewhere. Reload before saving.' });
        if (error && ['22023','22P02','23503'].includes(error.code)) return respond(res, 400, { error: 'The project draft contains invalid or unavailable information.' });
        if (error) throw error;
        return respond(res, 200, data);
    } catch (error) {
        const safeCode = value => typeof value === 'string' &&
            /^(?:[0-9A-Z]{5}|PGRST[0-9]{3}|E[A-Z]{2,30}|UND_ERR_[A-Z_]{1,40})$/.test(value) ? value : undefined;
        console.error('[projects] Request failed.', {
            reference, stage, method,
            code: safeCode(error && error.code),
            causeCode: safeCode(error && error.cause && error.cause.code),
            name: error && ['Error', 'TypeError', 'AbortError', 'TimeoutError'].includes(error.name) ? error.name : undefined,
            reason: error && error.message === 'Supabase configuration is incomplete.'
                ? 'Supabase configuration is incomplete.' : undefined
        });
        return respond(res, 503, { error: 'Project service is temporarily unavailable. Reference: ' + reference, reference });
    }
};
module.exports.validProjects = validProjects;
module.exports.validPublication = validPublication;
