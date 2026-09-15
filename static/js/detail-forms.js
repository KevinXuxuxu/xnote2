/**
 * Detail Forms Component for managing modal interactions
 */
class DetailForms {
    constructor() {
        this.modal = document.getElementById('detailModal');
        this.modalTitle = document.getElementById('modalTitle');
        this.modalBody = document.getElementById('modalBody');
        this.saveBtn = document.getElementById('saveBtn');
        this.saveAndAddBtn = document.getElementById('saveAndAddBtn');
        this.duplicateTodayBtn = document.getElementById('duplicateTodayBtn');
        this.duplicateYesterdayBtn = document.getElementById('duplicateYesterdayBtn');
        this.cancelBtn = document.getElementById('cancelBtn');
        this.closeBtn = document.querySelector('.close');

        this.currentEventId = null;
        this.currentEventType = null;
        this.currentData = null;
        this.peopleChoices = null; // Store Choices.js instance for people
        this.foodSourceChoices = null; // Store Choices.js instance for food sources
        this.activityChoices = null; // Store Choices.js instance for activities
        this.drinkChoices = null; // Store Choices.js instance for drinks

        this.setupEventListeners();
        this.loadEnumData();
    }

    setupEventListeners() {
        this.closeBtn.onclick = () => this.closeModal();
        this.cancelBtn.onclick = () => this.closeModal();
        this.saveBtn.onclick = () => this.saveChanges(false);
        this.saveAndAddBtn.onclick = () => this.saveChanges(true);
        if (this.duplicateTodayBtn) {
            this.duplicateTodayBtn.onclick = () => this.duplicateWithDate(window.dateUtils.getTodayLocal());
        }
        if (this.duplicateYesterdayBtn) {
            this.duplicateYesterdayBtn.onclick = () => this.duplicateWithDate(window.dateUtils.getDaysAgoLocal(1));
        }

        // Close modal when clicking outside
        window.onclick = (event) => {
            if (event.target === this.modal) {
                this.closeModal();
            }
        };

        // Close modal when pressing ESC key
        document.addEventListener('keydown', (event) => {
            if (event.key === 'Escape' && this.modal.style.display === 'block') {
                this.closeModal();
            }
        });
    }

    async loadEnumData() {
        try {
            // Load enum data for dropdowns
            this.enumData = {
                people: await apiClient.getPeople(),
                locations: await apiClient.getLocations(),
                restaurants: await apiClient.getRestaurants(),
                recipes: await apiClient.getRecipes(),
                products: await apiClient.getProducts(),
                activities: await apiClient.getActivities(),
                drinkOptions: await apiClient.getDrinkOptions()
            };
        } catch (error) {
            console.error('Failed to load enum data:', error);
            this.enumData = {
                people: [],
                locations: [],
                restaurants: [],
                recipes: [],
                products: [],
                activities: [],
                drinkOptions: []
            };
        }
    }

    async openDetails(id, eventType, date = null, eventInfo = null) {
        this.currentEventId = id;
        this.currentEventIds = null;
        this.currentEventType = eventType;

        try {
            if (id) {
                if (eventType === 'meal') {
                    const mealDetails = await apiClient.getMealDetails(id);
                    this.openMealEditor([mealDetails], [id]);
                    return;
                }
                // Edit existing event
                this.currentData = await apiClient.getEventDetails(id, eventType);
                this.modalTitle.textContent = `Edit ${this.capitalize(eventType)}`;
            } else {
                // Create new event
                this.currentData = this.getDefaultData(eventType, date, eventInfo);
                this.modalTitle.textContent = `New ${this.capitalize(eventType)}`;
            }

            this.renderForm();
            this.modal.style.display = 'block';
        } catch (error) {
            console.error('Failed to load event details:', error);
            alert('Failed to load event details');
        }
    }

    /**
     * Open the edit form for one or more meals that share a single table cell.
     * All meals are edited through one form; on save they are reconciled so
     * newly selected food items are created and deselected ones are deleted.
     *
     * @param {Array} mealDetails - MealDetail objects, one per DB meal row
     * @param {Array<number>} ids - meal IDs being edited
     */
    openMealEditor(mealDetails, ids) {
        const meals = Array.isArray(mealDetails) ? mealDetails : [mealDetails];
        const mealIds = (ids && ids.length) ? ids.slice() : meals.map((m) => m.id);

        // The form has a single food-source-type selector, so editing is only
        // well-defined when every grouped meal shares a source type. Cells can
        // mix types when meals with the same meal time/people/notes/meal-type
        // but different sources are merged; guard against silently dropping items.
        const sourceTypes = new Set(
            meals.map((m) => (m.food_source && m.food_source.type) || 'none')
        );
        if (sourceTypes.size > 1) {
            alert('This cell mixes different food source types and cannot be edited as one entry. Please edit the individual meals from their own pages.');
            return;
        }

        this.currentData = {
            meals: meals,
            isMultiMeal: mealIds.length > 1
        };
        this.currentEventIds = mealIds;
        this.currentEventId = mealIds.length === 1 ? mealIds[0] : null;
        this.currentEventType = 'meal';
        this.modalTitle.textContent = mealIds.length > 1
            ? `Edit ${mealIds.length} Meals`
            : 'Edit Meal';
        this.renderForm();
        this.modal.style.display = 'block';
    }

