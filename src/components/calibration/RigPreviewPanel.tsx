import Image from "next/image";
import type { RigController } from "@/hooks/useRig";
import { RIG_PREVIEW_SETTINGS } from "@/lib/config";
import styles from "./rig.module.css";

type PreviewState = Pick<
  RigController,
  "active" | "job" | "pending" | "live" | "waiting" | "error"
>;

function cameraState({
  active,
  job,
  pending,
  live,
  waiting,
  error,
}: PreviewState) {
  if (pending === "stop" || active?.status === "stopping") return "STOPPING";
  if (pending === "start") return "STARTING";
  if (!active) return job?.status === "failed" ? "FAILED" : "STOPPED";
  if (!live) return waiting || error ? "WAITING" : "STARTING";
  return live.synchronized ? "PAIRED" : "UNPAIRED";
}

function RgbPreview({
  rig,
  recording,
}: {
  rig: PreviewState;
  recording: boolean;
}) {
  const { live } = rig;
  const { color, depth, fps, tolerance_us } = RIG_PREVIEW_SETTINGS;
  const state = cameraState(rig);
  const placeholder =
    state === "STARTING"
      ? "Starting camera…"
      : state === "STOPPING"
        ? "Stopping camera…"
        : state === "WAITING"
          ? "Waiting for both frames…"
          : "Camera off";
  return (
    <>
      <div className={styles.row}>
        <h2>RGB preview</h2>
        <span className={`hint mono ${styles.previewSettings}`}>
          {!recording && (
            <>
              {color} · {depth} · <span>{fps} FPS</span> ·{" "}
            </>
          )}
          <span>Skew tolerance ±{live?.tolerance_us ?? tolerance_us} µs</span>
        </span>
      </div>
      <div className={styles.previews}>
        {(["a", "b"] as const).map((side) => (
          <figure key={side}>
            <div className={styles.image}>
              {live ? (
                <Image
                  fill
                  unoptimized
                  src={live[`rgb_${side}`]}
                  alt={`Live camera ${side.toUpperCase()}`}
                />
              ) : (
                <span>{placeholder}</span>
              )}
            </div>
            <figcaption className={styles.row}>
              <span>{side === "a" ? "A · Master" : "B · Subordinate"}</span>
              {live && <span className="mono">{live[`serial_${side}`]}</span>}
            </figcaption>
          </figure>
        ))}
      </div>
    </>
  );
}

function Timing({ rig }: { rig: PreviewState }) {
  const { live, active } = rig;
  const state = cameraState(rig);
  return (
    <footer className={styles.timing}>
      <span role="status" className={styles.status} data-state={state}>
        {state}
      </span>
      {active && !live && !rig.error && state !== "STOPPING" ? (
        <p className="hint">
          {rig.waiting
            ? "Waiting for a fresh pair…"
            : "Opening both cameras and waiting for the first frames…"}{" "}
          · {active.elapsed_seconds.toFixed(1)} s
        </p>
      ) : (
        <div className={styles.skews}>
          <span>Corrected skew</span>
          <dl>
            {(
              [
                ["Depth", live?.depth_skew_us],
                ["RGB", live?.color_skew_us],
              ] as const
            ).map(([label, value]) => (
              <div key={label}>
                <dt className="hint">{label}</dt>
                <dd
                  className={
                    live &&
                    value !== undefined &&
                    Math.abs(value) > live.tolerance_us
                      ? styles.warning
                      : undefined
                  }
                >
                  {value === undefined
                    ? "—"
                    : `${value > 0 ? "+" : ""}${value} µs`}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      {live?.notice && <p className={styles.warning}>{live.notice}</p>}
    </footer>
  );
}

export function RigPreviewPanel({
  rig,
  recording = false,
}: {
  rig: PreviewState;
  recording?: boolean;
}) {
  return (
    <section
      aria-label="Camera preview"
      className={`settings-section ${styles.card}`}
      data-recording={recording}
    >
      <RgbPreview rig={rig} recording={recording} />
      <Timing rig={rig} />
      {recording && rig.error && (
        <p role="alert" className="error-text">
          {rig.error}
        </p>
      )}
    </section>
  );
}
