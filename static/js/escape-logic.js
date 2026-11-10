/**
 * HTML escaping for the modal form templates.
 *
 * The form modals are built as one HTML string assigned to `innerHTML`, and
 * they paste stored values (names, notes, locations, options) into attributes
 * and text nodes. Without escaping, a value containing `"` ends the attribute
 * around it — editing a restaurant called `Jose's "Coffee"` put `Jose's ` in
 * the Name box, and saving wrote that back — and a value containing `</textarea>`
 * or `<script>` is parsed as markup and runs.
 *
 * Escaping only happens where HTML is built. `FormData` reads the value back
 * *unescaped*, so a save sends the original text and nothing is double-escaped.
 *
 * Dependency-free and DOM-free so it can be unit tested with plain Node
 * (`npm test`). In the browser it attaches to `window.escapeLogic`; under
 * CommonJS it is available via `require`.
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    } else {
        root.escapeLogic = api;
    }
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const ESCAPED = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

    /** Escape a value for use inside an attribute value or an element's text. */
    function escapeHtml(value) {
        if (value === null || value === undefined) return '';
        return String(value).replace(/[&<>\"']/g, (char) => ESCAPED[char]);
    }

    return { escapeHtml };
});
