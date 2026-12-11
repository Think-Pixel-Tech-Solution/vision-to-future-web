'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '../../frontend/assets/js/common/pricing-api.js'), 'utf8');
const window = { location: { hostname: 'localhost', protocol: 'http:' } };
vm.runInNewContext(source, { window });

test('pricing specifications preserve individual and legacy multiline entries', () => {
    const split = window.VTFPricingAPI.specificationLines;
    assert.deepEqual(Array.from(split(['One', ' Two\r\nThree\n\nFour\rFive ', 'Six'])),
        ['One', 'Two', 'Three', 'Four', 'Five', 'Six']);
    assert.deepEqual(Array.from(split([])), []);
    assert.deepEqual(Array.from(split(null)), []);
});
