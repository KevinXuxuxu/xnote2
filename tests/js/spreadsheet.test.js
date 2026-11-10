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
