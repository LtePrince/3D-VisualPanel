"use client";

import { useEffect, useMemo, useState } from "react";
import { useSettings } from "@/contexts/SettingsContext";
import { readSkeletonClouds } from "@/lib/api/skeleton-cloud";
import type { SkeletonClouds, SkeletonSelection } from "@/types/skeleton";

type Result = {
  request: SkeletonSelection;
  clouds?: SkeletonClouds;
  error?: string;
};

export function useSkeletonClouds(
  source: SkeletonSelection | null,
  showA: boolean,
  showB: boolean,
  unavailable: string | null,
) {
  const { settings } = useSettings();
  const [result, setResult] = useState<Result | null>(null);
  // Both layers come from one read. Only changing the capture or disabling
  // the last visible layer invalidates the shared request.
  const enabled = showA || showB;
  const { path, keypoints_sha256, frame_id, body_id, timestamp_usec } =
    source ?? {};
  const request = useMemo(
    () =>
      enabled &&
      path &&
      keypoints_sha256 &&
      frame_id !== undefined &&
      body_id !== undefined &&
      timestamp_usec !== undefined
        ? { path, keypoints_sha256, frame_id, body_id, timestamp_usec }
        : null,
    [enabled, path, keypoints_sha256, frame_id, body_id, timestamp_usec],
  );
  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    const { signal } = controller;
    readSkeletonClouds(settings, request, signal).then(
      (clouds) => {
        if (!signal.aborted) setResult({ request, clouds });
      },
      (error) => {
        if (!signal.aborted)
          setResult({
            request,
            error: error instanceof Error ? error.message : "Request failed.",
          });
      },
    );
    return () => controller.abort();
  }, [request, settings]);

  // Hide old samples synchronously, including between a seek and effect cleanup.
  if (!enabled) return {};
  if (!request) return { message: unavailable ?? "Point cloud unavailable." };
  if (result?.request !== request) return { message: "Loading point cloud…" };
  if (!result.clouds)
    return { message: `Point cloud unavailable. ${result.error}` };
  const a = showA ? result.clouds.a : undefined;
  const b = showB ? result.clouds.b : undefined;
  const missing = [showA && !a && "A", showB && !b && "B"].filter(Boolean);
  return {
    clouds: a || b ? { a, b } : undefined,
    message: missing.length
      ? `Point cloud ${missing.join(" and ")} unavailable.`
      : undefined,
  };
}
