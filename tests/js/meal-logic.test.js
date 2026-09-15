'use strict';

/**
 * Unit tests for the pure daily-view meal logic.
 *
 * Run with:  node --test tests/js/
 * (or `npm test`, see package.json)
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const logic = require('../../static/js/meal-logic.js');

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

/** An existing MealDetail as returned by GET /meals/{id}/details. */
function detail(id, opts = {}) {
    const type = opts.type || 'recipe';
    const foodId = opts.foodId || id;
    const details = { meal_type: opts.mealType || 'cooked' };
    if (type === 'recipe') details.recipe = { id: foodId, name: `recipe ${foodId}` };
    if (type === 'product') details.product = { id: foodId, name: `product ${foodId}` };
    if (type === 'restaurant') details.restaurant = { id: foodId, name: `restaurant ${foodId}` };
    return { id, date: '2025-01-01', time: 'lunch', notes: null, food_source: { type, details }, people: [] };
}

/** A payload produced by buildMealPayloads (edit form -> API). */
function desired(type, foodId) {
    if (type === 'recipe') return { food_source: { type, recipe_id: foodId, meal_type: 'cooked' } };
    if (type === 'product') return { food_source: { type, product_id: foodId, meal_type: 'manufactured' } };
    return { food_source: { type, restaurant_id: foodId, meal_type: 'dine-in' } };
}

function summarize(plan) {
    return {
        update: plan.updates.map((u) => u.id),
        create: plan.creates.map(logic.desiredMealFoodKey),
        delete: plan.deletes,
    };
}

// ---------------------------------------------------------------------------
// formatPeople
// ---------------------------------------------------------------------------

test('formatPeople: empty / falsy inputs', () => {
    assert.equal(logic.formatPeople(null), '');
    assert.equal(logic.formatPeople(undefined), '');
    assert.equal(logic.formatPeople(''), '');
    assert.equal(logic.formatPeople([]), '');
});

test('formatPeople: comma-separated string is sorted', () => {
    assert.equal(logic.formatPeople('Bob, Alice'), 'Alice, Bob');
    assert.equal(logic.formatPeople(' Bob ,  Alice ,Carol '), 'Alice, Bob, Carol');
});

test('formatPeople: unknown input types return empty string', () => {
    assert.equal(logic.formatPeople({}), '');
    assert.equal(logic.formatPeople(42), '');
});

test('formatPeople: array of {name} is sorted', () => {
    assert.equal(logic.formatPeople([{ name: 'bob' }, { name: 'Alice' }]), 'Alice, bob');
});

test('formatPeople: xx/ww defaults are omitted but ordered first when mixed', () => {
    assert.equal(logic.formatPeople('xx, ww'), '');
    assert.equal(logic.formatPeople([{ name: 'ww' }, { name: 'xx' }]), '');
    assert.equal(logic.formatPeople([{ name: 'Zoe' }, { name: 'ww' }, { name: 'xx' }]), 'xx, ww, Zoe');
});

// ---------------------------------------------------------------------------
// getMealDisplayText / getMealDisplayLength
// ---------------------------------------------------------------------------

test('getMealDisplayText: people + name + notes', () => {
    const meal = { people: 'Alice', name: 'rice', notes: 'spicy' };
    assert.equal(logic.getMealDisplayText(meal), 'Alice rice (spicy)');
});

test('getMealDisplayText: name only when no people/notes', () => {
    assert.equal(logic.getMealDisplayText({ name: 'rice' }), 'rice');
    assert.equal(logic.getMealDisplayText({ name: 'rice', notes: '   ' }), 'rice');
    assert.equal(logic.getMealDisplayText(null), '');
});

test('getMealDisplayLength matches display text length', () => {
    const meal = { people: 'Alice', name: 'rice', notes: 'spicy' };
    assert.equal(logic.getMealDisplayLength(meal), 'Alice rice (spicy)'.length);
});

// ---------------------------------------------------------------------------
// mergeMealGroup / mergeMealsByType / postProcessMealMerging
// ---------------------------------------------------------------------------

