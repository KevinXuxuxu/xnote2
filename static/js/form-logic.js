/**
 * Pure business logic for the detail/edit forms, shared by the meal, event and
 * drink flows.
 *
 * Dependency-free and DOM-free so it can be unit tested with plain Node
 * (`npm test`). In the browser it attaches to `window.formLogic`; under
 * CommonJS it is available via `require`.
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    } else {
        root.formLogic = api;
    }
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    /**
     * Whether the currently open form is editing existing rows.
     *
     * A single item is tracked by `currentEventId`. A multi-item meal cell
     * leaves `currentEventId` null and tracks all rows in `currentEventIds`, so
     * checking `currentEventId` alone would misclassify it as "new".
     */
    function isEditMode(currentEventId, currentEventIds) {
        return currentEventId != null
            || (Array.isArray(currentEventIds) && currentEventIds.length > 0);
    }

    /**
     * Whether the modal should stay open after a save.
     *
     * Only "Save and add another" (saveAs) on a brand-new item keeps the form
     * open. Saving/updating an existing item, and duplicating from an edit,
     * must close the modal. This matters for multi-item meal cells, where
     * `currentEventId` is null even though we are editing.
     */
    function shouldReopenAfterSave(isEditing, saveAs) {
        return Boolean(saveAs) && !isEditing;
    }

    return {
        isEditMode,
        shouldReopenAfterSave,
    };
});
