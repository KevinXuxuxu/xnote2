/**
 * Main Spreadsheet Component using Handsontable
 */

/**
 * What the toolbar "#" button hides: the day note, the six meal columns and
 * drinks — everything that is not Date, Day or an Event column, so the table
 * shifts left to show only the activities.
 *
 * `hiddenColumns` takes *visual* column indexes, and a hidden column keeps its
 * visual index, so these numbers are the same `col` numbers the double-click and
 * context-menu code compares against. The day-note column was added at index 2
 * without joining this list, which left it on screen when "#" was used.
 */
const DAILY_HIDDEN_COLUMNS = [2, 3, 4, 5, 6, 7, 8, 9];

class EventSpreadsheet {
    constructor(containerId) {
        this.containerId = containerId;
        this.hotInstance = null;
        this.data = [];
        this.filteredData = [];

        // Initialize filters from URL parameters if available
        const urlParams = new URLSearchParams(window.location.search);
        this.currentFilters = {
            startDate: urlParams.get('startDate') || null,
            endDate: urlParams.get('endDate') || null,
            searchText: urlParams.get('searchText') || '',
            activityType: urlParams.get('activityType') || ''
        };

        // Track column visibility state
        this.mealsAndDrinksHidden = false;

        this.initializeSpreadsheet();
    }

    initializeSpreadsheet() {
        const container = document.getElementById(this.containerId);

        const config = {
            data: [],
            licenseKey: 'non-commercial-and-evaluation',
            height: window.innerHeight - 210,
            width: '100%',
            colHeaders: [
                'Date',
                'Day',
                'Notes',
                'Breakfast 1',
                'Breakfast 2',
                'Lunch 1',
                'Lunch 2',
                'Dinner 1',
                'Dinner 2',
                'Drinks',
                'Event 1',
                'Event 2',
                'Event 3',
                'Event 4',
                'Event 5',
                'Event 6',
                'Event 7',
                'Event 8',
                'Event 9',
                'Event 10'
            ],
            columns: [
                {
                    data: 'date',
                    type: 'date',
                    dateFormat: 'YYYY-MM-DD',
                    readOnly: true,
                    width: 105,
                    renderer: this.dateRenderer.bind(this)
                },
                {
                    data: 'day_of_week',
                    type: 'text',
                    readOnly: true,
                    width: 45,
                    renderer: this.dayRenderer.bind(this)
                },
                {
                    data: 'note',
                    type: 'text',
                    readOnly: true,
                    width: 180,
                    renderer: this.noteRenderer.bind(this)
                },
                {
                    data: 'breakfast.0',
                    type: 'text',
                    readOnly: true,
                    width: 150,
                    renderer: this.mealRenderer.bind(this)
                },
                {
                    data: 'breakfast.1',
                    type: 'text',
                    readOnly: true,
                    width: 100,
                    renderer: this.mealRenderer.bind(this)
                },
                {
                    data: 'lunch.0',
                    type: 'text',
                    readOnly: true,
                    width: 200,
                    renderer: this.mealRenderer.bind(this)
                },
                {
                    data: 'lunch.1',
                    type: 'text',
                    readOnly: true,
                    width: 100,
                    renderer: this.mealRenderer.bind(this)
                },
                {
                    data: 'dinner.0',
                    type: 'text',
                    readOnly: true,
                    width: 200,
                    renderer: this.mealRenderer.bind(this)
                },
                {
                    data: 'dinner.1',
                    type: 'text',
                    readOnly: true,
                    width: 100,
                    renderer: this.mealRenderer.bind(this)
                },
                {
                    data: 'drinks',
                    type: 'text',
                    readOnly: true,
                    width: 110,
                    renderer: this.drinkRenderer.bind(this)
                },
                ...Array.from({ length: 10 }, (_, i) => ({
                    data: `events.${i}`,
                    type: 'text',
                    readOnly: true,
                    width: 200,
                    renderer: this.eventRenderer.bind(this)
                }))
            ],
            rowHeaders: false,
            // Keep header sorting/filtering off. Renderers, the context menu, delete
            // and double-click all read `this.filteredData[row]`, where `row` is
            // Handsontable's *visual* row: sorting reorders the view but not that
            // array, so "Delete Event" would delete another day's event and a
            // double-click would open the wrong editor. This view is a read-only,
            // date-ordered report with its own toolbar filters. The manage pages do
            // keep sorting — they read the displayed row via getDataAtRow().
            columnSorting: false,
            filters: false,
            dropdownMenu: false,
            hiddenColumns: {
                copyPasteEnabled: true,
                indicators: true,
                columns: []
            },
            contextMenu: {
                items: {
                    'details': {
                        name: 'View/Edit Details',
                        callback: (key, selection) => {
                            const row = selection[0].start.row;
                            this.openDetails(row);
                        }
                    },
                    'sp1': '---------',
                    'delete_event': {
                        name: 'Delete Event',
                        hidden: () => {
                            const selection = this.hotInstance.getSelected();
                            if (!selection || !selection[0]) return true;

                            const row = selection[0][0];
                            const col = selection[0][1];

                            // Hide if not an event cell (columns 10-19)
                            if (col < 10 || col > 19) return true;

                            const rowData = this.filteredData[row];
                            const eventIndex = col - 10;

                            // Hide if no event in this cell
                            return !(rowData && rowData.events && rowData.events[eventIndex] && rowData.events[eventIndex].id);
                        },
                        callback: (key, selection) => {
                            const row = selection[0].start.row;
                            const col = selection[0].start.col;
                            this.deleteEvent(row, col);
                        }
                    },
                    'sp2': '---------',
                    'delete_meal': {
                        name: 'Delete Meal',
                        hidden: () => {
                            const selection = this.hotInstance.getSelected();
                            if (!selection || !selection[0]) return true;

                            const row = selection[0][0];
                            const col = selection[0][1];

                            // Hide if not a meal cell (columns 3-8: breakfast.0, breakfast.1, lunch.0, lunch.1, dinner.0, dinner.1)
                            if (col < 3 || col > 8) return true;

                            const rowData = this.filteredData[row];

                            // Determine meal time and index
                            let mealTime, mealIndex;
                            if (col === 3 || col === 4) {
                                mealTime = 'breakfast';
                                mealIndex = col - 3;
                            } else if (col === 5 || col === 6) {
                                mealTime = 'lunch';
                                mealIndex = col - 5;
                            } else {
                                mealTime = 'dinner';
                                mealIndex = col - 7;
                            }

                            // Hide if no meal in this cell
                            return !(rowData && rowData[mealTime] && rowData[mealTime][mealIndex] &&
                                rowData[mealTime][mealIndex].ids && rowData[mealTime][mealIndex].ids.length > 0);
                        },
                        callback: (key, selection) => {
                            const row = selection[0].start.row;
                            const col = selection[0].start.col;
                            this.deleteMeal(row, col);
                        }
                    }
                }
            },
            afterChange: this.onCellChange.bind(this),
            afterRemoveRow: this.onRowRemove.bind(this),
            beforeCreateRow: this.onRowCreate.bind(this),
            afterOnCellMouseUp: this.onCellMouseUp.bind(this)
        };

        this.hotInstance = new Handsontable(container, config);
        this.loadData();
    }

