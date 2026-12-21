"use client";

import { useState, useSyncExternalStore } from "react";

/** Reset local edits before rendering children when their source changes. */
export function useKeyedState<T>(key: unknown, initial: T) {
  const [previous, setPrevious] = useState(() => key);
  const [value, setValue] = useState<T>(() => initial);
  if (!Object.is(previous, key)) {
    setPrevious(() => key);
    setValue(() => initial);
    return [initial, setValue] as const;
  }
  return [value, setValue] as const;
}

const subscribe = () => () => {};
export function useMounted() {
  return useSyncExternalStore(subscribe, () => true, () => false);
}

function subscribeStorage(refresh: () => void) {
  window.addEventListener("storage", refresh);
  return () => window.removeEventListener("storage", refresh);
}

export function useStoredValue(storage: "localStorage" | "sessionStorage", key?: string) {
  return useSyncExternalStore(subscribeStorage, () => {
    try {
      return key ? window[storage].getItem(key) : null;
    } catch {
      return null;
    }
  }, () => null);
}
