"use client";
import Image from "next/image";
import { useEffect, useState } from "react";
import { useSettings } from "@/contexts/SettingsContext";
import { apiUrl } from "@/lib/api/client";
import type { Resource } from "@/types/resources";
import type { Recording } from "@/types/results";
import type { SkeletonFit } from "@/types/skeleton";
import styles from "./SkeletonRgbPreview.module.css";

type RgbSource = {
  path: string;
  frame_id: number;
  timestamp_usec: number;
  camera_calibration_id: string;
};

function recordingCapture(recording: Recording, index: number) {
  const raw = recording.raw as {
    input_type?: string;
    source_file?: string;
    calibration?: { id?: string };
    frames?: { frame_id?: number }[];
  };
  const frame = recording.frames[index];
  // Legacy playback may synthesize an array index in place of a capture ID.
  if (!frame || raw.frames?.[index]?.frame_id !== frame.id) return null;
  return {
    input_type: raw.input_type,
    source_file: raw.source_file,
    frame_id: frame.id,
    timestamp_usec: frame.timestampUs,
    camera_calibration_id: raw.calibration?.id,
  };
}

export function resolveRgbSource(
  media: Resource[],
  fit: SkeletonFit | null,
  recording: Recording | null,
  frameIndex: number,
): RgbSource | null {
  const input = fit
    ? fit.input
    : recording && recordingCapture(recording, frameIndex);
  if (!input) return null;
  const {
    source_file,
    input_type,
    frame_id,
    timestamp_usec,
    camera_calibration_id,
  } = input;
  if (
    typeof source_file !== "string" ||
    !source_file ||
    (input_type !== "rgbd_photo" && input_type !== "rgbd_recording") ||
    typeof camera_calibration_id !== "string" ||
    !/^[a-f0-9]{64}$/.test(camera_calibration_id)
  )
    return null;

  // The same library can be mounted at different paths in Docker and on the host.
  // Only send a path from the library. The service verifies the actual capture.
  const kind = input_type === "rgbd_photo" ? "photo" : "video";
  let item = media.find((r) => r.kind === kind && r.path === source_file);
  if (!item) {
    const name = source_file.split(/[\\/]/).pop();
    const matches = media.filter((r) => r.kind === kind && r.name === name);
    if (matches.length !== 1) return null;
    item = matches[0];
  }
  return { path: item.path, frame_id, timestamp_usec, camera_calibration_id };
}

function RgbImage({
  url,
  frameId,
  retry,
}: {
  url: string;
  frameId: number;
  retry: () => void;
}) {
  const [image, setImage] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | undefined;
    // Avoid starting a scan for every frame crossed while scrubbing the timeline.
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(url, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!response.ok) throw Error();
        const jpeg = await response.blob();
        if (jpeg.type !== "image/jpeg") throw Error();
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
  if (failed)
    return (
      <div className={styles.notice}>
        RGB unavailable
        <button aria-label="Retry RGB preview" onClick={retry}>
          Retry
        </button>
      </div>
    );
  return image ? (
    <Image
      fill
      unoptimized
      src={image}
      alt={"Original RGB frame " + frameId}
      onError={() => setFailed(true)}
    />
  ) : (
    <span>Loading RGB…</span>
  );
}

export function SkeletonRgbPreview({
  source,
  playing,
}: {
  source: RgbSource | null;
  playing: boolean;
}) {
  const { settings } = useSettings();
  const [collapsed, setCollapsed] = useState(false);
  const [enlarged, setEnlarged] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const url =
    source &&
    apiUrl(settings, "/resources/rgb/preview", {
      path: source.path,
      frame_id: String(source.frame_id),
      timestamp_usec: String(source.timestamp_usec),
      camera_calibration_id: source.camera_calibration_id,
    });
  const resize = enlarged ? "Reduce RGB preview" : "Enlarge RGB preview";
  const toggle = collapsed ? "Show RGB preview" : "Collapse RGB preview";
  return (
    <section
      aria-label="RGB reference"
      className={styles.preview}
      data-large={enlarged && !collapsed && !playing && !!source}
      data-collapsed={collapsed}
    >
      <div className={styles.toolbar}>
        <span className={styles.label}>RGB</span>
        {!collapsed && source && !playing && (
          <>
            <span className={styles.frame} title={"Frame " + source.frame_id}>
              #{source.frame_id}
            </span>
            <button
              title={resize}
              aria-label={resize}
              onClick={() => setEnlarged(!enlarged)}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.4"
                aria-hidden="true"
              >
                <path
                  d={
                    enlarged
                      ? "M2 6h4V2m4 0v4h4M2 10h4v4m4 0v-4h4"
                      : "M2 6V2h4m4 0h4v4M2 10v4h4m4 0h4v-4"
                  }
                />
              </svg>
            </button>
          </>
        )}
        <button
          title={toggle}
          aria-label={toggle}
          aria-expanded={!collapsed}
          onClick={() => setCollapsed(!collapsed)}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            aria-hidden="true"
          >
            <path d={collapsed ? "M3 6l5 5 5-5" : "M3 10l5-5 5 5"} />
          </svg>
        </button>
      </div>
      {!collapsed && (
        <div className={styles.content}>
          {playing ? (
            "Pause for RGB"
          ) : source && url ? (
            <RgbImage
              key={url + ":" + attempt}
              url={url}
              frameId={source.frame_id}
              retry={() => setAttempt((value) => value + 1)}
            />
          ) : (
            "RGB unavailable"
          )}
        </div>
      )}
    </section>
  );
}
