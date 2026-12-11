'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { getR2Configuration, createR2Client } = require('../services/cloudflare/r2-client');

const account = '0123456789abcdef0123456789abcdef';
const valid = {
    CLOUDFLARE_ACCOUNT_ID: account,
    CLOUDFLARE_R2_ACCESS_KEY_ID: 'test-key',
    CLOUDFLARE_R2_SECRET_ACCESS_KEY: 'test-secret',
    CLOUDFLARE_R2_BUCKET_NAME: 'test-bucket',
    CLOUDFLARE_R2_ENDPOINT: 'https://' + account + '.r2.cloudflarestorage.com',
    CLOUDFLARE_R2_PUBLIC_URL: 'https://media.example.test/assets/'
};

test('uses configured R2 credentials and canonicalizes public URL', () => {
    const config = getR2Configuration(valid);
    assert.equal(config.publicBaseUrl, 'https://media.example.test/assets');
    assert.equal(config.bucket, 'test-bucket');
    const connection = createR2Client(valid);
    assert.equal(connection.bucket, config.bucket);
    connection.client.destroy();
});

test('rejects missing configuration and unsafe endpoints', () => {
    for (const changes of [
        { CLOUDFLARE_R2_ACCESS_KEY_ID: '' },
        { CLOUDFLARE_R2_ENDPOINT: 'http://' + account + '.r2.cloudflarestorage.com' },
        { CLOUDFLARE_R2_ENDPOINT: 'https://example.test' },
        { CLOUDFLARE_R2_ENDPOINT: 'https://' + account + '.r2.cloudflarestorage.com/other' },
        { CLOUDFLARE_R2_PUBLIC_URL: 'http://example.test' },
        { CLOUDFLARE_R2_PUBLIC_URL: 'https://user:password@example.test' }
    ]) {
        assert.throws(() => getR2Configuration({ ...valid, ...changes }), /Cloudflare R2/);
    }
});