    getDefaultData(eventType, date = null, eventInfo = null) {
        const useDate = date || window.dateUtils.getTodayLocal();

        switch (eventType) {
            case 'meal':
                return {
                    date: useDate,
                    time: (eventInfo && eventInfo.time) || 'lunch',
                    notes: '',
                    food_source: eventInfo && eventInfo.foodSource ? { type: eventInfo.foodSource } : null,
                    people: eventInfo && eventInfo.people ? this.getPeopleFromIds(eventInfo.people) : []
                };
            case 'event':
                return {
                    date: useDate,
                    activity: eventInfo && eventInfo.activity ? this.getActivityFromId(eventInfo.activity) : null,
                    measure: '',
                    location: '',
                    notes: '',
                    people: eventInfo && eventInfo.people ? this.getPeopleFromIds(eventInfo.people) : []
                };
            case 'drink':
                return {
                    date: useDate,
                    name: (eventInfo && eventInfo.drink) || '',
                    people: eventInfo && eventInfo.people ? this.getPeopleFromIds(eventInfo.people) : []
                };
            default:
                return {};
        }
    }

    renderForm() {
        const isEditMode = this.currentEventId !== null
            || (this.currentEventIds && this.currentEventIds.length > 0);
        if (isEditMode) {
            this.saveAndAddBtn.textContent = 'Duplicate';
            // Duplicate-to-date buttons only make sense when editing an existing item
            if (this.duplicateTodayBtn) this.duplicateTodayBtn.style.display = '';
            if (this.duplicateYesterdayBtn) this.duplicateYesterdayBtn.style.display = '';
        } else {
            this.saveAndAddBtn.textContent = 'Save and add another';
            if (this.duplicateTodayBtn) this.duplicateTodayBtn.style.display = 'none';
            if (this.duplicateYesterdayBtn) this.duplicateYesterdayBtn.style.display = 'none';
        }
        switch (this.currentEventType) {
            case 'meal':
                this.renderMealForm();
                break;
            case 'event':
                this.renderEventForm();
                break;
            case 'drink':
                this.renderDrinkForm();
                break;
        }
    }

