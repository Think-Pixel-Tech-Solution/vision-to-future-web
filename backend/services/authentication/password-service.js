'use strict';

const crypto = require('node:crypto');
const { promisify } = require('node:util');
const scrypt = promisify(crypto.scrypt);
const PARAMETERS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

async function hashPassword(password) {
    if (typeof password !== 'string' || Buffer.byteLength(password, 'utf8') < 12 || Buffer.byteLength(password, 'utf8') > 1024) {
        throw new Error('Password must be between 12 and 1024 UTF-8 bytes.');
    }
    const salt = crypto.randomBytes(16);
    const key = await scrypt(password, salt, 64, PARAMETERS);
    return 'scrypt$' + salt.toString('hex') + '$' + key.toString('hex');
}

async function verifyPassword(password, encoded) {
    const parts = String(encoded || '').split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt' || !/^[a-f0-9]{32}$/.test(parts[1]) || !/^[a-f0-9]{128}$/.test(parts[2])) {
        throw new Error('Invalid admin password hash configuration.');
    }
    const expected = Buffer.from(parts[2], 'hex');
    const actual = await scrypt(password, Buffer.from(parts[1], 'hex'), expected.length, PARAMETERS);
    return crypto.timingSafeEqual(actual, expected);
}

function equalUsername(left, right) {
    const digest = value => crypto.createHash('sha256').update(value, 'utf8').digest();
    return crypto.timingSafeEqual(digest(left), digest(right));
}

module.exports = { hashPassword, verifyPassword, equalUsername };