    /**
     * Custom renderer for date cells with today/weekend highlighting
     */
    dateRenderer(instance, td, row, col, prop, value, cellProperties) {
        Handsontable.renderers.DateRenderer.apply(this, arguments);

        if (!value) return;

        const date = new Date(value);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        date.setHours(0, 0, 0, 0);

        // Clear existing classes
        td.className = td.className || '';
        td.className = td.className.replace(/date-(today|weekend)/g, '');

        // Check if it's today
        if (date.getTime() === today.getTime()) {
            td.className += ' date-today';
        }
        // Check if it's weekend
        else {
            const dayOfWeek = date.getDay();
            if (dayOfWeek === 6) { // Sunday
                td.className += ' date-sunday';
            } else if (dayOfWeek === 5) { // Saturday
                td.className += ' date-saturday';
            }
        }
    }

    /**
     * Custom renderer for day cells with weekend highlighting
     */
    dayRenderer(instance, td, row, col, prop, value, cellProperties) {
        Handsontable.renderers.TextRenderer.apply(this, arguments);

        // Clear existing classes
        td.className = td.className || '';
        td.className = td.className.replace(/day-(today|weekend)/g, '');

        // Get the corresponding date from the same row
        const rowData = this.filteredData[row];
        if (!rowData || !rowData.date) return;

        const date = new Date(rowData.date);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        date.setHours(0, 0, 0, 0);

        // Check if it's today
        if (date.getTime() === today.getTime()) {
            td.className += ' day-today';
        }
        // Check if it's weekend
        else {
            const dayOfWeek = date.getDay();
            if (dayOfWeek === 6) { // Sunday
                td.className += ' day-sunday';
            } else if (dayOfWeek === 5) { // Saturday
                td.className += ' day-saturday';
            }
        }
    }

    /**
     * Custom renderer for the day-note cell: truncated text with the full note
     * as a tooltip, and a subtle highlight when a note exists.
     */
    noteRenderer(instance, td, row, col, prop, value, cellProperties) {
        Handsontable.renderers.TextRenderer.apply(this, arguments);

        td.className = td.className || '';
        td.className = td.className.replace(/\bday-note\b/, '');

        const preview = window.dayNoteLogic.notePreview(value);
        td.textContent = preview;
        td.title = typeof value === 'string' ? value : '';
        if (preview) {
            td.className += ' day-note';
        }
    }

    /**
     * Custom renderer for meal cells with meal type coloring
     */
    mealRenderer(instance, td, row, col, prop, value, cellProperties) {
        Handsontable.renderers.TextRenderer.apply(this, arguments);

        // Clear existing meal type classes
        td.className = td.className || '';
        td.className = td.className.replace(/meal-type-\w+/g, '');

        // Get the meal data from the row
        const rowData = this.filteredData[row];
        if (!rowData) return;

        // Extract meal time and index from prop (e.g., "breakfast.0")
        const [mealTime, indexStr] = prop.split('.');
        const index = parseInt(indexStr);

        if (rowData[mealTime] && rowData[mealTime][index]) {
            const mealItem = rowData[mealTime][index];

            td.textContent = this.getMealDisplayText(mealItem);

            // Add CSS class based on meal type
            if (mealItem.type) {
                td.className += ` meal-type-${mealItem.type}`;
            }
        } else {
            td.textContent = '';
        }
    }


