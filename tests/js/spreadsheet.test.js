'use strict';

/**
 * Guard for the daily-view table config (static/js/spreadsheet.js).
 *
 * The daily table keeps its rows in `EventSpreadsheet.filteredData` and looks
 * cell data up as `this.filteredData[row]`, where `row`/`col` come from
 * Handsontable renderer and menu callbacks and are *visual* coordinates. Those
 * only match the data array while nothing reorders or hides rows.
 *
 * With `columnSorting: true` a click on the Date header reordered the visual
 * rows but not `filteredData`, so `deleteEvent`/`deleteMeal` deleted the event
 * of a different day than the one the user had selected. Header sorting is off
 * now; this test is what keeps it off. (There is no browser harness here, so
 * this is a config guard rather than a behaviour test.)
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const SRC = path.resolve(__dirname, '../../static/js/spreadsheet.js');
const source = fs.readFileSync(SRC, 'utf8');

test('daily table does not enable header sorting, filtering or the header menu', () => {
    assert.doesNotMatch(
        source,
        /columnSorting:\s*true/,
        'columnSorting must stay false: visual row order would no longer match filteredData'
    );
    assert.doesNotMatch(
        source,
        /filters:\s*true/,
        'filters must stay false: the Filters plugin hides rows, which shifts visual row indexes too'
    );
    assert.doesNotMatch(
        source,
        /dropdownMenu:\s*true/,
        'dropdownMenu is the header menu that exposes sorting/filtering'
    );
});

/**
 * The "#" toolbar button hides every column that is not Date, Day or an Event,
 * so the table shifts left to the activities. The day-note column was added at
 * index 2 and was missing from that list, so "#" left it on screen.
 */
test('"#" hides the day note together with the meal and drink columns', () => {
    const headerBlock = source.match(/colHeaders:\s*\[([\s\S]*?)\]/);
    assert.ok(headerBlock, 'colHeaders block not found — update this test');
    const headers = [...headerBlock[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);

    const hiddenBlock = source.match(/DAILY_HIDDEN_COLUMNS\s*=\s*\[([^\]]+)\]/);
    assert.ok(hiddenBlock, 'DAILY_HIDDEN_COLUMNS not found — update this test');
    const hidden = hiddenBlock[1]
        .split(',')
        .map((value) => Number(value.trim()))
        .filter((value) => Number.isInteger(value));

    const notes = headers.indexOf('Notes');
    assert.ok(notes !== -1, 'no Notes column in colHeaders — update this test');
    assert.ok(
        hidden.includes(notes),
        `the Notes column (index ${notes}) must hide with "#", hidden: [${hidden}]`
    );

    // Everything that is not a date, a day name or an activity column.
    const expected = headers
        .map((name, index) => ({ name, index }))
        .filter(({ name }) => name !== 'Date' && name !== 'Day' && !/^Event \d+$/.test(name))
        .map(({ index }) => index);
    assert.deepEqual(hidden, expected, `"#" must hide exactly the non-activity columns`);

    // One shared list, so the toggle and the reload cannot drift apart again.
    assert.doesNotMatch(
        source,
        /const mealAndDrinkColumns = /,
        'keep one shared column list instead of a copy per method'
    );
});
