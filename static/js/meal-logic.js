/**
 * Pure business logic for the daily-view meal cells.
 *
 * This module is intentionally dependency-free and DOM-free so it can be unit
 * tested with plain Node (`node --test`). In the browser it attaches to
 * `window.mealLogic`; under CommonJS it is available via `require`.
 *
 * It covers three concerns:
 *   1. Formatting a meal for display.
 *   2. Merging the daily-summary rows into the cells shown in the table.
 *   3. Reconciling an edited cell back onto its underlying DB meal rows.
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    } else {
        root.mealLogic = api;
    }
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    /**
     * Format people names for display.
     *
     * Accepts either a comma-separated string or an array of `{ name }`
     * objects. The pair "xx, ww" is treated as the "nobody" default and is
     * omitted. xx/ww sort before everyone else; the rest sort alphabetically.
     */
    function formatPeople(people) {
        if (!people) return '';

        let nameArray;
        if (typeof people === 'string') {
            nameArray = people.split(',').map((name) => name.trim()).filter((name) => name);
        } else if (Array.isArray(people)) {
            if (people.length === 0) return '';
            nameArray = people.map((p) => p.name);
        } else {
            return '';
        }

        const lowerNames = nameArray.map((name) => name.toLowerCase());
        if (lowerNames.length === 2 && lowerNames.includes('xx') && lowerNames.includes('ww')) {
            return '';
        }

        const sortedNames = nameArray.slice().sort((a, b) => {
            const aName = a.toLowerCase();
            const bName = b.toLowerCase();

            if (aName === 'xx') return -1;
            if (bName === 'xx') return 1;
            if (aName === 'ww') return -1;
            if (bName === 'ww') return 1;
            return aName.localeCompare(bName);
        });

        return sortedNames.join(', ');
    }

    /**
     * Build the single-line text shown for a meal cell:
     * `people name (notes)`.
     */
    function getMealDisplayText(meal) {
        if (!meal) return '';

        let displayText = '';

        const formattedPeople = formatPeople(meal.people);
        if (formattedPeople) {
            displayText += formattedPeople + ' ';
        }

        displayText += meal.name || '';

        if (meal.notes && meal.notes.trim()) {
            displayText += ' (' + meal.notes + ')';
        }

        return displayText;
    }

    /** Display length of a meal, used to sort merged cells. */
    function getMealDisplayLength(meal) {
        return getMealDisplayText(meal).length;
    }

    /**
     * Merge a group of meals that share the same meal type, people and notes.
     * Their food names are joined and all DB ids are combined.
     */
    function mergeMealGroup(meals) {
        const foodNames = meals.map((meal) => meal.name).filter((name) => name.length > 0);

        const allIds = meals.reduce((ids, meal) => {
            if (meal.ids && Array.isArray(meal.ids)) {
                ids.push(...meal.ids);
            }
            return ids;
        }, []);

        const template = meals[0];

        return {
            ids: allIds,
            name: foodNames.join(', '),
            people: template.people,
            notes: template.notes,
            type: template.type,
        };
    }

    /**
     * Group the meals of a single meal time by every attribute except the food
     * name (meal type, people, notes) and merge each group into one cell.
     * The result is sorted longest-display-first so the richer cell renders
     * in the first column.
     */
    function mergeMealsByType(meals) {
        const grouped = (meals || []).reduce((groups, meal) => {
            const key = `${meal.type || 'unknown'}|${meal.people || ''}|${meal.notes || ''}`;
            if (!groups[key]) {
                groups[key] = [];
            }
            groups[key].push(meal);
            return groups;
        }, {});

        const merged = [];

        Object.keys(grouped).forEach((groupKey) => {
            const mealsInGroup = grouped[groupKey];
            if (mealsInGroup.length === 1) {
                merged.push(mealsInGroup[0]);
            } else {
                merged.push(mergeMealGroup(mealsInGroup));
            }
        });

        merged.sort((a, b) => getMealDisplayLength(b) - getMealDisplayLength(a));

        return merged;
    }

    /**
     * Apply `mergeMealsByType` to the breakfast/lunch/dinner arrays of every
     * day in a daily-summary response. Does not mutate the input.
     */
    function postProcessMealMerging(dailySummaries) {
        return (dailySummaries || []).map((day) => {
            const processedDay = { ...day };

            ['breakfast', 'lunch', 'dinner'].forEach((mealTime) => {
                if (day[mealTime] && day[mealTime].length > 0) {
                    processedDay[mealTime] = mergeMealsByType(day[mealTime]);
                }
            });

            return processedDay;
        });
    }

    /**
     * Key identifying the food item of a meal built by `buildMealPayloads`
     * (i.e. the shape submitted from the edit form).
     */
    function desiredMealFoodKey(meal) {
        const source = meal && meal.food_source;
        if (!source) return null;
        if (source.type === 'recipe') return `recipe:${source.recipe_id}`;
        if (source.type === 'product') return `product:${source.product_id}`;
        if (source.type === 'restaurant') return `restaurant:${source.restaurant_id}`;
        return null;
    }

    /**
     * Key identifying the food item of an existing `MealDetail` returned by
     * the API (`food_source.details.recipe.id`, etc.).
     */
    function existingMealFoodKey(meal) {
        const source = meal && meal.food_source;
        if (!source || !source.details) return null;
        if (source.type === 'recipe' && source.details.recipe) {
            return `recipe:${source.details.recipe.id}`;
        }
        if (source.type === 'product' && source.details.product) {
            return `product:${source.details.product.id}`;
        }
        if (source.type === 'restaurant' && source.details.restaurant) {
            return `restaurant:${source.details.restaurant.id}`;
        }
        return null;
    }

    /**
     * Decide how to turn the meals currently in a cell (`existingMeals`, each
     * a `MealDetail`) into the set the form now wants (`desiredMeals`, each a
     * payload from `buildMealPayloads`).
     *
     * Matching is by food item, so meals that stay in the cell keep their DB
     * id (updated in place); newly selected items are created; deselected ones
     * are deleted. Duplicate food items are matched one-for-one.
     *
     * @returns {{updates: Array<{id: number, meal: object}>,
     *            creates: Array<object>,
     *            deletes: Array<number>}}
     */
    function planMealReconcile(existingMeals, desiredMeals) {
        const existing = (existingMeals || []).filter(Boolean);
        const desired = desiredMeals || [];

        const usedIds = new Set();
        const updates = [];
        const creates = [];

        for (const meal of desired) {
            const key = desiredMealFoodKey(meal);
            const match = existing.find(
                (candidate) => !usedIds.has(candidate.id) && existingMealFoodKey(candidate) === key
            );

            if (match) {
                usedIds.add(match.id);
                updates.push({ id: match.id, meal });
            } else {
                creates.push(meal);
            }
        }

        const deletes = existing
            .filter((meal) => !usedIds.has(meal.id))
            .map((meal) => meal.id);

        return { updates, creates, deletes };
    }

    /**
     * Collect the ids of the food items present in the cell for one source
     * type. `data` is the edit form's data: either `{ meals: [MealDetail...] }`
     * (multi-item / edit) or a flat default-data object (new meal). Returns
     * unique ids in encounter order.
     */
    function selectedFoodIdsForType(data, type) {
        const meals = (data && data.meals && data.meals.length > 0) ? data.meals : [data || {}];
        const ids = [];

        for (const meal of meals) {
            const source = meal && meal.food_source;
            if (!source || source.type !== type) continue;

            const details = source.details || {};
            let id = null;
            if (type === 'recipe' && details.recipe) {
                id = details.recipe.id;
            } else if (type === 'product' && details.product) {
                id = details.product.id;
            } else if (type === 'restaurant' && details.restaurant) {
                id = details.restaurant.id;
            }

            if (id !== null && id !== undefined && !ids.includes(id)) {
                ids.push(id);
            }
        }

        return ids;
    }

    /**
     * Turn collected form data into one meal payload per selected food item.
     * `peopleIds` must already be resolved (see `getPeopleIds` in the form).
     * Throws when no food item was selected.
     */
    function buildMealPayloads(data, peopleIds) {
        const baseMeal = {
            date: data.date,
            time: data.time,
            notes: data.notes || null,
            people_ids: peopleIds || [],
        };

        const foodSourceType = data.foodSourceType;
        const mealType = data.mealType || 'cooked';

        let foodItems = [];
        if (foodSourceType === 'recipe' && data.recipes && data.recipes.length > 0) {
            foodItems = data.recipes;
        } else if (foodSourceType === 'product' && data.products && data.products.length > 0) {
            foodItems = data.products;
        } else if (foodSourceType === 'restaurant' && data.restaurants && data.restaurants.length > 0) {
            foodItems = data.restaurants;
        } else {
            throw new Error(`Please select at least one ${foodSourceType || 'food item'}`);
        }

        return foodItems.map((foodId) => {
            const meal = { ...baseMeal };

            if (foodSourceType === 'recipe') {
                meal.food_source = {
                    type: 'recipe',
                    recipe_id: parseInt(foodId),
                    meal_type: mealType,
                };
            } else if (foodSourceType === 'product') {
                meal.food_source = {
                    type: 'product',
                    product_id: parseInt(foodId),
                    meal_type: mealType,
                };
            } else if (foodSourceType === 'restaurant') {
                meal.food_source = {
                    type: 'restaurant',
                    restaurant_id: parseInt(foodId),
                    meal_type: mealType,
                };
            }

            return meal;
        });
    }

    return {
        formatPeople,
        getMealDisplayText,
        getMealDisplayLength,
        mergeMealGroup,
        mergeMealsByType,
        postProcessMealMerging,
        desiredMealFoodKey,
        existingMealFoodKey,
        planMealReconcile,
        selectedFoodIdsForType,
        buildMealPayloads,
    };
});