    renderMealForm() {
        const data = this.currentData;

        // Handle both detailed meal data (from API) and default data (for new meals)
        const isEditMode = this.currentEventId !== null || (this.currentEventIds && this.currentEventIds.length > 0);
        const isMultiMeal = data.isMultiMeal || false;
        
        // Always use the first meal as template (data structure is consistent)
        const templateMeal = isEditMode && data.meals && data.meals.length > 0 ? data.meals[0] : data;
        
        const mealTime = isEditMode ? (templateMeal.time || data.editingTime || 'lunch') : (templateMeal.time || 'lunch');
        const mealDate = isEditMode ? (templateMeal.date || window.dateUtils.getTodayLocal()) : (templateMeal.date || window.dateUtils.getTodayLocal());
        const mealNotes = isEditMode ? (templateMeal.notes || '') : (templateMeal.notes || '');
        const foodSourceType = isEditMode && templateMeal.food_source ? templateMeal.food_source.type : (data.food_source?.type || 'recipe');
        const mealType = this.getFoodSourceMealType();
        const people = isEditMode ? (templateMeal.people || []) : (data.people || []);

        // Add multi-meal info if applicable
        const multiMealInfo = isMultiMeal ? `
            <div class="multi-meal-info" style="background-color: #e3f2fd; padding: 10px; border-radius: 4px; margin-bottom: 15px;">
                <strong>Editing ${data.meals.length} meals</strong>
                <p style="margin: 5px 0 0 0; font-size: 14px; color: #666;">
                    Changes will apply to all ${data.meals.length} meals in this cell
                </p>
            </div>
        ` : '';

        this.modalBody.innerHTML = `
            <form id="mealForm">
                ${multiMealInfo}
                <div class="form-row">
                    <div class="form-group">
                        <label for="mealDate">Date</label>
                        <input type="date" id="mealDate" name="date" value="${mealDate}" required>
                    </div>
                    <div class="form-group">
                        <label>Meal Time</label>
                        <div class="choice-list">
                            <label class="choice-option">
                                <input type="radio" name="time" value="breakfast" ${mealTime === 'breakfast' ? 'checked' : ''} required>
                                <span class="choice-label">Breakfast</span>
                            </label>
                            <label class="choice-option">
                                <input type="radio" name="time" value="lunch" ${mealTime === 'lunch' ? 'checked' : ''} required>
                                <span class="choice-label">Lunch</span>
                            </label>
                            <label class="choice-option">
                                <input type="radio" name="time" value="dinner" ${mealTime === 'dinner' ? 'checked' : ''} required>
                                <span class="choice-label">Dinner</span>
                            </label>
                        </div>
                    </div>
                </div>
                
                <div class="form-group">
                    <label>Food Source</label>
                    <div class="choice-list">
                        <label class="choice-option">
                            <input type="radio" name="foodSourceType" value="recipe" ${foodSourceType === 'recipe' ? 'checked' : ''} required>
                            <span class="choice-label">Recipe</span>
                        </label>
                        <label class="choice-option">
                            <input type="radio" name="foodSourceType" value="product" ${foodSourceType === 'product' ? 'checked' : ''} required>
                            <span class="choice-label">Product</span>
                        </label>
                        <label class="choice-option">
                            <input type="radio" name="foodSourceType" value="restaurant" ${foodSourceType === 'restaurant' ? 'checked' : ''} required>
                            <span class="choice-label">Restaurant</span>
                        </label>
                    </div>
                </div>
                
                <div id="foodSourceDetails"></div>
                
                <div class="form-group">
                    <label>Meal Type</label>
                    <div class="choice-list">
                        <label class="choice-option">
                            <input type="radio" name="mealType" value="cooked" ${mealType === 'cooked' ? 'checked' : ''}>
                            <span class="choice-label">Cooked</span>
                        </label>
                        <label class="choice-option">
                            <input type="radio" name="mealType" value="dine-in" ${mealType === 'dine-in' ? 'checked' : ''}>
                            <span class="choice-label">Dine-in</span>
                        </label>
                        <label class="choice-option">
                            <input type="radio" name="mealType" value="takeout" ${mealType === 'takeout' ? 'checked' : ''}>
                            <span class="choice-label">Takeout</span>
                        </label>
                        <label class="choice-option">
                            <input type="radio" name="mealType" value="manufactured" ${mealType === 'manufactured' ? 'checked' : ''}>
                            <span class="choice-label">Manufactured</span>
                        </label>
                        <label class="choice-option">
                            <input type="radio" name="mealType" value="leftover" ${mealType === 'leftover' ? 'checked' : ''}>
                            <span class="choice-label">Leftover</span>
                        </label>
                    </div>
                </div>
                
                <div class="form-group">
                    <label for="mealPeople">People</label>
                    <select id="mealPeople" name="people" multiple>
                        ${this.renderPeopleOptions(people)}
                    </select>
                </div>
                
                <div class="form-group">
                    <label for="mealNotes">Notes</label>
                    <textarea id="mealNotes" name="notes" placeholder="Additional notes...">${mealNotes}</textarea>
                </div>
            </form>
        `;

        // Setup food source type change handler
        const foodSourceRadios = this.modalBody.querySelectorAll('input[name="foodSourceType"]');
        foodSourceRadios.forEach(radio => {
            radio.onchange = (e) => {
                if (e.target.checked) {
                    this.renderFoodSourceDetails(e.target.value);
                    this.updateMealTypeBasedOnFoodSource(e.target.value);
                }
            };
        });

        // Render initial food source details
        if (foodSourceType) {
            this.renderFoodSourceDetails(foodSourceType);
        }

        // Initialize Choices.js for all selectors
        this.initializeChoicesSelectors();
    }

    getFoodSourceMealType() {
        const data = this.currentData;
        
        // Always use the first meal as template (data structure is consistent)
        const templateMeal = data.meals && data.meals.length > 0 ? data.meals[0] : data;
        
        if (templateMeal.food_source && templateMeal.food_source.details && templateMeal.food_source.details.meal_type) {
            return templateMeal.food_source.details.meal_type;
        }
        
        return 'cooked';
    }

