"use client";

import { useEffect, useState } from "react";
import { readPreviewImage, recordingPreviewUrl } from "@/lib/api/preview";
import type { Settings } from "@/types/results";
import type { Job } from "@/types/resources";

export function useRgbPreview(url: string) {
  const [image, setImage] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | undefined;
    // Avoid starting a scan for every frame crossed while scrubbing the timeline.
    const timer = window.setTimeout(async () => {
      try {
        const jpeg = await readPreviewImage(url, controller.signal);
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(jpeg);
        setImage(objectUrl);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }, 160);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url]);
  return { image, failed, onError: () => setFailed(true) };
}

export function useRecordingPreview(job: Job | undefined, settings: Settings) {
  const [frame, setFrame] = useState("");
  const [notice, setNotice] = useState("Waiting for the camera…");
  const url = job && recordingPreviewUrl(settings, job.id),
    completedPhoto =
      job?.kind === "photo" &&
      !["running", "stopping"].includes(job.status) &&
      !!job.preview_until,
    running = job?.status === "running",
    expires = job?.preview_until;
  const [expired, setExpired] = useState(
    () => completedPhoto && (!expires || expires * 1000 <= Date.now()),
  );
  useEffect(() => {
    if (!url || (!running && !completedPhoto)) return;
    if (completedPhoto && (!expires || expires * 1000 <= Date.now())) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let expiryTimer: ReturnType<typeof setTimeout>;
    let currentUrl = "";
    function replaceFrame(next: string) {
      if (currentUrl) URL.revokeObjectURL(currentUrl);
      currentUrl = next;
      setFrame(next);
    }
    if (completedPhoto && expires)
      expiryTimer = setTimeout(
        () => {
          controller.abort();
          replaceFrame("");
          setExpired(true);
        },
        Math.max(0, expires * 1000 - Date.now()),
      );
    const refresh = async () => {
      try {
        const blob = await readPreviewImage(
          url,
          AbortSignal.any([controller.signal, AbortSignal.timeout(2000)]),
        );
        if (controller.signal.aborted) return;
        replaceFrame(URL.createObjectURL(blob));
        setNotice("");
      } catch (error) {
        if (controller.signal.aborted) return;
        replaceFrame("");
        setNotice(
          error instanceof Error
            ? error.message
            : "Cannot reach the preview service.",
        );
      } finally {
        if (!controller.signal.aborted && running)
          timer = setTimeout(refresh, 200);
      }
    };
    void refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
      clearTimeout(expiryTimer);
      if (currentUrl) URL.revokeObjectURL(currentUrl);
    };
  }, [url, running, completedPhoto, expires]);
  return { frame, notice, running, completedPhoto, expired };
}
