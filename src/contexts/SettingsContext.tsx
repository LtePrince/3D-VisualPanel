"use client";
import {
  createContext,
  useContext,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { DEFAULT_SETTINGS, SETTINGS_KEY, validateSettings } from "@/lib/config";
import type { Settings } from "@/types/results";
const SettingsContext = createContext<{
  settings: Settings;
  save: (value: Settings) => void;
  ready: boolean;
}>({ settings: DEFAULT_SETTINGS, save: () => {}, ready: false });
const CHANGE_EVENT = "pdse:settings";
function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(CHANGE_EVENT, callback);
  };
}
function snapshot() {
  try {
    return localStorage.getItem(SETTINGS_KEY);
  } catch {
    return null;
  }
}
export function SettingsProvider({
  children,
  serviceUrl,
}: {
  children: ReactNode;
  serviceUrl: string;
}) {
  const stored = useSyncExternalStore(subscribe, snapshot, () => null);
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const settings = useMemo(() => {
    try {
      return stored
        ? validateSettings({
            ...DEFAULT_SETTINGS,
            ...JSON.parse(stored),
            serviceUrl,
          })
        : { ...DEFAULT_SETTINGS, serviceUrl };
    } catch {
      return { ...DEFAULT_SETTINGS, serviceUrl };
    }
  }, [stored, serviceUrl]);
  function save(value: Settings) {
    const valid = validateSettings({ ...value, serviceUrl });
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(valid));
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }
  return (
    <SettingsContext.Provider value={{ settings, save, ready }}>
      {children}
    </SettingsContext.Provider>
  );
}
export const useSettings = () => useContext(SettingsContext);
