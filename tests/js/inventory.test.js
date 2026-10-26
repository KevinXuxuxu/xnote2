'use strict';

/**
 * Meta-test that keeps the "pure logic module <-> unit test" mapping honest.
 *
 * Convention (see tests/js/README.md):
 *   - pure, DOM-free logic lives in  static/js/<name>-logic.js
 *   - its unit test lives in         tests/js/<name>.test.js
 *
 * If you add a `*-logic.js` module without a test (or rename/remove one and
 * leave an orphan test), `npm test` fails here. That is the tracking mechanism:
 * the test suite itself reports what is missing.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');
const LOGIC_DIR = path.join(ROOT, 'static/js');
const TEST_DIR = __dirname;

// Tests that are not tied to a single logic module.
const META_TESTS = new Set(['inventory.test.js', 'docs.test.js']);

function moduleBase(fileName) {
    return path.basename(fileName, '.js');
}

function testBase(fileName) {
    return fileName.replace(/\.test\.js$/, '');
}

function listLogicModules() {
    return fs.readdirSync(LOGIC_DIR).filter((f) => f.endsWith('-logic.js'));
}

function listLogicTests() {
    return fs.readdirSync(TEST_DIR)
        .filter((f) => f.endsWith('.test.js') && !META_TESTS.has(f));
}

test('every *-logic.js module has a mirrored test file', () => {
    const modules = listLogicModules();
    assert.ok(modules.length > 0, 'expected at least one static/js/*-logic.js module');

    const missing = modules
        .map((mod) => `${moduleBase(mod)}.test.js`)
        .filter((testFile) => !fs.existsSync(path.join(TEST_DIR, testFile)));

    assert.deepEqual(
        missing,
        [],
        `missing unit test(s) in tests/js/: ${missing.join(', ')}`
    );
});

test('every logic test file has a corresponding *-logic.js module', () => {
    const orphaned = listLogicTests()
        .map((testFile) => `${testBase(testFile)}.js`)
        .filter((moduleFile) => !fs.existsSync(path.join(LOGIC_DIR, moduleFile)));

    assert.deepEqual(
        orphaned,
        [],
        `orphan test(s) with no static/js/ source: ${orphaned.join(', ')}`
    );
});
