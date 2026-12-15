"use client";
import { useEffect, useRef, useState } from "react";
import { uploadSelection } from "@/lib/api/client";
import type { Resource } from "@/types/resources";
import type { useResources } from "./useResources";

export function useUpload(
  {
    settings,
    refresh,
  }: Pick<ReturnType<typeof useResources>, "settings" | "refresh">,
  kind: Resource["kind"],
  setError: (message: string) => void,
  onUploaded: (item: Resource) => void,
) {
  const [progress, setProgress] = useState<number | null>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(
    () => () => controller.current?.abort(),
    [settings.serviceUrl, settings.resourceDir],
  );

  async function upload(files: File[]) {
    if (!files.length || controller.current) return;
    const request = new AbortController();
    controller.current = request;
    setProgress(0);
    setError("");
    try {
      const item = await uploadSelection(
        settings,
        files,
        kind,
        request.signal,
        setProgress,
      );
      await refresh();
      if (!request.signal.aborted) onUploaded(item);
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error));
    } finally {
      controller.current = null;
      setProgress(null);
    }
  }

  return { upload, progress, cancel: () => controller.current?.abort() };
}
