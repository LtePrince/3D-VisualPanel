"use client";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useSettings } from "@/contexts/SettingsContext";
import { inspectResource, listResources } from "@/lib/api/client";
import { watchJobEvents } from "@/lib/api/job-events";
import type { Resource } from "@/types/resources";
const EVENT = "pdse:library";
function subscribe(callback: () => void) {
  window.addEventListener(EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}
type LocalLibrary = { hidden: string[]; references: string[] };
const EMPTY: LocalLibrary = { hidden: [], references: [] };
export function useResources() {
  const { settings, ready } = useSettings();
  const key = `pdse.library.v1:${settings.serviceUrl}:${settings.resourceDir}`;
  const stored = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    () => null,
  );
  const local = useMemo<LocalLibrary>(() => {
    try {
      const value = stored ? JSON.parse(stored) : EMPTY;
      return {
        hidden: Array.isArray(value.hidden)
          ? value.hidden.filter((x: unknown) => typeof x === "string")
          : [],
        references: Array.isArray(value.references)
          ? value.references.filter((x: unknown) => typeof x === "string")
          : [],
      };
    } catch {
      return EMPTY;
    }
  }, [stored]);
  const [items, setItems] = useState<Resource[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [directory, setDirectory] = useState("");
  const request = useRef<AbortController | null>(null);
  const refresh = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    try {
      const data = await listResources(settings, signal);
      const referenced = await Promise.allSettled(
        local.references.map((path) => inspectResource(settings, path, signal)),
      );
      if (signal.aborted) return;
      const combined = new Map(data.items.map((item) => [item.id, item]));
      const failures: string[] = [];
      referenced.forEach((result, i) => {
        if (result.status === "fulfilled")
          combined.set(result.value.id, { ...result.value, external: true });
        else failures.push(local.references[i]);
      });
      setItems([...combined.values()]);
      setDirectory(data.directory);
      setError(
        failures.length
          ? `Unavailable references: ${failures.join(", ")}. Remove them in Resources.`
          : "",
      );
    } catch (e) {
      if (!signal.aborted) {
        setItems([]);
        setError(
          `PDSE resources unavailable: ${e instanceof Error ? e.message : String(e)}`,
        );
      }
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [settings, local.references]);
  useEffect(() => {
    if (!ready) return;
    const unsubscribe = watchJobEvents(settings, {
      sync: refresh,
      error: () => {
        setError(
          "Live resource updates disconnected. Check PDSE; reconnecting…",
        );
        setLoading(false);
      },
    });
    return () => {
      unsubscribe();
      request.current?.abort();
    };
  }, [ready, refresh, settings]);
  function update(value: LocalLibrary) {
    localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new Event(EVENT));
  }
  function hide(id: string) {
    update({ ...local, hidden: [...new Set([...local.hidden, id])] });
  }
  function restore(id?: string) {
    update({
      ...local,
      hidden: id ? local.hidden.filter((x) => x !== id) : [],
    });
  }
  async function reference(path: string, expected: Resource["kind"] = "json") {
    const item = await inspectResource(settings, path);
    if (item.kind !== expected || !item.valid)
      throw Error(item.error || `Select a valid ${expected} resource.`);
    update({
      hidden: local.hidden.filter((x) => x !== item.id),
      references: [...new Set([...local.references, item.path])],
    });
    setItems((current) => [
      ...current.filter((resource) => resource.id !== item.id),
      { ...item, external: true },
    ]);
    return item;
  }
  function removeReference(path: string) {
    update({
      ...local,
      references: local.references.filter((x) => x !== path),
    });
  }
  const visible = items.filter((item) => !local.hidden.includes(item.id));
  // A dual session is managed as a group. Single-camera consumers need a
  // directly readable MKV or one photo, including when auto-selecting a source.
  const singleCameraMedia = visible.filter(
    (item) =>
      item.valid &&
      item.camera_mode !== "dual" &&
      (item.kind === "photo" || item.kind === "video"),
  );
  return {
    settings,
    items,
    visible,
    singleCameraMedia,
    hidden: local.hidden,
    references: local.references,
    loading,
    error,
    directory,
    refresh,
    hide,
    restore,
    reference,
    removeReference,
  };
}