    /**
     * Update meal type selection based on food source type
     */
    updateMealTypeBasedOnFoodSource(foodSourceType) {
        // Define the default meal types for each food source
        const defaultMealTypes = {
            'recipe': 'cooked',
            'product': 'manufactured',
            'restaurant': 'dine-in'
        };

        const defaultMealType = defaultMealTypes[foodSourceType] || 'cooked';

        // Find and select the appropriate meal type radio button
        const mealTypeRadio = this.modalBody.querySelector(`input[name="mealType"][value="${defaultMealType}"]`);
        if (mealTypeRadio) {
            mealTypeRadio.checked = true;
        }
    }

    /**
     * Collect the ids of the food items currently present in this cell for the
     * given source type. Multi-item cells have one MealDetail per food item, so
     * all of them must be preselected in the form.
     */
    getSelectedFoodIds(type) {
        const data = this.currentData || {};
        const meals = (data.meals && data.meals.length > 0) ? data.meals : [data];
        const ids = new Set();

        for (const meal of meals) {
            const source = meal && meal.food_source;
            if (!source || source.type !== type) continue;
            const details = source.details || {};
            if (type === 'recipe' && details.recipe) {
                ids.add(details.recipe.id);
            } else if (type === 'product' && details.product) {
                ids.add(details.product.id);
            } else if (type === 'restaurant' && details.restaurant) {
                ids.add(details.restaurant.id);
            }
        }

        return ids;
    }

    renderFoodSourceDetails(type) {
        const container = document.getElementById('foodSourceDetails');
        const selectedIds = this.getSelectedFoodIds(type);

        switch (type) {
            case 'recipe':
                container.innerHTML = `
                    <div class="form-group">
                        <label for="recipeSelect">Recipes</label>
                        <select id="recipeSelect" name="recipes" multiple>
                            ${this.enumData.recipes.map(recipe =>
                    `<option value="${recipe.id}" ${selectedIds.has(recipe.id) ? 'selected' : ''}>${recipe.name}</option>`
                ).join('')}
                        </select>
                    </div>
                `;
                break;
            case 'product':
                container.innerHTML = `
                    <div class="form-group">
                        <label for="productSelect">Products</label>
                        <select id="productSelect" name="products" multiple>
                            ${this.enumData.products.map(product =>
                    `<option value="${product.id}" ${selectedIds.has(product.id) ? 'selected' : ''}>${product.name}</option>`
                ).join('')}
                        </select>
                    </div>
                `;
                break;
            case 'restaurant':
                container.innerHTML = `
                    <div class="form-group">
                        <label for="restaurantSelect">Restaurants</label>
                        <select id="restaurantSelect" name="restaurants" multiple>
                            ${this.enumData.restaurants.map(restaurant =>
                    `<option value="${restaurant.id}" ${selectedIds.has(restaurant.id) ? 'selected' : ''}>${restaurant.name}</option>`
                ).join('')}
                        </select>
                    </div>
                `;
                break;
            default:
                container.innerHTML = '';
        }

        // Initialize Choices.js for the food source detail selector
        this.initializeFoodSourceChoices();
    }

    renderEventForm() {
        const data = this.currentData;

        this.modalBody.innerHTML = `
            <form id="eventForm">
                <div class="form-row">
                    <div class="form-group">
                        <label for="eventDate">Date</label>
                        <input type="date" id="eventDate" name="date" value="${data.date || ''}" required>
                    </div>
                    <div class="form-group">
                        <label for="eventMeasure">Measure</label>
                        <input type="text" id="eventMeasure" name="measure" value="${data.measure || ''}" placeholder="e.g., 30 minutes, 5 km">
                    </div>
                </div>
                
                <div class="form-group">
                    <label for="eventActivity">Activity</label>
                    <select id="eventActivity" name="activity" required>
                        <option value="">Select an activity</option>
                        ${this.enumData.activities.map(activity =>
            `<option value="${activity.id}" ${data.activity?.id === activity.id ? 'selected' : ''}>${activity.name} (${activity.type})</option>`
        ).join('')}
                    </select>
                </div>
                
                <div class="form-group">
                    <label for="eventLocation">Location</label>
                    <input type="text" id="eventLocation" name="location" value="${data.location || ''}" placeholder="Enter location">
                </div>
                
                <div class="form-group">
                    <label for="eventPeople">People</label>
                    <select id="eventPeople" name="people" multiple>
                        ${this.renderPeopleOptions(data.people)}
                    </select>
                </div>
                
                <div class="form-group">
                    <label for="eventNotes">Notes</label>
                    <textarea id="eventNotes" name="notes" placeholder="Additional notes...">${data.notes || ''}</textarea>
                </div>
            </form>
        `;

        // Initialize Choices.js for all selectors
        this.initializeEventChoicesSelectors();
    }

