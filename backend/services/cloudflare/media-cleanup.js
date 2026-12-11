'use strict';

const { DeleteObjectCommand } = require('@aws-sdk/client-s3');
const { createBackendClient } = require('../supabase/client');
const { createR2Client } = require('./r2-client');

async function runCleanup() {
    const db = createBackendClient();
    const result = { processed: 0, failed: 0, legacyBlocked: false, schemaBlocked: false, legacyUrls: [] };
    let connection;
    try {
        for (let i = 0; i < 3; i++) {
            const claim = await db.rpc('media_cleanup_claim');
            if (claim.error) throw claim.error;
            if (claim.data.state === 'legacy_blocked') {
                result.legacyBlocked = true;
                const legacy = await db.rpc('media_cleanup_legacy_urls').limit(50);
                if (legacy.error) throw legacy.error;
                result.legacyUrls = legacy.data;
                break;
            }
            if (claim.data.state === 'schema_blocked') {
                result.schemaBlocked = true;
                break;
            }
            if (claim.data.state === 'empty') break;
            if (claim.data.state !== 'claimed') throw new Error('Invalid cleanup claim response.');
            const job = claim.data;
            let failure = null;
            try {
                if (!connection) connection = createR2Client();
                await connection.client.send(
                    new DeleteObjectCommand({ Bucket: connection.bucket, Key: job.object_key }),
                    { abortSignal: AbortSignal.timeout(15000) }
                );
            } catch (error) {
                failure = 'R2 deletion failed: ' + String(error.name || 'Error').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 100);
            }
            const finished = await db.rpc('media_cleanup_finish', {
                p_id: job.id, p_token: job.lease_token, p_error: failure
            });
            if (finished.error || finished.data !== true) throw new Error('Cleanup outcome could not be recorded.');
            if (failure) result.failed++;
            else result.processed++;
        }
        const status = await db.rpc('media_cleanup_status');
        if (status.error) throw status.error;
        result.waiting = status.data.waiting;
        result.manualReview = status.data.manual_review;
        return result;
    } finally {
        if (connection) connection.client.destroy();
    }
}

module.exports = { runCleanup };