test('mergeMealGroup combines names and ids, keeping shared attributes', () => {
    const merged = logic.mergeMealGroup([
        { ids: [1], name: 'rice', people: 'Alice', notes: null, type: 'cooked' },
        { ids: [2], name: 'chicken', people: 'Alice', notes: null, type: 'cooked' },
    ]);
    assert.deepEqual(merged, {
        ids: [1, 2],
        name: 'rice, chicken',
        people: 'Alice',
        notes: null,
        type: 'cooked',
    });
});

test('mergeMealsByType does not merge different meal types', () => {
    const meals = [
        { ids: [1], name: 'rice', people: '', notes: null, type: 'cooked' },
        { ids: [2], name: 'soup', people: '', notes: null, type: 'dine-in' },
    ];
    const merged = logic.mergeMealsByType(meals);
    assert.equal(merged.length, 2);
    assert.deepEqual(merged.map((m) => m.name).sort(), ['rice', 'soup']);
});

test('mergeMealsByType does not merge different people', () => {
    const meals = [
        { ids: [1], name: 'rice', people: 'Alice', notes: null, type: 'cooked' },
        { ids: [2], name: 'chicken', people: 'Bob', notes: null, type: 'cooked' },
    ];
    const merged = logic.mergeMealsByType(meals);
    assert.equal(merged.length, 2);
});

test('mergeMealsByType merges same cell and sorts longest display first', () => {
    const meals = [
        { ids: [1], name: 'rice', people: '', notes: null, type: 'cooked' },
        { ids: [2], name: 'chicken', people: '', notes: null, type: 'cooked' },
        { ids: [3], name: 'soup', people: '', notes: null, type: 'dine-in' },
    ];
    const merged = logic.mergeMealsByType(meals);
    assert.deepEqual(merged, [
        { ids: [1, 2], name: 'rice, chicken', people: '', notes: null, type: 'cooked' },
        { ids: [3], name: 'soup', people: '', notes: null, type: 'dine-in' },
    ]);
});

test('postProcessMealMerging merges meal times and preserves other fields', () => {
    const breakfast = [
        { ids: [1], name: 'rice', people: '', notes: null, type: 'cooked' },
        { ids: [2], name: 'egg', people: '', notes: null, type: 'cooked' },
    ];
    const day = {
        date: '2025-01-01',
        day_of_week: 'Wed',
        breakfast,
        lunch: [],
        dinner: [
            { ids: [3], name: 'soup', people: '', notes: null, type: 'dine-in' },
        ],
        drinks: ['water'],
        events: [{ id: 9, text: 'run', type: 'sport' }],
    };

    const [processed] = logic.postProcessMealMerging([day]);

    assert.deepEqual(processed.breakfast, [
        { ids: [1, 2], name: 'rice, egg', people: '', notes: null, type: 'cooked' },
    ]);
    assert.deepEqual(processed.lunch, []);
    assert.deepEqual(processed.dinner, day.dinner);
    assert.deepEqual(processed.drinks, ['water']);
    assert.deepEqual(processed.events, day.events);

    // Input must not be mutated, and arrays must be new references.
    assert.equal(day.breakfast.length, 2);
    assert.notEqual(processed.breakfast, day.breakfast);
});

// ---------------------------------------------------------------------------
// Food-source keys
// ---------------------------------------------------------------------------

test('desiredMealFoodKey: form payloads', () => {
    assert.equal(logic.desiredMealFoodKey(desired('recipe', 10)), 'recipe:10');
    assert.equal(logic.desiredMealFoodKey(desired('product', 20)), 'product:20');
    assert.equal(logic.desiredMealFoodKey(desired('restaurant', 30)), 'restaurant:30');
    assert.equal(logic.desiredMealFoodKey(null), null);
});

test('desiredMealFoodKey: unknown source type is null', () => {
    assert.equal(logic.desiredMealFoodKey({ food_source: { type: 'other' } }), null);
});