    renderDrinkForm() {
        const data = this.currentData;

        this.modalBody.innerHTML = `
            <form id="drinkForm">
                <div class="form-group">
                    <label for="drinkDate">Date</label>
                    <input type="date" id="drinkDate" name="date" value="${data.date || ''}" required>
                </div>
                
                <div class="form-group">
                    <label for="drinkName">Drinks</label>
                    <select id="drinkName" name="drinks" multiple required>
                        ${this.enumData.drinkOptions.map(option =>
            `<option value="${option.name}" ${data.name === option.name ? 'selected' : ''}>${option.name}</option>`
        ).join('')}
                    </select>
                </div>
                
                <div class="form-group">
                    <label for="drinkPeople">People</label>
                    <select id="drinkPeople" name="people" multiple>
                        ${this.renderPeopleOptions(data.people)}
                    </select>
                </div>
            </form>
        `;

        // Initialize Choices.js for drink and people selectors
        this.initializeDrinkChoicesSelectors();
    }

    renderPeopleOptions(selectedPeople = []) {
        const selectedIds = selectedPeople.map(p => p.id);
        return this.enumData.people.map(person =>
            `<option value="${person.id}" ${selectedIds.includes(person.id) ? 'selected' : ''}>${person.name}</option>`
        ).join('');
    }

    async saveChanges(saveAs = false) {
        try {
            const formData = this.collectFormData();
            let newEventInfo = null;

            if ((this.currentEventId || (this.currentEventIds && this.currentEventIds.length > 0)) && !saveAs) {
                // Update existing event (single item or a multi-item meal cell)
                await this.updateEvent(formData);
            } else {
                // Create new event and track info for cell selection
                const result = await this.createEvent(formData);

                // Track new event info for cell selection (meals, events, drinks in daily view)
                if (window.eventSpreadsheet) {
                    if (this.currentEventType === 'meal') {
                        newEventInfo = {
                            type: 'meal',
                            date: formData[0] ? formData[0].date : formData.date, // Handle both array and single meal
                            time: formData[0] ? formData[0].time : formData.time,
                            result: result
                        };
                    } else if (this.currentEventType === 'event') {
                        newEventInfo = {
                            type: 'event',
                            date: formData.date,
                            result: result
                        };
                    } else if (this.currentEventType === 'drink') {
                        newEventInfo = {
                            type: 'drink',
                            date: formData[0] ? formData[0].date : formData.date, // Handle both array and single drink
                            result: result
                        };
                    }
                }
            }

            // Refresh the spreadsheet
            if (window.eventSpreadsheet) {
                if (newEventInfo) {
                    // Refresh and then select the newly added cell
                    await window.eventSpreadsheet.refreshAndSelectNewCell(newEventInfo);
                } else {
                    await window.eventSpreadsheet.refresh();
                }
            }

            if (saveAs && this.currentEventId === null) {
                // Keep modal open and reset to new form of same type with current data
                this.openDetails(null, this.currentEventType, null, this.extractEventInfo(formData));
            } else {
                // Close modal as usual
                this.closeModal();
            }

        } catch (error) {
            console.error('Failed to save changes:', error);
            alert(`Failed to save changes: ${error.message}`);
        }
    }

    /**
     * Create a duplicate of the current item with the date set to a specific
     * value (e.g. today or yesterday), skipping the manual date selection step.
     * @param {string} targetDate - Target date as YYYY-MM-DD
     */
    async duplicateWithDate(targetDate) {
        try {
            const formData = this.collectFormData();

            // Override the date on all duplicated items (meals/drinks come back as arrays)
            if (Array.isArray(formData)) {
                formData.forEach(item => { item.date = targetDate; });
            } else {
                formData.date = targetDate;
            }

            const result = await this.createEvent(formData);

            // Track new event info for cell selection (same as saveChanges)
            let newEventInfo = null;
            if (window.eventSpreadsheet) {
                if (this.currentEventType === 'meal') {
                    const first = Array.isArray(formData) ? formData[0] : formData;
                    newEventInfo = {
                        type: 'meal',
                        date: first.date,
                        time: first.time,
                        result: result
                    };
                } else if (this.currentEventType === 'event') {
                    newEventInfo = {
                        type: 'event',
                        date: formData.date,
                        result: result
                    };
                } else if (this.currentEventType === 'drink') {
                    const first = Array.isArray(formData) ? formData[0] : formData;
                    newEventInfo = {
                        type: 'drink',
                        date: first.date,
                        result: result
                    };
                }
            }

            if (window.eventSpreadsheet) {
                await window.eventSpreadsheet.refreshAndSelectNewCell(newEventInfo);
            }
            this.closeModal();
        } catch (error) {
            console.error('Failed to duplicate:', error);
            alert(`Failed to duplicate: ${error.message}`);
        }
    }

