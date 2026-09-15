'use strict';

/**
 * Unit tests for the pure daily-view drink logic.
 *
 * Run with:  npm test
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const logic = require('../../static/js/drink-logic.js');

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

/** An existing DrinkDetail as returned by GET /drinks/{id}/details. */
function detail(id, name) {
    return { id, name, date: '2025-01-01', people: [] };
}

/** A payload produced by buildDrinkPayloads. */
function desired(name) {
    return { date: '2025-01-01', name, people_ids: [] };
}

function summarize(plan) {
    return {
        update: plan.updates.map((u) => u.id),
        create: plan.creates.map((d) => d.name),
        delete: plan.deletes,
    };
}

// ---------------------------------------------------------------------------
// Keys
// ---------------------------------------------------------------------------

test('drink keys use the name', () => {
    assert.equal(logic.existingDrinkKey(detail(1, 'water')), 'water');
    assert.equal(logic.desiredDrinkKey(desired('water')), 'water');
    assert.equal(logic.existingDrinkKey(null), null);
    assert.equal(logic.existingDrinkKey({ id: 1 }), null);
    assert.equal(logic.desiredDrinkKey({ date: '2025-01-01' }), null);
});

// ---------------------------------------------------------------------------
// planDrinkReconcile
// ---------------------------------------------------------------------------

test('planDrinkReconcile: unchanged set updates every drink in place', () => {
    const existing = [detail(1, 'water'), detail(2, 'coffee')];
    const plan = logic.planDrinkReconcile(existing, [desired('water'), desired('coffee')]);
    assert.deepEqual(summarize(plan), { update: [1, 2], create: [], delete: [] });
});

test('planDrinkReconcile: removing a drink deletes only that row', () => {
    const existing = [detail(1, 'water'), detail(2, 'coffee')];
    const plan = logic.planDrinkReconcile(existing, [desired('water')]);
    assert.deepEqual(summarize(plan), { update: [1], create: [], delete: [2] });
});

test('planDrinkReconcile: adding a drink creates only the new row', () => {
    const existing = [detail(1, 'water')];
    const plan = logic.planDrinkReconcile(existing, [desired('water'), desired('tea')]);
    assert.deepEqual(summarize(plan), { update: [1], create: ['tea'], delete: [] });
});

test('planDrinkReconcile: replacing a drink updates one and deletes the other', () => {
    const existing = [detail(1, 'water'), detail(2, 'coffee')];
    const plan = logic.planDrinkReconcile(existing, [desired('water'), desired('tea')]);
    assert.deepEqual(summarize(plan), { update: [1], create: ['tea'], delete: [2] });
});

test('planDrinkReconcile: reordering keeps every id stable', () => {
    const existing = [detail(1, 'water'), detail(2, 'coffee')];
    const plan = logic.planDrinkReconcile(existing, [desired('coffee'), desired('water')]);
    assert.deepEqual(summarize(plan), { update: [2, 1], create: [], delete: [] });
});

test('planDrinkReconcile: duplicate names collapse to one row', () => {
    const existing = [detail(1, 'water'), detail(2, 'water')];
    const plan = logic.planDrinkReconcile(existing, [desired('water')]);
    assert.deepEqual(summarize(plan), { update: [1], create: [], delete: [2] });
});

test('planDrinkReconcile: carries the desired payload for updates', () => {
    const existing = [detail(1, 'water')];
    const payload = desired('water');
    payload.people_ids = [7];
    const plan = logic.planDrinkReconcile(existing, [payload]);
    assert.deepEqual(plan.updates, [{ id: 1, drink: payload }]);
});

// ---------------------------------------------------------------------------
// selectedDrinkNames
// ---------------------------------------------------------------------------

test('selectedDrinkNames: collects and dedupes names from edit details', () => {
    const data = { drinks: [detail(1, 'water'), detail(2, 'coffee'), detail(3, 'water')] };
    assert.deepEqual(logic.selectedDrinkNames(data), ['water', 'coffee']);
});

test('selectedDrinkNames: empty for new / missing data', () => {
    assert.deepEqual(logic.selectedDrinkNames({ name: 'water' }), []);
    assert.deepEqual(logic.selectedDrinkNames(null), []);
    assert.deepEqual(logic.selectedDrinkNames({ drinks: [{ id: 1 }] }), []);
    assert.deepEqual(logic.selectedDrinkNames({ drinks: [] }), []);
});

// ---------------------------------------------------------------------------
// buildDrinkPayloads
// ---------------------------------------------------------------------------

test('buildDrinkPayloads: one payload per selected name', () => {
    const payloads = logic.buildDrinkPayloads(
        { date: '2025-01-02', drinks: ['water', 'coffee'] },
        [1, 2]
    );
    assert.deepEqual(payloads, [
        { date: '2025-01-02', name: 'water', people_ids: [1, 2] },
        { date: '2025-01-02', name: 'coffee', people_ids: [1, 2] },
    ]);
});

test('buildDrinkPayloads: defaults people to empty', () => {
    const payloads = logic.buildDrinkPayloads({ date: '2025-01-02', drinks: ['water'] });
    assert.deepEqual(payloads, [{ date: '2025-01-02', name: 'water', people_ids: [] }]);
});

test('buildDrinkPayloads: throws when no drink is selected', () => {
    assert.throws(
        () => logic.buildDrinkPayloads({ date: '2025-01-02', drinks: [] }, []),
        /Please select at least one drink/
    );
});

// ---------------------------------------------------------------------------
// End-to-end: form payloads -> reconcile plan
// ---------------------------------------------------------------------------

test('buildDrinkPayloads + planDrinkReconcile: editing a two-drink cell', () => {
    const existing = [detail(1, 'water'), detail(2, 'coffee')];

    // User keeps water and swaps coffee for tea.
    const payloads = logic.buildDrinkPayloads(
        { date: '2025-01-01', drinks: ['water', 'tea'] },
        []
    );
    const plan = logic.planDrinkReconcile(existing, payloads);

    assert.deepEqual(summarize(plan), { update: [1], create: ['tea'], delete: [2] });
});

// ---------------------------------------------------------------------------
// UMD wrapper
// ---------------------------------------------------------------------------

test('UMD wrapper attaches the API to a browser-like global', () => {
    const modulePath = path.join(__dirname, '../../static/js/drink-logic.js');
    const source = fs.readFileSync(modulePath, 'utf8');
    const sandbox = { self: {} };
    vm.createContext(sandbox);
    vm.runInContext(source, sandbox, { filename: modulePath });

    assert.equal(typeof sandbox.self.drinkLogic, 'object');
    assert.equal(typeof sandbox.self.drinkLogic.planDrinkReconcile, 'function');
});