    /**
     * Custom renderer for drink cells
     */
    drinkRenderer(instance, td, row, col, prop, value, cellProperties) {
        Handsontable.renderers.TextRenderer.apply(this, arguments);

        td.className = td.className || '';
        td.className = td.className.replace(/event-type-\w+/g, '');

        if (value && Array.isArray(value) && value.length > 0) {
            td.textContent = value
                .map((drink) => (typeof drink === 'string' ? drink : (drink && drink.text) || ''))
                .filter(Boolean)
                .join(', ');
            td.className += ' event-type-drink';
        }
    }

    /**
     * Custom renderer for event cells with activity type coloring
     */
    eventRenderer(instance, td, row, col, prop, value, cellProperties) {
        Handsontable.renderers.TextRenderer.apply(this, arguments);

        // Clear existing activity type classes
        td.className = td.className || '';
        td.className = td.className.replace(/activity-type-\w+/g, '');
        td.className = td.className.replace(/event-type-\w+/g, '');

        // Get the event data from the row
        const rowData = this.filteredData[row];
        if (!rowData) return;

        // Extract event index from prop (e.g., "events.0")
        const [, indexStr] = prop.split('.');
        const index = parseInt(indexStr);

        if (rowData.events && rowData.events[index]) {
            const eventItem = rowData.events[index];

            // Display the text
            td.textContent = eventItem.text || '';

            // Add CSS class based on activity type
            if (eventItem.type) {
                // Normalize activity type for CSS class (replace spaces with hyphens)
                const normalizedType = eventItem.type.replace(/\s+/g, '-');
                td.className += ` activity-type-${normalizedType}`;
            }
        } else {
            td.textContent = '';
        }
    }

    /**
     * Load data from API and populate spreadsheet
     */
    async loadData() {
        try {
            this.showLoading(true);

            // Get date range from filters or use defaults
            const startDate = this.currentFilters.startDate || this.getDefaultStartDate();
            const endDate = this.currentFilters.endDate || this.getDefaultEndDate();

            const dailySummaries = await apiClient.getDailySummary(startDate, endDate);

            // Post-process data to merge meals with same criteria
            this.data = this.postProcessMealMerging(dailySummaries);
            this.applyFilters();

            // The calendar loads its own per-month data; refetch its visible range
            // so edits/saves and refreshes are reflected there too (no-op if the
            // calendar has never been opened).
            if (window.calendarView) {
                window.calendarView.refresh();
            }

            this.showLoading(false);
        } catch (error) {
            console.error('Failed to load data:', error);
            this.showError('Failed to load data from server');
            this.showLoading(false);
        }
    }

    getDefaultStartDate() {
        return window.dateUtils.getDaysAgoLocal(30);
    }

    getDefaultEndDate() {
        return window.dateUtils.getTodayLocal();
    }

    /**
     * Post-process daily summaries to merge meals with same criteria.
     * Logic lives in `meal-logic.js` so it can be unit tested.
     */
    postProcessMealMerging(dailySummaries) {
        return window.mealLogic.postProcessMealMerging(dailySummaries);
    }
    /**
     * Apply current filters to data
     */
    applyFilters() {
        // Date range filtering is handled by the backend API
        // Apply client-side text search filtering
        this.filteredData = [...this.data];

        if (this.currentFilters.searchText && this.currentFilters.searchText.trim()) {
            const searchTerm = this.currentFilters.searchText.toLowerCase().trim();
            this.filteredData = this.filteredData.filter(row => this.rowMatchesSearch(row, searchTerm));
        }

        // Keep a day-row only if it has an event of the selected activity type.
        if (this.currentFilters.activityType && this.currentFilters.activityType.trim()) {
            const activityType = this.currentFilters.activityType.trim();
            this.filteredData = this.filteredData.filter(row => this.rowMatchesActivityType(row, activityType));
        }

        this.hotInstance.loadData(this.filteredData);

        // Keep the calendar view's keyword/activity-type filtering in sync. The
        // calendar loads its own per-month data (ignoring the date range), so it
        // only needs a nudge to re-apply filters, not the table's data set.
        if (window.calendarView) {
            window.calendarView.update();
        }

        // Reapply column hiding if columns were previously hidden
        if (this.mealsAndDrinksHidden) {
            // Add small delay to ensure Handsontable is fully rendered
            setTimeout(() => {
                this.reapplyColumnHiding();
            }, 0);
        }
    }

    /**
     * Check if a row matches the search term by checking all displayable content
     */
    rowMatchesSearch(row, searchTerm) {
        // Check date and day
        if (row.date && row.date.toLowerCase().includes(searchTerm)) return true;
        if (row.day_of_week && row.day_of_week.toLowerCase().includes(searchTerm)) return true;

        // Check day note
        if (row.note && row.note.toLowerCase().includes(searchTerm)) return true;

        // Check meals (breakfast, lunch, dinner)
        for (const mealTime of ['breakfast', 'lunch', 'dinner']) {
            if (row[mealTime] && Array.isArray(row[mealTime])) {
                for (const meal of row[mealTime]) {
                    const displayText = this.getMealDisplayText(meal).toLowerCase();
                    if (displayText.includes(searchTerm)) return true;
                }
            }
        }

        // Check drinks
        if (row.drinks && Array.isArray(row.drinks)) {
            for (const drink of row.drinks) {
                const text = typeof drink === 'string' ? drink : (drink && drink.text);
                if (text && text.toLowerCase().includes(searchTerm)) return true;
            }
        }

        // Check events
        if (row.events && Array.isArray(row.events)) {
            for (const event of row.events) {
                if (event.text && event.text.toLowerCase().includes(searchTerm)) return true;
            }
        }

        return false;
    }

