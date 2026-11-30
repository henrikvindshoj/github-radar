import { useCallback } from "react";
import { useStringSet } from "./stringSetStore.ts";

const DEFAULT_STORAGE_KEY = "ghpr.collapsedGroups";

export function useCollapsedGroups(storageKey: string = DEFAULT_STORAGE_KEY): {
  collapsed: ReadonlySet<string>;
  isCollapsed: (groupName: string) => boolean;
  toggle: (groupName: string) => void;
} {
  const { values, has, toggle } = useStringSet(storageKey);
  const isCollapsed = useCallback((groupName: string) => has(groupName), [has]);
  return { collapsed: values, isCollapsed, toggle };
}