test('existingMealFoodKey: mismatched details are null', () => {
    assert.equal(logic.existingMealFoodKey({ food_source: { type: 'recipe', details: {} } }), null);
});

test('existingMealFoodKey: API details', () => {
    assert.equal(logic.existingMealFoodKey(detail(1, { type: 'recipe', foodId: 10 })), 'recipe:10');
    assert.equal(logic.existingMealFoodKey(detail(2, { type: 'product', foodId: 20 })), 'product:20');
    assert.equal(logic.existingMealFoodKey(detail(3, { type: 'restaurant', foodId: 30 })), 'restaurant:30');
    assert.equal(logic.existingMealFoodKey({ id: 4, food_source: null }), null);
});

// ---------------------------------------------------------------------------
// planMealReconcile
// ---------------------------------------------------------------------------

test('planMealReconcile: unchanged cell updates both meals in place', () => {
    const existing = [detail(1, { foodId: 10 }), detail(2, { foodId: 20 })];
    const plan = logic.planMealReconcile(existing, [desired('recipe', 10), desired('recipe', 20)]);
    assert.deepEqual(summarize(plan), { update: [1, 2], create: [], delete: [] });
});

test('planMealReconcile: removing an item deletes only that row', () => {
    const existing = [detail(1, { foodId: 10 }), detail(2, { foodId: 20 })];
    const plan = logic.planMealReconcile(existing, [desired('recipe', 10)]);
    assert.deepEqual(summarize(plan), { update: [1], create: [], delete: [2] });
});

test('planMealReconcile: adding an item creates only the new row', () => {
    const existing = [detail(1, { foodId: 10 })];
    const plan = logic.planMealReconcile(existing, [desired('recipe', 10), desired('recipe', 30)]);
    assert.deepEqual(summarize(plan), { update: [1], create: ['recipe:30'], delete: [] });
});

test('planMealReconcile: replacing an item updates one and deletes the other', () => {
    const existing = [detail(1, { foodId: 10 }), detail(2, { foodId: 20 })];
    const plan = logic.planMealReconcile(existing, [desired('recipe', 10), desired('recipe', 30)]);
    assert.deepEqual(summarize(plan), { update: [1], create: ['recipe:30'], delete: [2] });
});

test('planMealReconcile: reordering keeps every id stable', () => {
    const existing = [detail(1, { foodId: 10 }), detail(2, { foodId: 20 })];
    const plan = logic.planMealReconcile(existing, [desired('recipe', 20), desired('recipe', 10)]);
    assert.deepEqual(summarize(plan), { update: [2, 1], create: [], delete: [] });
});

test('planMealReconcile: duplicate food items collapse to one row', () => {
    const existing = [detail(1, { foodId: 10 }), detail(2, { foodId: 10 })];
    const plan = logic.planMealReconcile(existing, [desired('recipe', 10)]);
    assert.deepEqual(summarize(plan), { update: [1], create: [], delete: [2] });
});

test('planMealReconcile: changing source type recreates the meals', () => {
    const existing = [detail(1, { type: 'recipe', foodId: 10 })];
    const plan = logic.planMealReconcile(existing, [desired('product', 10)]);
    assert.deepEqual(summarize(plan), { update: [], create: ['product:10'], delete: [1] });
});

test('planMealReconcile: carries the desired payload for updates', () => {
    const existing = [detail(1, { foodId: 10 })];
    const payload = desired('recipe', 10);
    payload.notes = 'new notes';
    const plan = logic.planMealReconcile(existing, [payload]);
    assert.deepEqual(plan.updates, [{ id: 1, meal: payload }]);
});

// ---------------------------------------------------------------------------
// selectedFoodIdsForType
// ---------------------------------------------------------------------------

test('selectedFoodIdsForType: collects and dedupes ids across grouped meals', () => {
    const data = {
        meals: [
            detail(1, { foodId: 10 }),
            detail(2, { foodId: 20 }),
            detail(3, { foodId: 10 }),
            detail(4, { type: 'product', foodId: 99 }),
        ],
    };
    assert.deepEqual(logic.selectedFoodIdsForType(data, 'recipe'), [10, 20]);
    assert.deepEqual(logic.selectedFoodIdsForType(data, 'product'), [99]);
    assert.deepEqual(logic.selectedFoodIdsForType(data, 'restaurant'), []);
});

