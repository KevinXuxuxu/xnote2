'use strict';

/**
 * Docs-freshness guard.
 *
 * Extracts the API surface from the Rust sources — the resource paths declared
 * in src/handlers/*.rs and the handler modules registered in src/main.rs — and
 * checks that README.md and CLAUDE.md document every resource path. Adding a
 * handler module without registering it, or a resource without documenting its
 * path, makes `npm test` fail here.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');
const HANDLERS_DIR = path.join(ROOT, 'src', 'handlers');
const DOC_FILES = ['README.md', 'CLAUDE.md'];

/** Names of the handler modules (files in src/handlers except mod.rs). */
function handlerModules() {
    return fs
        .readdirSync(HANDLERS_DIR)
        .filter((f) => f.endsWith('.rs') && f !== 'mod.rs')
        .map((f) => f.replace(/\.rs$/, ''));
}

/**
 * Parameter-free prefixes of every web::resource("...") path — the path cut
 * at its first {param} segment, e.g. /meals/{id}/details -> /meals,
 * /meals/batch/delete -> /meals/batch/delete.
 */
function resourcePaths() {
    const paths = new Set();
    for (const mod of handlerModules()) {
        const src = fs.readFileSync(path.join(HANDLERS_DIR, `${mod}.rs`), 'utf8');
        for (const m of src.matchAll(/web::resource\("([^"]+)"\)/g)) {
            const segs = m[1].split('/');
            const cut = segs.findIndex((seg) => seg.startsWith('{'));
            const base =
                '/' +
                (cut === -1 ? segs : segs.slice(0, cut))
                    .filter((seg) => seg !== '')
                    .join('/');
            paths.add(base);
        }
    }
    return [...paths];
}

/** Handler names registered in main.rs (handlers::<name>::configure). */
function registeredHandlers() {
    const main = fs.readFileSync(path.join(ROOT, 'src', 'main.rs'), 'utf8');
    return [...main.matchAll(/handlers::(\w+)::configure/g)].map((m) => m[1]);
}

test('every handler module is registered in main.rs', () => {
    const modules = handlerModules();
    assert.ok(modules.length > 0, 'expected handler modules in src/handlers');

    const registered = new Set(registeredHandlers());
    const missing = modules.filter((mod) => !registered.has(mod));
    assert.deepEqual(
        missing,
        [],
        `handler module(s) not registered in main.rs: ${missing.join(', ')}`
    );
});

test('README.md and CLAUDE.md document every API resource path', () => {
    const paths = resourcePaths();
    assert.ok(paths.length > 0, 'expected to find web::resource paths in src/handlers');

    for (const doc of DOC_FILES) {
        const content = fs.readFileSync(path.join(ROOT, doc), 'utf8');
        const missing = paths.filter((p) => !content.includes(p));
        assert.deepEqual(
            missing,
            [],
            `${doc} does not document API resource path(s): ${missing.join(', ')}`
        );
    }
});
