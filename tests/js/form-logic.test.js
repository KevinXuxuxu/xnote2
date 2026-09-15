'use strict';

/**
 * Unit tests for the pure detail-form logic.
 *
 * Run with:  npm test
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const logic = require('../../static/js/form-logic.js');

// ---------------------------------------------------------------------------
// isEditMode
// ---------------------------------------------------------------------------

test('isEditMode: single item is tracked by currentEventId', () => {
    assert.equal(logic.isEditMode(5, null), true);
    assert.equal(logic.isEditMode(5, undefined), true);
});

test('isEditMode: multi-item meal cell is tracked by currentEventIds', () => {
    assert.equal(logic.isEditMode(null, [1, 2]), true);
});

test('isEditMode: new item is not edit mode', () => {
    assert.equal(logic.isEditMode(null, null), false);
    assert.equal(logic.isEditMode(undefined, undefined), false);
    assert.equal(logic.isEditMode(null, []), false);
});

// ---------------------------------------------------------------------------
// shouldReopenAfterSave
// ---------------------------------------------------------------------------

test('shouldReopenAfterSave: only "Save and add another" on a new item reopens', () => {
    assert.equal(logic.shouldReopenAfterSave(false, true), true);
});

test('shouldReopenAfterSave: duplicating from an edit closes the modal', () => {
    // Regression: multi-item meal cells have currentEventId === null but are
    // still edit mode; duplicating must close rather than open a blank form.
    const editing = logic.isEditMode(null, [1, 2]);
    assert.equal(logic.shouldReopenAfterSave(editing, true), false);
});

test('shouldReopenAfterSave: plain save never reopens', () => {
    assert.equal(logic.shouldReopenAfterSave(false, false), false);
    assert.equal(logic.shouldReopenAfterSave(true, false), false);
});

// ---------------------------------------------------------------------------
// UMD wrapper
// ---------------------------------------------------------------------------

test('UMD wrapper attaches the API to a browser-like global', () => {
    const modulePath = path.join(__dirname, '../../static/js/form-logic.js');
    const source = fs.readFileSync(modulePath, 'utf8');
    const sandbox = { self: {} };
    vm.createContext(sandbox);
    vm.runInContext(source, sandbox, { filename: modulePath });

    assert.equal(typeof sandbox.self.formLogic, 'object');
    assert.equal(typeof sandbox.self.formLogic.isEditMode, 'function');
});
