/**
 * Pure business logic for drink rows in the daily view.
 *
 * Drinks are independent rows (not merged groups like meals); they are keyed by
 * name since that is what the drink-option enum and the edit form expose.
 *
 * Dependency-free and DOM-free so it can be unit tested with plain Node
 * (`npm test`). In the browser it attaches to `window.drinkLogic`; under
 * CommonJS it is available via `require`.
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    } else {
        root.drinkLogic = api;
    }
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    /** Key identifying an existing `DrinkDetail`. */
    function existingDrinkKey(drink) {
        return (drink && drink.name) || null;
    }

    /** Key identifying a desired payload built by `buildDrinkPayloads`. */
    function desiredDrinkKey(drink) {
        return (drink && drink.name) || null;
    }

    /**
     * Decide how to turn the drinks currently in a day's cell (`existingDrinks`,
     * each a `DrinkDetail` with an id) into the set the form now wants
     * (`desiredDrinks`, payloads from `buildDrinkPayloads`).
     *
     * Matching is by name, so drinks that stay keep their DB id (updated in
     * place), newly selected names are created, and deselected ones are deleted.
     * Duplicate names are matched one-for-one.
     *
     * @returns {{updates: Array<{id: number, drink: object}>,
     *            creates: Array<object>,
     *            deletes: Array<number>}}
     */
    function planDrinkReconcile(existingDrinks, desiredDrinks) {
        const existing = (existingDrinks || []).filter(Boolean);
        const desired = desiredDrinks || [];

        const usedIds = new Set();
        const updates = [];
        const creates = [];

        for (const drink of desired) {
            const key = desiredDrinkKey(drink);
            const match = existing.find(
                (candidate) => !usedIds.has(candidate.id) && existingDrinkKey(candidate) === key
            );

            if (match) {
                usedIds.add(match.id);
                updates.push({ id: match.id, drink });
            } else {
                creates.push(drink);
            }
        }

        const deletes = existing
            .filter((drink) => !usedIds.has(drink.id))
            .map((drink) => drink.id);

        return { updates, creates, deletes };
    }

    /**
     * Collect the selected drink names from the edit form's data. `data` is
     * either `{ drinks: [DrinkDetail...] }` (edit) or a flat default-data object
     * (new drink). Returns unique names in encounter order.
     */
    function selectedDrinkNames(data) {
        const drinks = (data && data.drinks && data.drinks.length > 0) ? data.drinks : [];
        const names = [];

        for (const drink of drinks) {
            if (drink && drink.name && !names.includes(drink.name)) {
                names.push(drink.name);
            }
        }

        return names;
    }

    /**
     * Turn collected form data into one drink payload per selected name.
     * `peopleIds` must already be resolved (see `getPeopleIds` in the form).
     * Throws when no drink was selected.
     */
    function buildDrinkPayloads(data, peopleIds) {
        const baseDrink = {
            date: data.date,
            people_ids: peopleIds || [],
        };

        const names = data.drinks || [];
        if (names.length === 0) {
            throw new Error('Please select at least one drink');
        }

        return names.map((name) => ({
            ...baseDrink,
            name,
        }));
    }

    return {
        existingDrinkKey,
        desiredDrinkKey,
        planDrinkReconcile,
        selectedDrinkNames,
        buildDrinkPayloads,
    };
});
