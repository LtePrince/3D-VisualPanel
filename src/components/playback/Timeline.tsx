"use client";
import type { Recording } from "@/types/results";
export function Timeline({
  recording,
  index,
  playing,
  speed,
  seek,
  toggle,
  setSpeed,
}: {
  recording: Recording;
  index: number;
  playing: boolean;
  speed: number;
  seek: (index: number) => void;
  toggle: () => void;
  setSpeed: (speed: number) => void;
}) {
  const frame = recording.frames[index],
    duration = recording.frames.at(-1)!.time,
    video = recording.kind === "video";
  if (!video && recording.frames.length === 1) return null;
  return (
    <section
      className="timeline"
      style={{ marginTop: "auto" }}
      aria-label="Playback controls"
    >
      <div className="timeline-header">
        <span className="eyebrow">{video ? "PLAYBACK" : "PHOTO PAIRS"}</span>
        <span className="mono">
          {frame.time.toFixed(2)}{" "}
          <span className="muted">/ {duration.toFixed(2)} s</span>
        </span>
      </div>
      <input
        className="timeline-slider"
        type="range"
        min={0}
        max={recording.frames.length - 1}
        value={index}
        step={1}
        aria-label="Frame timeline"
        onChange={(e) => seek(Number(e.target.value))}
      />
      <div className="timeline-controls">
        <div className="button-group">
          <button
            onClick={() => seek(index - 1)}
            disabled={index === 0}
            aria-label="Previous frame"
          >
            ←
          </button>
          {video && (
            <button
              className="play-button"
              onClick={toggle}
              aria-label={playing ? "Pause playback" : "Play recording"}
            >
              {playing ? "Ⅱ Pause" : "▶ Play"}
            </button>
          )}
          <button
            onClick={() => seek(index + 1)}
            disabled={index === recording.frames.length - 1}
            aria-label="Next frame"
          >
            →
          </button>
        </div>
        <span className="mono frame-count">
          FRAME {index + 1}{" "}
          <span className="muted">/ {recording.frames.length}</span>
        </span>
        {video && (
          <label className="speed-control">
            <span className="sr-only">Playback speed</span>
            <select
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
            >
              {[0.25, 0.5, 1, 1.5, 2].map((n) => (
                <option key={n} value={n}>
                  {n}×
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
    </section>
  );
}
