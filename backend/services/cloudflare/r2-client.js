'use strict';

const { S3Client, HeadBucketCommand } = require('@aws-sdk/client-s3');

function getR2Configuration(env = process.env) {
    const accountId = env.CLOUDFLARE_ACCOUNT_ID;
    const accessKeyId = env.CLOUDFLARE_R2_ACCESS_KEY_ID;
    const secretAccessKey = env.CLOUDFLARE_R2_SECRET_ACCESS_KEY;
    const bucket = env.CLOUDFLARE_R2_BUCKET_NAME;
    const endpoint = env.CLOUDFLARE_R2_ENDPOINT;
    const publicUrl = env.CLOUDFLARE_R2_PUBLIC_URL;
    if (!accountId || !accessKeyId || !secretAccessKey || !bucket || !endpoint || !publicUrl) {
        throw new Error('Cloudflare R2 configuration is incomplete.');
    }

    let endpointUrl;
    let publicBase;
    try {
        endpointUrl = new URL(endpoint);
        publicBase = new URL(publicUrl);
    } catch (error) {
        throw new Error('Cloudflare R2 endpoint or public URL is invalid.');
    }
    if (!/^[a-f0-9]{32}$/i.test(accountId) ||
        endpointUrl.protocol !== 'https:' ||
        endpointUrl.hostname.toLowerCase() !== accountId.toLowerCase() + '.r2.cloudflarestorage.com' ||
        endpointUrl.port || endpointUrl.username || endpointUrl.password ||
        endpointUrl.pathname !== '/' || endpointUrl.search || endpointUrl.hash ||
        publicBase.protocol !== 'https:' || publicBase.username || publicBase.password ||
        publicBase.search || publicBase.hash) {
        throw new Error('Cloudflare R2 endpoint or public URL is invalid.');
    }
    return {
        bucket,
        endpoint: endpointUrl.origin,
        publicBaseUrl: publicBase.href.replace(/\/+$/, ''),
        credentials: { accessKeyId, secretAccessKey }
    };
}

function createR2Client(env) {
    const config = getR2Configuration(env);
    return {
        bucket: config.bucket,
        publicBaseUrl: config.publicBaseUrl,
        client: new S3Client({
            region: 'auto',
            endpoint: config.endpoint,
            credentials: config.credentials,
            requestChecksumCalculation: 'WHEN_REQUIRED'
        })
    };
}

async function checkR2Bucket(env) {
    const { bucket, client } = createR2Client(env);
    try {
        await client.send(new HeadBucketCommand({ Bucket: bucket }));
    } finally {
        client.destroy();
    }
}

module.exports = { getR2Configuration, createR2Client, checkR2Bucket };