test('selectedFoodIdsForType: restaurant branch', () => {
    const data = { meals: [detail(1, { type: 'restaurant', foodId: 42 })] };
    assert.deepEqual(logic.selectedFoodIdsForType(data, 'restaurant'), [42]);
});

test('selectedFoodIdsForType: handles the flat default-data shape', () => {
    const data = { food_source: { type: 'recipe', details: { recipe: { id: 7 } } } };
    assert.deepEqual(logic.selectedFoodIdsForType(data, 'recipe'), [7]);
    assert.deepEqual(logic.selectedFoodIdsForType(null, 'recipe'), []);
});

// ---------------------------------------------------------------------------
// buildMealPayloads
// ---------------------------------------------------------------------------

test('buildMealPayloads: one payload per selected recipe', () => {
    const payloads = logic.buildMealPayloads(
        { date: '2025-01-02', time: 'dinner', notes: 'x', foodSourceType: 'recipe', recipes: ['10', '20'], mealType: 'cooked' },
        [1, 2]
    );
    assert.deepEqual(payloads, [
        { date: '2025-01-02', time: 'dinner', notes: 'x', people_ids: [1, 2], food_source: { type: 'recipe', recipe_id: 10, meal_type: 'cooked' } },
        { date: '2025-01-02', time: 'dinner', notes: 'x', people_ids: [1, 2], food_source: { type: 'recipe', recipe_id: 20, meal_type: 'cooked' } },
    ]);
});

test('buildMealPayloads: product and restaurant shapes, default meal type', () => {
    const product = logic.buildMealPayloads(
        { date: '2025-01-02', time: 'lunch', foodSourceType: 'product', products: ['5'] },
        []
    );
    assert.deepEqual(product[0].food_source, { type: 'product', product_id: 5, meal_type: 'cooked' });

    const restaurant = logic.buildMealPayloads(
        { date: '2025-01-02', time: 'lunch', foodSourceType: 'restaurant', restaurants: ['6'], mealType: 'dine-in' },
        []
    );
    assert.deepEqual(restaurant[0].food_source, { type: 'restaurant', restaurant_id: 6, meal_type: 'dine-in' });
});

test('buildMealPayloads: throws when no food item is selected', () => {
    assert.throws(
        () => logic.buildMealPayloads({ foodSourceType: 'recipe', recipes: [] }, []),
        /Please select at least one recipe/
    );
});

// ---------------------------------------------------------------------------
// End-to-end: form payloads -> reconcile plan
// ---------------------------------------------------------------------------

test('buildMealPayloads + planMealReconcile: editing a two-recipe cell', () => {
    const existing = [detail(1, { foodId: 10 }), detail(2, { foodId: 20 })];

    // User keeps recipe 10 and swaps recipe 20 for 30.
    const payloads = logic.buildMealPayloads(
        { date: '2025-01-01', time: 'lunch', foodSourceType: 'recipe', recipes: ['10', '30'], mealType: 'cooked' },
        []
    );
    const plan = logic.planMealReconcile(existing, payloads);

    assert.deepEqual(summarize(plan), { update: [1], create: ['recipe:30'], delete: [2] });
});

// ---------------------------------------------------------------------------
// UMD wrapper
// ---------------------------------------------------------------------------

test('UMD wrapper attaches the API to a browser-like global', () => {
    const modulePath = path.join(__dirname, '../../static/js/meal-logic.js');
    const source = fs.readFileSync(modulePath, 'utf8');
    const sandbox = { self: {} };
    vm.createContext(sandbox);
    vm.runInContext(source, sandbox, { filename: modulePath });

    assert.equal(typeof sandbox.self.mealLogic, 'object');
    assert.equal(typeof sandbox.self.mealLogic.planMealReconcile, 'function');
});
