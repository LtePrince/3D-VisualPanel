"use client";
import Image from "next/image";
import { useState } from "react";
import { useSettings } from "@/contexts/SettingsContext";
import { useRgbPreview } from "@/hooks/useRgbPreview";
import { rgbPreviewUrl } from "@/lib/api/preview";
import type { RgbSource } from "@/types/skeleton";
import styles from "./SkeletonRgbPreview.module.css";

function RgbImage({
  url,
  frameId,
  retry,
}: {
  url: string;
  frameId: number;
  retry: () => void;
}) {
  const { image, failed, onError } = useRgbPreview(url);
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
      onError={onError}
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
  const url = source && rgbPreviewUrl(settings, source);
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
