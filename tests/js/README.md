# Frontend unit tests

Pure, DOM-free browser logic lives in `static/js/*-logic.js` modules and is tested
with **Node's built-in test runner** (`node:test`). There are **no npm
dependencies** and no `node_modules`.

The point of this setup is that coverage is *derived*, not hand-maintained: the
test suite itself tells you what exists and what is missing.

## Convention

| Thing | Location |
| --- | --- |
| Pure logic module | `static/js/<name>-logic.js` |
| Its unit test | `tests/js/<name>.test.js` |

The basename must match. `tests/js/inventory.test.js` enforces this: adding a
`*-logic.js` module without a test — or removing a module but leaving its test —
makes `npm test` fail.

Code that touches `document`, `window`, Handsontable, Choices.js or FullCalendar
stays in the page classes and is **not** unit tested (see "Not unit tested" below).

## Commands

```bash
npm test                 # run all tests
npm run test:coverage    # run tests + line/branch/function coverage
```

`npm run test:coverage` is the ground truth for "what is covered". It prints the
uncovered line numbers per file, e.g.:

```
file            | line % | branch % | funcs % | uncovered lines
meal-logic.js   | 100.00 |    91.54 |  100.00 |
```

## Inventory

### Pure logic modules (unit tested)

| Module | Holds | Test |
| --- | --- | --- |
| `static/js/meal-logic.js` | Meal display formatting, daily-summary cell merging, edit reconcile (`planMealReconcile`), food-source keys, form payloads | `tests/js/meal-logic.test.js` |
| `static/js/day-note-logic.js` | Day-note normalization, save/delete/no-op planning (`planNoteChange`), cell preview truncation | `tests/js/day-note-logic.test.js` |
| `static/js/drink-logic.js` | Drink edit reconcile (`planDrinkReconcile`), selected names, form payloads | `tests/js/drink-logic.test.js` |
| `static/js/form-logic.js` | Edit-mode detection and post-save modal decision (shared by meal/event/drink) | `tests/js/form-logic.test.js` |
| `static/js/escape-logic.js` | `escapeHtml` for the modal form templates (names, notes and locations are pasted into `innerHTML`) | `tests/js/escape-logic.test.js` |

### Testable logic still inside page classes (not yet extracted)

These are pure or near-pure and are the natural next candidates. Extract them into
a `*-logic.js` module before testing.

| Area | Where | Functions |
| --- | --- | --- |
| Daily-view filtering | `spreadsheet.js`, `calendar.js` | `rowMatchesSearch`, `rowMatchesActivityType`, `getColumnEventType`, `CalendarView.filterDays`, `buildEvents`/`buildDayEvents`/`mealEvent`/`activityEvent` |
| Form validation | every `*-form.js` | `validateForm` (note the `restaurant-form` price rule) |
| Duplicate detection | `utils.js` | `duplicateUtils.isPotentialDuplicate`, `findPotentialDuplicates` |
| Event/drink transforms | `detail-forms.js` | `transformEventData`, `extractEventInfo`, `getPeopleIds`, `getFoodSourceMealType` |
| Dates & URL filters | `utils.js`, `main.js`, `spreadsheet.js` | `dateUtils.formatLocalDate`, `isValidDate`, `getUrlFilters`, `updateUrlFilters`, `getDefaultStartDate`/`getDefaultEndDate` |
| Manage-page search | `*-spreadsheet.js` | `activityMatchesSearch`, `productMatchesSearch`, `personMatchesSearch`, `recipeMatchesSearch`, `restaurantMatchesSearch`, `drinkOptionMatchesSearch` |

### Not unit tested (DOM / glue, by design)

Renderers, Handsontable column/context-menu config, modal `render*Form`,
`collectFormData` (FormData/Choices.js), `showToast`,
`showDuplicateConfirmation` (`confirm`), `onCellChange` /
`beforeRowRemove` / `afterRowRemove`, event listeners and setup functions, the
`api-client.js` fetch wrappers, and `main.js` initialization.

Two guards do exist over that layer, because a missing script tag or a re-enabled
column sort breaks a page silently and cannot be caught by a Node test:
`tests/js/escape-logic.test.js` checks that every page running a script which
calls `window.escapeLogic` loads `escape-logic.js` first, and
`tests/js/spreadsheet.test.js` checks that the daily table keeps
`columnSorting` / `filters` / `dropdownMenu` off (its renderers, context menu and
delete paths index `this.filteredData[row]` with Handsontable's *visual* row).

One exception: `tests/js/spreadsheet.test.js` is a **config guard**, not a
behaviour test. It fails if `static/js/spreadsheet.js` re-enables
`columnSorting` / `filters` / `dropdownMenu`, because the daily view reads cell
data as `this.filteredData[row]` with Handsontable's *visual* row index and
would then edit and delete the wrong day's records. It also checks that the `DAILY_HIDDEN_COLUMNS`
list still covers every non-activity column, which is what the `#` toolbar button
hides (the day-note column was missing from it once). There is no browser
harness, so nothing here exercises the table itself.

## Adding a new logic module

1. Create `static/js/foo-logic.js` as a DOM-free UMD-lite module:

   ```js
   (function (root, factory) {
       const api = factory();
       if (typeof module === 'object' && module.exports) module.exports = api;
       else root.fooLogic = api;
   })(typeof self !== 'undefined' ? self : this, function () {
       'use strict';
       function doThing() { /* pure */ }
       return { doThing };
   });
   ```

2. Load it from the page HTML (`index.html`) before the class that uses it.

3. Make the class a thin wrapper, e.g. `this.doThing = () => window.fooLogic.doThing(...)`.

4. Add `tests/js/foo-logic.test.js`:

   ```js
   const test = require('node:test');
   const assert = require('node:assert/strict');
   const logic = require('../../static/js/foo-logic.js');

   test('doThing ...', () => {
       assert.equal(logic.doThing(), 'expected');
   });
   ```

5. Run `npm test` and `npm run test:coverage`.