    /**
     * Check if a row has at least one event matching the given activity type
     */
    rowMatchesActivityType(row, activityType) {
        if (!row.events || !Array.isArray(row.events)) return false;
        const target = activityType.toLowerCase();
        return row.events.some(ev => ev && ev.type && ev.type.toLowerCase() === target);
    }

    /**
     * Get display text for a meal. Delegates to `meal-logic.js`.
     */
    getMealDisplayText(meal) {
        return window.mealLogic.getMealDisplayText(meal);
    }

    /**
     * Set filters and refresh data
     */
    setFilters(filters) {
        const oldFilters = { ...this.currentFilters };
        this.currentFilters = { ...this.currentFilters, ...filters };

        // If date filters changed, reload data from API
        if (filters.startDate !== undefined || filters.endDate !== undefined) {
            this.loadData();
        } else {
            // Otherwise just apply client-side filters
            this.applyFilters();
        }
    }

    /**
     * Handle cell changes (disabled for daily view)
     */
    async onCellChange(changes, source) {
        // Daily view is read-only - no cell changes allowed
        return;
    }

    /**
     * Handle row removal (disabled for daily view)
     */
    async onRowRemove(index, amount, physicalRows) {
        // Daily view is read-only - no row removal allowed
        return;
    }

    /**
     * Handle row creation (disabled for daily view)
     */
    onRowCreate(index, amount) {
        // Daily view is read-only - no row creation allowed
        return;
    }

    /**
     * Delete an event from the selected cell
     */
    async deleteEvent(row, col) {
        const rowData = this.filteredData[row];
        const eventIndex = col - 10; // Convert column to event index

        if (!rowData || !rowData.events || !rowData.events[eventIndex]) {
            this.showError('No event found in this cell');
            return;
        }

        const event = rowData.events[eventIndex];
        if (!event.id) {
            this.showError('Cannot delete event: no ID found');
            return;
        }

        // Show confirmation dialog
        const eventText = event.text || 'this event';
        const confirmed = confirm(`Are you sure you want to delete "${eventText}"?`);

        if (!confirmed) {
            return;
        }

        try {
            this.showLoading(true);

            // Delete event via API
            await apiClient.deleteEvent(event.id);

            // Refresh data to reflect the changes
            await this.loadData();

            this.showLoading(false);

            // Show success message
            window.utils.showToast(`Event "${eventText}" deleted successfully`, 'success');

        } catch (error) {
            console.error('Failed to delete event:', error);
            this.showError(`Failed to delete event: ${error.message}`);
            this.showLoading(false);
        }
    }

    /**
     * Delete meals from the selected cell
     */
    async deleteMeal(row, col) {
        const rowData = this.filteredData[row];

        // Determine meal time and index
        let mealTime, mealIndex;
        if (col === 3 || col === 4) {
            mealTime = 'breakfast';
            mealIndex = col - 3;
        } else if (col === 5 || col === 6) {
            mealTime = 'lunch';
            mealIndex = col - 5;
        } else if (col === 7 || col === 8) {
            mealTime = 'dinner';
            mealIndex = col - 7;
        } else {
            this.showError('Invalid meal cell');
            return;
        }

        if (!rowData || !rowData[mealTime] || !rowData[mealTime][mealIndex]) {
            this.showError('No meal found in this cell');
            return;
        }

        const meal = rowData[mealTime][mealIndex];
        if (!meal.ids || meal.ids.length === 0) {
            this.showError('Cannot delete meal: no IDs found');
            return;
        }

        // Show confirmation dialog with count
        const mealText = meal.name || 'this meal';
        const mealCount = meal.ids.length;
        const pluralText = mealCount === 1 ? 'meal' : 'meals';
        const confirmed = confirm(`Are you sure you want to delete ${mealCount} ${pluralText} in "${mealText}"?`);

        if (!confirmed) {
            return;
        }

        try {
            this.showLoading(true);

            // Check if batch delete method is available
            if (typeof apiClient.deleteMealsBatch === 'function') {
                // Delete meals via batch API
                await apiClient.deleteMealsBatch(meal.ids);
            } else {
                console.warn('Batch delete not available, falling back to individual deletes');
                // Fallback: delete meals individually
                for (const mealId of meal.ids) {
                    await apiClient.deleteMeal(mealId);
                }
            }

            // Refresh data to reflect the changes
            await this.loadData();

            this.showLoading(false);

            // Show success message
            window.utils.showToast(`${mealCount} ${pluralText} deleted successfully`, 'success');

        } catch (error) {
            console.error('Failed to delete meals:', error);
            this.showError(`Failed to delete meals: ${error.message}`);
            this.showLoading(false);
        }
    }

    /**
     * Open details modal for a row (redirects to daily detail view)
     */
    openDetails(row) {
        const rowData = this.filteredData[row];
        if (!rowData) return;

        // For daily view, we could open a day-specific detail modal
        // For now, just show the date-specific events
        alert(`View details for ${rowData.date} - ${rowData.day_of_week}`);
        // TODO: Implement daily detail view modal
    }

