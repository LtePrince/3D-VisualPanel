"use client";
import { useEffect, useState } from "react";
import Image from "next/image";
import { apiUrl } from "@/lib/api/client";
import type { Settings } from "@/types/results";
import type { Job } from "@/types/resources";

export function RecordingPreview({
  job,
  settings,
}: {
  job?: Job;
  settings: Settings;
}) {
  const [frame, setFrame] = useState("");
  const [notice, setNotice] = useState("Waiting for the camera…");
  const jobId = job?.id,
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
    if (!jobId || (!running && !completedPhoto)) return;
    if (completedPhoto && (!expires || expires * 1000 <= Date.now())) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let expiryTimer: ReturnType<typeof setTimeout>;
    let currentUrl = "";
    if (completedPhoto && expires)
      expiryTimer = setTimeout(
        () => {
          controller.abort();
          setFrame("");
          setExpired(true);
          if (currentUrl) URL.revokeObjectURL(currentUrl);
          currentUrl = "";
        },
        Math.max(0, expires * 1000 - Date.now()),
      );
    async function refresh() {
      try {
        const response = await fetch(
          apiUrl(settings, `/jobs/${jobId}/preview`),
          {
            cache: "no-store",
            signal: AbortSignal.any([
              controller.signal,
              AbortSignal.timeout(2000),
            ]),
          },
        );
        if (!response.ok) {
          throw Error(
            response.status === 404
              ? "Waiting for a live RGB frame…"
              : "Preview unavailable. Check the recording job.",
          );
        }
        if (!response.headers.get("content-type")?.startsWith("image/jpeg"))
          throw Error("The service did not return a camera image.");
        const blob = await response.blob();
        if (controller.signal.aborted) return;
        const next = URL.createObjectURL(blob);
        setFrame(next);
        setNotice("");
        if (currentUrl) URL.revokeObjectURL(currentUrl);
        currentUrl = next;
      } catch (error) {
        if (controller.signal.aborted) return;
        setFrame("");
        setNotice(
          error instanceof Error
            ? error.message
            : "Cannot reach the preview service.",
        );
        if (currentUrl) URL.revokeObjectURL(currentUrl);
        currentUrl = "";
      } finally {
        if (!controller.signal.aborted && running)
          timer = setTimeout(refresh, 200);
      }
    }
    void refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
      clearTimeout(expiryTimer);
      if (currentUrl) URL.revokeObjectURL(currentUrl);
    };
  }, [jobId, settings, running, completedPhoto, expires]);

  return (
    <section className="recording-preview" aria-label="Camera preview">
      <div className="panel-heading">
        <span className="eyebrow">RGB PREVIEW</span>
        <span className={jobId && frame ? "preview-live" : "muted"}>
          {frame
            ? completedPhoto
              ? "PHOTO"
              : "LIVE"
            : (running || completedPhoto) && !expired
              ? "CONNECTING"
              : "IDLE"}
        </span>
      </div>
      <div className="recording-preview-image">
        {jobId && frame ? (
          <Image
            src={frame}
            alt={
              completedPhoto
                ? "Captured RGBD photo preview"
                : "Live RGB camera preview"
            }
            fill
            unoptimized
            sizes="(max-width: 900px) 100vw, 420px"
          />
        ) : (
          <p role="status">
            {expired
              ? "Photo preview finished."
              : jobId
                ? notice
                : "Start recording to view live RGB."}
          </p>
        )}
      </div>
      <p className="hint preview-caption">
        {completedPhoto
          ? "Captured RGB photo · preview available for 10 seconds."
          : "RGB · 5 Hz preview. Captures retain RGB, depth and IR."}
      </p>
    </section>
  );
}
