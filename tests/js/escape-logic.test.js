'use strict';

/**
 * Unit tests for static/js/escape-logic.js.
 *
 * The two data cases below are the real ones: a name with a double quote (it
 * used to end the `value="…"` attribute around it, so the edit form showed a
 * truncated name and saved the truncated name back) and a stored textarea value
 * containing markup (it used to be parsed as markup and run).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { escapeHtml } = require('../../static/js/escape-logic.js');

const ROOT = path.resolve(__dirname, '../..');

test('escapeHtml: leaves plain text alone', () => {
    assert.equal(escapeHtml('Pancakes'), 'Pancakes');
    assert.equal(escapeHtml('自己做的latte'), '自己做的latte');
});

test('escapeHtml: escapes the quote so an attribute cannot be broken out of', () => {
    assert.equal(escapeHtml(`Jose's "Coffee"`), `Jose&#39;s &quot;Coffee&quot;`);

    const attribute = `value="${escapeHtml(`Jose's "Coffee"`)}"`;
    // Chars 0-6 are the `value="` prefix; the last char is the closing quote.
    assert.ok(!attribute.slice(7, -1).includes('"'), `raw quote inside the attribute: ${attribute}`);
});

test('escapeHtml: neutralises markup in a textarea body', () => {
    assert.equal(
        escapeHtml('</textarea><script>alert(1)</script>'),
        '&lt;/textarea&gt;&lt;script&gt;alert(1)&lt;/script&gt;'
    );
});

test('escapeHtml: a saved form reads the original value back', () => {
    // What the browser's HTML parser does with the attribute/text content. If
    // escaping broke this, editing a record would quietly rewrite its own text.
    const decode = (s) => s
        .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
        .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&');

    for (const value of [`Jose's "Coffee"`, '</textarea><script>alert(1)</script>', 'Tom & Jerry']) {
        assert.equal(decode(escapeHtml(value)), value);
    }
});

test('escapeHtml: ampersand is escaped, once per character', () => {
    assert.equal(escapeHtml('Tom & Jerry'), 'Tom &amp; Jerry');
    assert.equal(escapeHtml('&amp;'), '&amp;amp;');
});

test('escapeHtml: empty and non-string values become a usable string', () => {
    assert.equal(escapeHtml(null), '');
    assert.equal(escapeHtml(undefined), '');
    assert.equal(escapeHtml(0), '0');
    assert.equal(escapeHtml(12.5), '12.5');
});

/**
 * escape-logic.js is a plain script tag, so every page that runs a script
 * calling it must load it first, and load it before that script. Getting this
 * wrong is a ReferenceError and a half-rendered form, only on the page that
 * forgot the tag — hence checking all of them.
 */
test('every page that runs escapeLogic loads escape-logic.js, and loads it first', () => {
    const jsDir = path.join(ROOT, 'static/js');
    const callers = fs
        .readdirSync(jsDir)
        .filter((f) => f.endsWith('.js'))
        .filter((f) => fs.readFileSync(path.join(jsDir, f), 'utf8').includes('window.escapeLogic.'));

    assert.ok(callers.length > 0, 'expected the form templates to escape interpolated data');

    const checked = [];
    for (const page of fs.readdirSync(path.join(ROOT, 'static')).filter((f) => f.endsWith('.html'))) {
        const html = fs.readFileSync(path.join(ROOT, 'static', page), 'utf8');
        const scripts = [...html.matchAll(/<script src="\/static\/js\/([^"]+)"/g)].map((m) => m[1]);
        const used = callers.filter((caller) => scripts.includes(caller));
        if (used.length === 0) continue;

        checked.push(page);
        const loaded = scripts.indexOf('escape-logic.js');
        assert.ok(loaded !== -1, `${page} runs ${used.join(', ')} but never loads escape-logic.js`);
        for (const caller of used) {
            assert.ok(
                scripts.indexOf(caller) > loaded,
                `${page} loads ${caller} before escape-logic.js`
            );
        }
    }

    // Guard against a vacuous pass: if no page runs a caller, nothing was checked.
    assert.ok(
        checked.length >= 6,
        `expected the 6 pages with data-driven forms to be checked, saw: ${checked.join(', ') || 'none'}`
    );
});