    collectFormData() {
        const form = this.modalBody.querySelector('form');
        const formData = new FormData(form);
        const data = {};

        for (const [key, value] of formData.entries()) {
            data[key] = value;
        }

        // Handle multiple select for people (using Choices.js)
        if (this.peopleChoices) {
            data.people = this.peopleChoices.getValue(true).map(value => parseInt(value));
        } else {
            // Fallback for regular select
            const peopleSelect = form.querySelector('[name="people"]');
            if (peopleSelect) {
                data.people = Array.from(peopleSelect.selectedOptions).map(option => parseInt(option.value));
            }
        }

        // Handle activity selection (using Choices.js)
        if (this.activityChoices) {
            const activityValue = this.activityChoices.getValue(true);
            if (activityValue) {
                data.activity = parseInt(activityValue);
            }
        }


        // Handle multiple select for drinks (using Choices.js)
        if (this.drinkChoices) {
            data.drinks = this.drinkChoices.getValue(true);
        }

        // Handle multiple select for food sources (using Choices.js)
        if (this.foodSourceChoices) {
            const fieldName = this.foodSourceChoices.passedElement.element.name;
            data[fieldName] = this.foodSourceChoices.getValue(true).map(value => parseInt(value));
        }

        // Transform data based on event type
        if (this.currentEventType === 'meal') {
            return this.transformMealData(data);
        } else if (this.currentEventType === 'event') {
            return this.transformEventData(data);
        } else if (this.currentEventType === 'drink') {
            return this.transformDrinkData(data);
        }

        return data;
    }

    /**
     * Get people IDs with default fallback to "xx" and "ww" if empty
     */
    getPeopleIds(peopleArray) {
        if (!peopleArray || peopleArray.length === 0) {
            // Find IDs for "xx" and "ww" people
            const xxPerson = this.enumData.people.find(p => p.name.toLowerCase() === 'xx');
            const wwPerson = this.enumData.people.find(p => p.name.toLowerCase() === 'ww');

            const defaultIds = [];
            if (xxPerson) defaultIds.push(xxPerson.id);
            if (wwPerson) defaultIds.push(wwPerson.id);

            return defaultIds.length > 0 ? defaultIds : [];
        }
        return peopleArray;
    }

    transformMealData(data) {
        // Base meal data shared by all meals
        const baseMeal = {
            date: data.date,
            time: data.time,
            notes: data.notes || null,
            people_ids: this.getPeopleIds(data.people)
        };

        // Get food source information
        const foodSourceType = data.foodSourceType;
        const mealType = data.mealType || 'cooked';

        // Get the selected food items (recipes, products, or restaurants)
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

        // Create multiple meal objects, one for each selected food item
        const meals = foodItems.map(foodId => {
            const meal = { ...baseMeal };

            if (foodSourceType === 'recipe') {
                meal.food_source = {
                    type: 'recipe',
                    recipe_id: parseInt(foodId),
                    meal_type: mealType
                };
            } else if (foodSourceType === 'product') {
                meal.food_source = {
                    type: 'product',
                    product_id: parseInt(foodId),
                    meal_type: mealType
                };
            } else if (foodSourceType === 'restaurant') {
                meal.food_source = {
                    type: 'restaurant',
                    restaurant_id: parseInt(foodId),
                    meal_type: mealType
                };
            }

            return meal;
        });

        return meals;
    }

    transformEventData(data) {
        return {
            date: data.date,
            activity_id: parseInt(data.activity),
            measure: data.measure || null,
            location: data.location || null,
            notes: data.notes || null,
            people_ids: this.getPeopleIds(data.people)
        };
    }

    transformDrinkData(data) {
        // Base drink data shared by all drinks
        const baseDrink = {
            date: data.date,
            people_ids: this.getPeopleIds(data.people)
        };

        // Get the selected drinks
        const drinkNames = data.drinks || [];
        if (drinkNames.length === 0) {
            throw new Error('Please select at least one drink');
        }

        // Create multiple drink objects, one for each selected drink
        const drinks = drinkNames.map(drinkName => ({
            ...baseDrink,
            name: drinkName
        }));

        return drinks;
    }

