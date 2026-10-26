/**
 * Pure business logic for per-day notes.
 *
 * This module is intentionally dependency-free and DOM-free so it can be unit
 * tested with plain Node (`node --test`). In the browser it attaches to
 * `window.dayNoteLogic`; under CommonJS it is available via `require`.
 *
 * It covers:
 *   1. Normalizing note values coming from the API or a textarea.
 *   2. Deciding save / delete / no-op when the note of a day changes.
 *   3. Building the truncated preview shown in the spreadsheet cell.
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    } else {
        root.dayNoteLogic = api;
    }
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    /**
     * Normalize a day-note value. null/undefined/non-strings and whitespace-only
     * strings become '' so empty notes compare equal no matter their shape.
     */
    function normalizeNote(value) {
        if (typeof value !== 'string') return '';
        return value.trim();
    }

    /**
     * Decide what to do when a day's note changes from `currentNote` (the value
     * stored server-side, or '' when none) to `nextNoteText` (the textarea
     * content).
     *
     *   - { action: 'noop' }         when the trimmed values are identical
     *   - { action: 'delete' }       when the new value is empty
     *   - { action: 'save', note }   otherwise (note is the trimmed text)
     */
    function planNoteChange(currentNote, nextNoteText) {
        const current = normalizeNote(currentNote);
        const next = normalizeNote(nextNoteText);

        if (next === current) {
            return { action: 'noop' };
        }
        if (next === '') {
            return { action: 'delete' };
        }
        return { action: 'save', note: next };
    }

    /**
     * Truncated preview for the spreadsheet cell; the full text stays
     * available as the cell tooltip.
     */
    function notePreview(note, maxLength) {
        const text = normalizeNote(note);
        const max =
            Number.isFinite(maxLength) && maxLength > 0 ? maxLength : 60;

        if (text.length > max) {
            return text.slice(0, max - 1) + '…';
        }
        return text;
    }

    return {
        normalizeNote,
        planNoteChange,
        notePreview,
    };
});