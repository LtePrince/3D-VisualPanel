"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSettings } from "@/contexts/SettingsContext";
import { api } from "@/lib/api/client";
import { parseFloorReferences } from "@/lib/api/calibration";
import { watchJobEvents } from "@/lib/api/job-events";
import type { FloorReference } from "@/types/calibration";

export function useFloorReferences() {
  const { settings, ready } = useSettings();
  const [items, setItems] = useState<FloorReference[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  const refresh = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    try {
      const data = parseFloorReferences(
        await api<unknown>(settings, "/calibrations", {
          signal: controller.signal,
        }),
      );
      if (!controller.signal.aborted) {
        setItems(data);
        setError("");
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        setItems([]);
        setError(
          `Floor reference unavailable: ${cause instanceof Error ? cause.message : String(cause)}`,
        );
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [settings]);
  useEffect(() => {
    if (!ready) return;
    const unsubscribe = watchJobEvents(settings, {
      sync: () => void refresh(),
      error: () => {}, // Resource connection errors are already shown by useResources.
    });
    return () => {
      unsubscribe();
      request.current?.abort();
    };
  }, [ready, refresh, settings]);
  return { items, loading, error, refresh };
}
