'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const logic = require('../../static/js/day-note-logic.js');

test('normalizeNote: strings are trimmed', () => {
    assert.equal(logic.normalizeNote('  hello  '), 'hello');
    assert.equal(logic.normalizeNote('hello'), 'hello');
});

test('normalizeNote: empty and missing values become empty string', () => {
    assert.equal(logic.normalizeNote(''), '');
    assert.equal(logic.normalizeNote('   '), '');
    assert.equal(logic.normalizeNote(null), '');
    assert.equal(logic.normalizeNote(undefined), '');
});

test('normalizeNote: non-strings are treated as empty', () => {
    assert.equal(logic.normalizeNote(42), '');
    assert.equal(logic.normalizeNote({}), '');
    assert.equal(logic.normalizeNote(['a']), '');
});

test('planNoteChange: identical values are a no-op', () => {
    assert.deepEqual(logic.planNoteChange('same', 'same'), { action: 'noop' });
    // Surrounding whitespace on either side does not count as a change.
    assert.deepEqual(logic.planNoteChange('same', '  same  '), { action: 'noop' });
    assert.deepEqual(logic.planNoteChange('  same', 'same'), { action: 'noop' });
});

test('planNoteChange: creating a note saves it (trimmed)', () => {
    const plan = logic.planNoteChange('', ' new note  ');
    assert.deepEqual(plan, { action: 'save', note: 'new note' });
    // A missing current note behaves like an empty one.
    assert.deepEqual(logic.planNoteChange(null, 'x'), { action: 'save', note: 'x' });
    assert.deepEqual(logic.planNoteChange(undefined, 'x'), { action: 'save', note: 'x' });
});

test('planNoteChange: changing a note saves the new value', () => {
    assert.deepEqual(
        logic.planNoteChange('old note', 'new note'),
        { action: 'save', note: 'new note' }
    );
});

test('planNoteChange: clearing a note deletes it', () => {
    assert.deepEqual(logic.planNoteChange('old note', ''), { action: 'delete' });
    assert.deepEqual(logic.planNoteChange('old note', '    '), { action: 'delete' });
});

test('planNoteChange: clearing an already-empty note is a no-op', () => {
    assert.deepEqual(logic.planNoteChange('', ''), { action: 'noop' });
    assert.deepEqual(logic.planNoteChange(null, '   '), { action: 'noop' });
});

test('notePreview: short notes pass through unchanged', () => {
    assert.equal(logic.notePreview('short', 60), 'short');
    assert.equal(logic.notePreview('', 60), '');
    assert.equal(logic.notePreview(null), '');
});

test('notePreview: trims before previewing', () => {
    assert.equal(logic.notePreview('  padded  ', 60), 'padded');
});

test('notePreview: long notes are truncated with an ellipsis', () => {
    const long = 'a'.repeat(100);
    const preview = logic.notePreview(long, 60);
    assert.equal(preview.length, 60);
    assert.equal(preview.endsWith('…'), true);
    assert.equal(preview.slice(0, 59), 'a'.repeat(59));
});

test('notePreview: respects the default length when none given', () => {
    const long = 'b'.repeat(100);
    const preview = logic.notePreview(long);
    assert.equal(preview.length, 60);
    assert.ok(preview.endsWith('…'));
});

test('notePreview: non-positive or non-finite lengths fall back to the default', () => {
    const long = 'c'.repeat(100);
    assert.equal(logic.notePreview(long, 0).length, 60);
    assert.equal(logic.notePreview(long, -5).length, 60);
    assert.equal(logic.notePreview(long, NaN).length, 60);
});

test('notePreview: text of exactly the limit length is not truncated', () => {
    const exact = 'd'.repeat(60);
    assert.equal(logic.notePreview(exact, 60), exact);
});

// ---------------------------------------------------------------------------
// UMD wrapper
// ---------------------------------------------------------------------------

test('UMD wrapper attaches the API to a browser-like global', () => {
    const modulePath = path.join(__dirname, '../../static/js/day-note-logic.js');
    const source = fs.readFileSync(modulePath, 'utf8');
    const sandbox = { self: {} };
    vm.createContext(sandbox);
    vm.runInContext(source, sandbox, { filename: modulePath });

    assert.equal(typeof sandbox.self.dayNoteLogic, 'object');
    assert.equal(typeof sandbox.self.dayNoteLogic.planNoteChange, 'function');
});