    async createEvent(formData) {
        switch (this.currentEventType) {
            case 'meal':
                // Handle multiple meals
                if (Array.isArray(formData)) {
                    // Create multiple meals sequentially
                    const results = [];
                    for (const meal of formData) {
                        const result = await apiClient.createMeal(meal);
                        results.push(result);
                    }
                    return results;
                } else {
                    // Single meal (fallback)
                    return await apiClient.createMeal(formData);
                }
            case 'event':
                return await apiClient.createEvent(formData);
            case 'drink':
                // Handle multiple drinks
                if (Array.isArray(formData)) {
                    // Create multiple drinks sequentially
                    const results = [];
                    for (const drink of formData) {
                        const result = await apiClient.createDrink(drink);
                        results.push(result);
                    }
                    return results;
                } else {
                    // Single drink (fallback)
                    return await apiClient.createDrink(formData);
                }
        }
    }

    async updateEvent(formData) {
        switch (this.currentEventType) {
            case 'meal': {
                const desiredMeals = Array.isArray(formData) ? formData : [formData];
                if (desiredMeals.length === 0) {
                    throw new Error('No meal data to update');
                }
                return await this.reconcileMeals(desiredMeals);
            }
            case 'event':
                return await apiClient.updateEvent(this.currentEventId, formData);
            case 'drink':
                return await apiClient.updateDrink(this.currentEventId, formData);
        }
    }

    /**
     * Key identifying the food item of a meal built by transformMealData.
     */
    desiredMealFoodKey(meal) {
        const source = meal && meal.food_source;
        if (!source) return null;
        if (source.type === 'recipe') return `recipe:${source.recipe_id}`;
        if (source.type === 'product') return `product:${source.product_id}`;
        if (source.type === 'restaurant') return `restaurant:${source.restaurant_id}`;
        return null;
    }

    /**
     * Key identifying the food item of an existing MealDetail.
     */
    existingMealFoodKey(meal) {
        const source = meal && meal.food_source;
        if (!source || !source.details) return null;
        if (source.type === 'recipe' && source.details.recipe) return `recipe:${source.details.recipe.id}`;
        if (source.type === 'product' && source.details.product) return `product:${source.details.product.id}`;
        if (source.type === 'restaurant' && source.details.restaurant) return `restaurant:${source.details.restaurant.id}`;
        return null;
    }

    /**
     * Reconcile the cell's existing meals with the form's desired set:
     * update meals whose food item is unchanged, create newly selected items,
     * and delete items that were removed. This keeps IDs stable for items that
     * stay in the cell and makes multi-item cells editable as one form.
     */
    async reconcileMeals(desiredMeals) {
        const data = this.currentData || {};
        const existing = (data.meals && data.meals.length > 0)
            ? data.meals.filter(Boolean)
            : (data.id ? [data] : []);

        const usedIds = new Set();
        let updated = 0;
        let created = 0;
        let deleted = 0;

        for (const desired of desiredMeals) {
            const key = this.desiredMealFoodKey(desired);
            const match = existing.find(
                (meal) => !usedIds.has(meal.id) && this.existingMealFoodKey(meal) === key
            );

            if (match) {
                usedIds.add(match.id);
                await apiClient.updateMeal(match.id, desired);
                updated++;
            } else {
                await apiClient.createMeal(desired);
                created++;
            }
        }

        for (const meal of existing) {
            if (!usedIds.has(meal.id)) {
                await apiClient.deleteMeal(meal.id);
                deleted++;
            }
        }

        return {
            message: `Updated ${updated}, added ${created}, removed ${deleted}`,
            updated,
            created,
            deleted,
        };
    }

    initializeChoicesSelectors() {
        // Destroy existing Choices instance if it exists
        if (this.peopleChoices) {
            this.peopleChoices.destroy();
            this.peopleChoices = null;
        }

        // Initialize people selector (multi-select with search)
        const peopleSelect = this.modalBody.querySelector('select[name="people"]');
        if (peopleSelect) {
            this.peopleChoices = new Choices(peopleSelect, {
                removeItemButton: true,
                searchEnabled: true,
                searchPlaceholderValue: 'Search people...',
                placeholderValue: 'Choose people',
                noResultsText: 'No people found',
                itemSelectText: '',
            });
        }

        // Initialize food source choices if they exist
        this.initializeFoodSourceChoices();
    }

    initializeFoodSourceChoices() {
        // Destroy existing food source choice instance
        if (this.foodSourceChoices) {
            this.foodSourceChoices.destroy();
            this.foodSourceChoices = null;
        }

        // Find any food source select element (recipes, products, or restaurants)
        const foodSourceSelect = this.modalBody.querySelector('select[name="recipes"], select[name="products"], select[name="restaurants"]');
        if (foodSourceSelect) {
            this.foodSourceChoices = new Choices(foodSourceSelect, {
                removeItemButton: true,
                searchEnabled: true,
                searchPlaceholderValue: 'Search...',
                placeholderValue: 'Choose items',
                noResultsText: 'No items found',
                itemSelectText: '',
            });
        }
    }

