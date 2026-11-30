export const VIEW_PREFERENCES_STORAGE_KEY = "ghpr.view";

/** Layout preferences that are not filters: currently just the compact board. */
export interface ViewPreferences {
  compact: boolean;
}

export const defaultViewPreferences: ViewPreferences = {
  compact: false,
};