    /**
     * Open the note editor for a day. `current` is the note stored for that
     * day ('' when none); when unknown (e.g. opened from the calendar for a
     * day outside the table's data range) it is fetched from the API.
     */
    async openNoteEditorForDate(date, current) {
        if (!date) return;

        let note = current;
        if (note === undefined || note === null) {
            try {
                note = (await apiClient.getDayNote(date)).note || '';
            } catch (error) {
                if (String(error.message).includes('404')) {
                    note = '';
                } else {
                    console.error('Failed to load day note:', error);
                    this.showError('Failed to load day note');
                    return;
                }
            }
        }

        const modal = document.getElementById('noteModal');
        if (!modal) {
            this.showError('Note editor is not available');
            return;
        }

        this._noteEditDate = date;
        this._noteEditCurrent = note;

        const label = document.getElementById('noteModalDate');
        if (label) {
            const day = (this.filteredData || []).find((row) => row.date === date);
            label.textContent = day && day.day_of_week ? `${date} (${day.day_of_week})` : date;
        }

        const textarea = document.getElementById('noteTextarea');
        if (textarea) {
            textarea.value = note;
            textarea.focus();
        }

        modal.style.display = 'block';
    }

    /**
     * Close the day-note editor modal.
     */
    closeNoteEditor() {
        const modal = document.getElementById('noteModal');
        if (modal) {
            modal.style.display = 'none';
        }
        this._noteEditDate = null;
        this._noteEditCurrent = '';
    }

    /**
     * Save the note from the editor. The action (no-op / save / delete) is
     * decided by `dayNoteLogic.planNoteChange`; deleting asks for confirmation.
     */
    async saveNote() {
        const date = this._noteEditDate;
        if (!date) return;

        const textarea = document.getElementById('noteTextarea');
        const next = textarea ? textarea.value : '';
        const plan = window.dayNoteLogic.planNoteChange(this._noteEditCurrent, next);

        if (plan.action === 'noop') {
            this.closeNoteEditor();
            return;
        }

        if (plan.action === 'delete') {
            const confirmed = confirm('Clear the note for this day?');
            if (!confirmed) return;
        }

        try {
            this.showLoading(true);
            if (plan.action === 'save') {
                await apiClient.saveDayNote(date, plan.note);
                window.utils.showToast('Day note saved', 'success');
            } else {
                await apiClient.deleteDayNote(date);
                window.utils.showToast('Day note cleared', 'success');
            }
            this.closeNoteEditor();
            await this.loadData();
            this.showLoading(false);
        } catch (error) {
            console.error('Failed to save day note:', error);
            this.showError(`Failed to save day note: ${error.message}`);
            this.showLoading(false);
        }
    }

    /**
     * Clear button: confirm, then delete the stored note for the day.
     */
    async clearNote() {
        const date = this._noteEditDate;
        if (!date) return;

        if (window.dayNoteLogic.normalizeNote(this._noteEditCurrent) === '') {
            this.closeNoteEditor();
            return;
        }

        const confirmed = confirm('Clear the note for this day?');
        if (!confirmed) return;

        try {
            this.showLoading(true);
            await apiClient.deleteDayNote(date);
            this.closeNoteEditor();
            await this.loadData();
            window.utils.showToast('Day note cleared', 'success');
            this.showLoading(false);
        } catch (error) {
            console.error('Failed to clear day note:', error);
            this.showError(`Failed to clear day note: ${error.message}`);
            this.showLoading(false);
        }
    }

    /**
     * Refresh spreadsheet data
     */
    async refresh() {
        await this.loadData();
    }

    /**
     * Refresh spreadsheet data and select newly added cell (meal, event, or drink)
     */
    async refreshAndSelectNewCell(newEventInfo) {
        await this.loadData();

        // Find and select the newly added cell based on type
        if (newEventInfo) {
            if (newEventInfo.type === 'meal') {
                this.selectNewMealCell(newEventInfo.date, newEventInfo.time);
            } else if (newEventInfo.type === 'event') {
                this.selectNewEventCell(newEventInfo.date);
            } else if (newEventInfo.type === 'drink') {
                this.selectNewDrinkCell(newEventInfo.date);
            }
        }
    }

    /**
     * Refresh spreadsheet data and select newly added meal cell
     * @deprecated Use refreshAndSelectNewCell instead
     */
    async refreshAndSelectNewMeal(newEventInfo) {
        return this.refreshAndSelectNewCell(newEventInfo);
    }