    initializeEventChoicesSelectors() {
        // Destroy existing Choices instances if they exist
        if (this.peopleChoices) {
            this.peopleChoices.destroy();
            this.peopleChoices = null;
        }
        if (this.activityChoices) {
            this.activityChoices.destroy();
            this.activityChoices = null;
        }

        // Initialize people selector (multi-select with search)
        const peopleSelect = this.modalBody.querySelector('select[name="people"]');
        if (peopleSelect) {
            this.peopleChoices = new Choices(peopleSelect, {
                removeItemButton: true,
                searchEnabled: true,
                searchPlaceholderValue: 'Search people...',
                placeholderValue: 'Choose people',
                noResultsText: 'No people found',
                itemSelectText: '',
            });
        }

        // Initialize activity selector (single-select with search)
        const activitySelect = this.modalBody.querySelector('select[name="activity"]');
        if (activitySelect) {
            this.activityChoices = new Choices(activitySelect, {
                searchEnabled: true,
                searchPlaceholderValue: 'Search activities...',
                placeholderValue: 'Choose an activity',
                noResultsText: 'No activities found',
                itemSelectText: '',
            });
        }
    }

    initializeDrinkChoicesSelectors() {
        // Destroy existing Choices instances if they exist
        if (this.peopleChoices) {
            this.peopleChoices.destroy();
            this.peopleChoices = null;
        }
        if (this.drinkChoices) {
            this.drinkChoices.destroy();
            this.drinkChoices = null;
        }

        // Initialize people selector (multi-select with search)
        const peopleSelect = this.modalBody.querySelector('select[name="people"]');
        if (peopleSelect) {
            this.peopleChoices = new Choices(peopleSelect, {
                removeItemButton: true,
                searchEnabled: true,
                searchPlaceholderValue: 'Search people...',
                placeholderValue: 'Choose people',
                noResultsText: 'No people found',
                itemSelectText: '',
            });
        }

        // Initialize drinks selector (multi-select with search)
        const drinkSelect = this.modalBody.querySelector('select[name="drinks"]');
        if (drinkSelect) {
            this.drinkChoices = new Choices(drinkSelect, {
                removeItemButton: true,
                searchEnabled: true,
                searchPlaceholderValue: 'Search drinks...',
                placeholderValue: 'Choose drinks',
                noResultsText: 'No drinks found',
                itemSelectText: '',
            });
        }
    }

    closeModal() {
        // Destroy Choices instances when closing modal
        if (this.peopleChoices) {
            this.peopleChoices.destroy();
            this.peopleChoices = null;
        }
        if (this.foodSourceChoices) {
            this.foodSourceChoices.destroy();
            this.foodSourceChoices = null;
        }
        if (this.activityChoices) {
            this.activityChoices.destroy();
            this.activityChoices = null;
        }
        if (this.drinkChoices) {
            this.drinkChoices.destroy();
            this.drinkChoices = null;
        }

        this.modal.style.display = 'none';
        this.currentEventId = null;
        this.currentEventIds = null;
        this.currentEventType = null;
        this.currentData = null;
    }

    extractEventInfo(formData) {
        // Extract relevant information from form data to pre-fill the "Save as" form
        if (this.currentEventType === 'meal') {
            const mealData = Array.isArray(formData) ? formData[0] : formData;
            return {
                time: mealData.time,
                foodSource: mealData.food_source?.type || 'recipe',
                people: mealData.people_ids || []
            };
        } else if (this.currentEventType === 'event') {
            return {
                activity: formData.activity_id,
                people: formData.people_ids || []
            };
        } else if (this.currentEventType === 'drink') {
            const drinkData = Array.isArray(formData) ? formData[0] : formData;
            return {
                drink: drinkData.name,
                people: drinkData.people_ids || []
            };
        }
        return {};
    }

  getPeopleFromIds(peopleIds) {
        if (!peopleIds || !Array.isArray(peopleIds) || peopleIds.length === 0) {
            return [];
        }
        return peopleIds.map(id => this.enumData.people.find(p => p.id === id)).filter(Boolean);
    }

  getActivityFromId(activityId) {
        if (!activityId) {
            return null;
        }
        return this.enumData.activities.find(a => a.id === activityId);
    }

    capitalize(str) {
        return str.charAt(0).toUpperCase() + str.slice(1);
    }
}

// Initialize DetailForms globally
window.detailForms = new DetailForms();