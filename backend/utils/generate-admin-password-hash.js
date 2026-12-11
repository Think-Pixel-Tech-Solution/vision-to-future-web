'use strict';

const readline = require('node:readline');
const { hashPassword } = require('../services/authentication/password-service');

if (!process.stdin.isTTY) {
    console.error('Run this utility in an interactive terminal.');
    process.exitCode = 1;
} else {
    const input = readline.createInterface({ input: process.stdin, output: process.stdout });
    input.stdoutMuted = true;
    input._writeToOutput = function (text) {
        if (!input.stdoutMuted) input.output.write(text);
    };
    process.stdout.write('Enter a new admin password (minimum 12 UTF-8 bytes): ');
    input.question('', function (password) {
        process.stdout.write('\nConfirm password: ');
        input.question('', async function (confirmation) {
            input.close();
            process.stdout.write('\n');
            if (password !== confirmation) {
                console.error('Passwords do not match.');
                process.exitCode = 1;
                return;
            }
            try {
                console.log('ADMIN_PASSWORD_HASH=' + await hashPassword(password));
            } catch (error) {
                console.error(error.message);
                process.exitCode = 1;
            }
        });
    });
}