    /**
     * Select the cell for newly added meal
     */
    selectNewMealCell(date, mealTime) {
        if (!this.hotInstance || !this.filteredData) return;

        // Find the row with the matching date
        const targetRow = this.filteredData.findIndex(row => row.date === date);
        if (targetRow === -1) return;

        // Determine the column based on meal time
        // Columns: breakfast.0 (3), breakfast.1 (4), lunch.0 (5), lunch.1 (6), dinner.0 (7), dinner.1 (8)
        const mealTimeToColumns = {
            'breakfast': [3, 4], // breakfast.0, breakfast.1
            'lunch': [5, 6],     // lunch.0, lunch.1
            'dinner': [7, 8]     // dinner.0, dinner.1
        };

        const possibleColumns = mealTimeToColumns[mealTime];
        if (!possibleColumns) return;

        const rowData = this.filteredData[targetRow];
        if (!rowData || !rowData[mealTime]) return;

        // Find the first available column for this meal time that has content
        // We want to select the last added meal, so we look for the rightmost non-empty cell
        let targetColumn = null;
        for (let i = possibleColumns.length - 1; i >= 0; i--) {
            const col = possibleColumns[i];
            const mealIndex = col - possibleColumns[0];

            if (rowData[mealTime][mealIndex] &&
                rowData[mealTime][mealIndex].name &&
                rowData[mealTime][mealIndex].name.trim() !== '') {
                targetColumn = col;
                break;
            }
        }

        // If no meal found in the expected position, select the first column for this meal time
        if (targetColumn === null) {
            targetColumn = possibleColumns[0];
        }

        // Use setTimeout to ensure the table is fully rendered before selecting
        setTimeout(() => {
            if (this.hotInstance && targetRow >= 0 && targetColumn >= 0) {
                try {
                    this.hotInstance.selectCell(targetRow, targetColumn);

                    // Only scroll if the cell is not currently visible
                    const viewport = this.hotInstance.view.wt.wtTable.getViewport();
                    const isRowVisible = targetRow >= viewport.TB && targetRow <= viewport.BB;
                    const isColVisible = targetColumn >= viewport.TL && targetColumn <= viewport.TR;

                    if (!isRowVisible || !isColVisible) {
                        this.hotInstance.scrollViewportTo(targetRow, targetColumn);
                    }

                    console.log(`Selected cell: row ${targetRow}, column ${targetColumn} for ${mealTime} meal on ${date}`);
                } catch (error) {
                    console.warn('Failed to select cell:', error);
                }
            }
        }, 100);
    }

    /**
     * Select the cell for newly added event
     */
    selectNewEventCell(date) {
        if (!this.hotInstance || !this.filteredData) return;

        // Find the row with the matching date
        const targetRow = this.filteredData.findIndex(row => row.date === date);
        if (targetRow === -1) return;

        // Event columns start at column 10 and go to column 19 (Event 1 to Event 10)
        const eventColumns = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19];

        const rowData = this.filteredData[targetRow];
        if (!rowData || !rowData.events) return;

        // Find the rightmost event column that has content
        let targetColumn = null;
        for (let i = eventColumns.length - 1; i >= 0; i--) {
            const col = eventColumns[i];
            const eventIndex = col - 10; // Convert to event array index

            if (rowData.events[eventIndex] &&
                rowData.events[eventIndex].text &&
                rowData.events[eventIndex].text.trim() !== '') {
                targetColumn = col;
                break;
            }
        }

        // If no event found, select the first event column
        if (targetColumn === null) {
            targetColumn = eventColumns[0];
        }

        // Use setTimeout to ensure the table is fully rendered before selecting
        setTimeout(() => {
            if (this.hotInstance && targetRow >= 0 && targetColumn >= 0) {
                try {
                    this.hotInstance.selectCell(targetRow, targetColumn);

                    // Only scroll if the cell is not currently visible
                    const viewport = this.hotInstance.view.wt.wtTable.getViewport();
                    const isRowVisible = targetRow >= viewport.TB && targetRow <= viewport.BB;
                    const isColVisible = targetColumn >= viewport.TL && targetColumn <= viewport.TR;

                    if (!isRowVisible || !isColVisible) {
                        this.hotInstance.scrollViewportTo(targetRow, targetColumn);
                    }

                    console.log(`Selected cell: row ${targetRow}, column ${targetColumn} for event on ${date}`);
                } catch (error) {
                    console.warn('Failed to select event cell:', error);
                }
            }
        }, 100);
    }

    /**
     * Select the cell for newly added drink
     */
    selectNewDrinkCell(date) {
        if (!this.hotInstance || !this.filteredData) return;

        // Find the row with the matching date
        const targetRow = this.filteredData.findIndex(row => row.date === date);
        if (targetRow === -1) return;

        // Drinks column is at index 9
        const targetColumn = 9;

        // Use setTimeout to ensure the table is fully rendered before selecting
        setTimeout(() => {
            if (this.hotInstance && targetRow >= 0 && targetColumn >= 0) {
                try {
                    this.hotInstance.selectCell(targetRow, targetColumn);

                    // Only scroll if the cell is not currently visible
                    const viewport = this.hotInstance.view.wt.wtTable.getViewport();
                    const isRowVisible = targetRow >= viewport.TB && targetRow <= viewport.BB;
                    const isColVisible = targetColumn >= viewport.TL && targetColumn <= viewport.TR;

                    if (!isRowVisible || !isColVisible) {
                        this.hotInstance.scrollViewportTo(targetRow, targetColumn);
                    }

                    console.log(`Selected cell: row ${targetRow}, column ${targetColumn} for drink on ${date}`);
                } catch (error) {
                    console.warn('Failed to select drink cell:', error);
                }
            }
        }, 100);
    }

    /**
     * Reset to default date range and refresh data
     */
    async refreshWithDefaultDates() {
        // Reset filters to default date range but preserve search text
        this.currentFilters = {
            startDate: this.getDefaultStartDate(),
            endDate: this.getDefaultEndDate(),
            searchText: this.currentFilters.searchText || '',
            activityType: this.currentFilters.activityType || ''
        };

        // Update the date input fields in the UI
        document.getElementById('startDate').value = this.currentFilters.startDate;
        document.getElementById('endDate').value = this.currentFilters.endDate;

        // Update URL with new date range
        const updateUrlFilters = window.updateUrlFilters;
        if (typeof updateUrlFilters === 'function') {
            updateUrlFilters(this.currentFilters.startDate, this.currentFilters.endDate, this.currentFilters.searchText);
        }

        // Load data with new date range
        await this.loadData();
    }

    /**
     * Show loading state
     */
    showLoading(show) {
        const overlay = document.getElementById('loadingOverlay');
        if (overlay) {
            overlay.style.display = show ? 'flex' : 'none';
        }
    }

    /**
     * Show error message
     */
    showError(message) {
        // Simple alert for now - could be enhanced with a toast system
        alert(`Error: ${message}`);
    }

    /**
     * Toggle visibility of the note, meal and drink columns
     */
    toggleMealsAndDrinksColumns() {
        if (!this.hotInstance) return;

        // Access the hiddenColumns plugin instance
        const hiddenColumnsPlugin = this.hotInstance.getPlugin('hiddenColumns');

        if (this.mealsAndDrinksHidden) {
            // Show the columns
            hiddenColumnsPlugin.showColumns(DAILY_HIDDEN_COLUMNS);
            this.mealsAndDrinksHidden = false;
        } else {
            // Hide the columns
            hiddenColumnsPlugin.hideColumns(DAILY_HIDDEN_COLUMNS);
            this.mealsAndDrinksHidden = true;
        }

        // Re-render to see the changes
        this.hotInstance.render();
    }

    /**
     * Reapply column hiding after data reload (used internally)
     */
    reapplyColumnHiding() {
        if (!this.hotInstance) return;

        // Access the hiddenColumns plugin instance
        const hiddenColumnsPlugin = this.hotInstance.getPlugin('hiddenColumns');

        // Hide the columns (we know they should be hidden because mealsAndDrinksHidden is true)
        hiddenColumnsPlugin.hideColumns(DAILY_HIDDEN_COLUMNS);

        // Re-render to see the changes
        this.hotInstance.render();
    }

    /**
     * Handle mouse up events for double-click detection
     */
    onCellMouseUp(event, coords) {
        if (!coords) return;

        const row = coords.row;
        const col = coords.col;
        
        // Check if this is a double-click
        const now = Date.now();
        if (this.lastClickInfo && 
            this.lastClickInfo.row === row && 
            this.lastClickInfo.col === col &&
            (now - this.lastClickInfo.time) < 300) {
            
            // Double-click detected
            this.handleCellDoubleClick(row, col);
            this.lastClickInfo = null;
        } else {
            // Single-click - store for potential double-click
            this.lastClickInfo = {
                row: row,
                col: col,
                time: now
            };
        }
    }

    /**
     * Handle double-click on a cell
     */
    handleCellDoubleClick(row, col) {
        const rowData = this.filteredData[row];
        if (!rowData) return;

        // The day-note cell opens the note editor whether empty or filled.
        if (col === 2) {
            this.openNoteEditorForDate(rowData.date, rowData.note || '');
            return;
        }

        // Check if cell is empty
        if (this.isCellEmpty(row, col)) {
            const eventInfo = this.getColumnEventType(col);
            if (eventInfo) {
                // Open the appropriate form with the date pre-filled
                if (window.detailForms) {
                    window.detailForms.openDetails(null, eventInfo.type, rowData.date, eventInfo);
                }
            }
        } else {
            // Cell has content - open for editing
            const eventInfo = this.getColumnEventType(col);
            if (eventInfo) {
                this.openForEditing(row, col, eventInfo);
            }
        }
    }

    /**
     * Check if a cell is empty
     */
    isCellEmpty(row, col) {
        const rowData = this.filteredData[row];
        if (!rowData) return true;

        // Get the cell data based on column
        const colConfig = this.hotInstance.getColHeader(col);
        if (!colConfig) return true;

        // Extract the data property from column configuration
        const column = this.hotInstance.getCellMeta(row, col);
        if (!column || !column.data) return true;

        const prop = column.data;
        
        // Handle nested properties like "breakfast.0" or "events.5"
        const propPath = prop.split('.');
        let cellData = rowData;
        
        for (const pathPart of propPath) {
            if (cellData === null || cellData === undefined) return true;
            cellData = cellData[pathPart];
        }

        // Check if the cell data is empty
        if (cellData === null || cellData === undefined || cellData === '') return true;
        
        // For objects, check if they have meaningful content
        if (typeof cellData === 'object') {
            if (Array.isArray(cellData)) {
                return cellData.length === 0;
            }
            
            // Check for meal/event objects
            if (cellData.ids && Array.isArray(cellData.ids)) {
                return cellData.ids.length === 0;
            }
            
            if (cellData.text && cellData.text.trim() !== '') {
                return false;
            }
            
            if (cellData.name && cellData.name.trim() !== '') {
                return false;
            }
            
            return true;
        }

        // For strings, check if empty after trimming
        if (typeof cellData === 'string') {
            return cellData.trim() === '';
        }

        return false;
    }

    /**
     * Open existing item for editing
     */
    openForEditing(row, col, eventInfo) {
        const rowData = this.filteredData[row];
        if (!rowData || !eventInfo) return;

        // Get the column data property
        const column = this.hotInstance.getCellMeta(row, col);
        if (!column || !column.data) return;

        const prop = column.data;
        
        if (eventInfo.type === 'meal') {
            this.openMealForEditing(row, prop, eventInfo.time);
        } else if (eventInfo.type === 'drink') {
            this.openDrinkForEditing(row);
        } else if (eventInfo.type === 'event') {
            this.openEventForEditing(row, prop);
        }
    }

    /**
     * Open meal for editing
     */
    async openMealForEditing(row, prop, mealTime) {
        const rowData = this.filteredData[row];
        if (!rowData) return;

        // Extract meal index from prop (e.g., "breakfast.0")
        const [, indexStr] = prop.split('.');
        const index = parseInt(indexStr);

        if (rowData[mealTime] && rowData[mealTime][index]) {
            const meal = rowData[mealTime][index];
            if (meal.ids && meal.ids.length > 0) {
                // A cell can group several DB meals (e.g. a cooked meal with
                // multiple recipes). Open them all in a single edit form.
                await this.editMealByIds(meal.ids);
            }
        }
    }

    /**
     * Fetch a single meal's details and open the edit form.
     */
    async editMealById(id) {
        return this.editMealByIds([id]);
    }

    /**
     * Fetch and open one or more meals that belong to the same table cell.
     * The meals are edited together as a single form; on save they are
     * reconciled so added items are created and removed items are deleted.
     * Reused by both the table (cell double-click) and the calendar (event click).
     */
    async editMealByIds(ids) {
        if (!ids || ids.length === 0) return;
        try {
            const mealDetails = await Promise.all(ids.map(id => apiClient.getMealDetails(id)));

            if (window.detailForms) {
                window.detailForms.openMealEditor(mealDetails, ids);
            }
        } catch (error) {
            console.error('Failed to fetch meal details for editing:', error);
            alert('Failed to load meal details for editing. Please try again.');
        }
    }

    /**
     * Open drink for editing
     */
    async openDrinkForEditing(row) {
        const rowData = this.filteredData[row];
        if (!rowData || !rowData.drinks || rowData.drinks.length === 0) return;

        const ids = rowData.drinks
            .map((drink) => drink && drink.id)
            .filter((id) => id !== null && id !== undefined);
        if (ids.length === 0) return;

        await this.editDrinkByIds(ids);
    }

    /**
     * Fetch and open one or more drinks that belong to the same day's cell.
     * Reused by both the table (cell double-click) and the calendar (chip click).
     */
    async editDrinkByIds(ids) {
        if (!ids || ids.length === 0) return;
        try {
            const drinkDetails = await Promise.all(ids.map((id) => apiClient.getDrinkDetails(id)));

            if (window.detailForms) {
                window.detailForms.openDrinkEditor(drinkDetails, ids);
            }
        } catch (error) {
            console.error('Failed to fetch drink details for editing:', error);
            alert('Failed to load drink details for editing. Please try again.');
        }
    }

    /**
     * Open event for editing
     */
    async openEventForEditing(row, prop) {
        const rowData = this.filteredData[row];
        if (!rowData) return;

        // Extract event index from prop (e.g., "events.0")
        const [, indexStr] = prop.split('.');
        const index = parseInt(indexStr);

        if (rowData.events && rowData.events[index]) {
            const event = rowData.events[index];
            if (event.id) {
                await this.editEventById(event.id);
            }
        }
    }

    /**
     * Fetch a single event's details and open the edit form. Reused by both the
     * table (cell double-click) and the calendar (event click).
     */
    async editEventById(id) {
        try {
            // Fetch complete event details for editing
            const eventDetails = await apiClient.getEventDetails(id, 'event');

            if (window.detailForms) {
                // Store the enhanced details temporarily and open the form
                window.detailForms.currentData = eventDetails;
                window.detailForms.currentEventId = id;
                window.detailForms.currentEventType = 'event';
                window.detailForms.modalTitle.textContent = 'Edit Event';
                window.detailForms.renderForm();
                window.detailForms.modal.style.display = 'block';
            }
        } catch (error) {
            console.error('Failed to fetch event details for editing:', error);
            alert('Failed to load event details for editing. Please try again.');
        }
    }

    /**
     * Map column index to event type
     */
    getColumnEventType(col) {
        if (col >= 3 && col <= 4) {
            return { type: 'meal', time: 'breakfast' };
        } else if (col >= 5 && col <= 6) {
            return { type: 'meal', time: 'lunch' };
        } else if (col >= 7 && col <= 8) {
            return { type: 'meal', time: 'dinner' };
        } else if (col === 9) {
            return { type: 'drink' };
        } else if (col >= 10 && col <= 19) {
            return { type: 'event' };
        }
        return null;
    }

    /**
     * Add new event of specified type (opens detail modal)
     */
    addNewRow(eventType) {
        // In daily view, adding new events opens the detail forms
        if (window.detailForms) {
            window.detailForms.openDetails(null, eventType);
        }
    }
}

// Make EventSpreadsheet globally available
window.EventSpreadsheet = EventSpreadsheet;