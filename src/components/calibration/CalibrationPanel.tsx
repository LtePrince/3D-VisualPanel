"use client";
import { useState } from "react";
import { useSettings } from "@/contexts/SettingsContext";
import { DualCameraPanel } from "./DualCameraPanel";
import { useCalibration } from "@/hooks/useCalibration";
import { calibrationResultUrl } from "@/lib/api/jobs";
import { jobActive } from "@/types/resources";
import { PointCloudScene } from "./PointCloudScene";
import { PageHeading } from "@/components/layout/PageHeading";
import styles from "./calibration.module.css";

const number = (value: number | null | undefined, digits = 3) =>
  value == null ? "—" : value.toFixed(digits);
const vector = (values: number[] | null | undefined, digits = 3) =>
  values ? `[${values.map((value) => value.toFixed(digits)).join(", ")}]` : "—";
const EMPTY_POINTS: [number, number, number][] = [];

export function CalibrationPanel() {
  const { settings, ready } = useSettings();
  const [dual, setDual] = useState(false);
  return (
    <main className="management-page">
      <PageHeading
        eyebrow={dual ? "CAMERA / DUAL PREVIEW" : "CAMERA / FLOOR REFERENCE"}
        title="Calibration"
        description={
          dual
            ? "Preview both cameras and check RGB and depth timing."
            : "Inspect live IMU and depth points, then estimate a horizontal floor."
        }
      >
        <select
          className={styles.mode}
          aria-label="Calibration mode"
          disabled={!ready}
          value={dual ? "dual" : "floor"}
          onChange={(event) => setDual(event.target.value === "dual")}
        >
          <option value="floor">Floor reference</option>
          <option value="dual">Dual camera</option>
        </select>
      </PageHeading>
      {dual ? (
        ready && (
          <DualCameraPanel
            key={`${settings.serviceUrl}:${settings.resourceDir}`}
          />
        )
      ) : (
        <FloorReferencePanel />
      )}
    </main>
  );
}

function FloorReferencePanel() {
  const camera = useCalibration();
  const data = camera.snapshot,
    imu = data?.status === "live" ? data.imu : null;
  const cloud = data?.status === "live" ? data.cloud : null;
  const running = !!camera.job && jobActive(camera.job);
  const saved = data?.saved;
  const result = saved?.result;
  const plane = result?.plane;
  const attempt = data?.calibration;
  const rejection =
    attempt?.status === "rejected"
      ? (attempt.result?.rejection_reasons ?? [
          attempt.error || "Calibration window was rejected.",
        ])
      : [];
  const frameReasons = [
    ...new Set(
      attempt?.result?.frames.flatMap((frame) => frame.rejection_reasons) ?? [],
    ),
  ];
  return (
    <>
      {camera.error && (
        <p className="error-banner" role="alert">
          {camera.error}
        </p>
      )}
      <div className={styles.layout}>
        <div className={styles.controls}>
          <section className={`settings-section ${styles.cameraCard}`}>
            <div className={styles.sectionHeading}>
              <h2>Camera</h2>
              <span className="chip" role="status">
                {running
                  ? data?.status === "live"
                    ? "LIVE"
                    : "WAITING"
                  : "STOPPED"}
              </span>
            </div>
            <p className="hint">
              Femto Bolt · 720p RGB · NFOV unbinned · 15 FPS
            </p>
            <p className="hint mono">
              {data?.serial_number || "No device connected"}
            </p>
            <div className={styles.buttons}>
              <button
                className="primary-button"
                disabled={camera.pending || camera.busy}
                onClick={() => void camera.start()}
              >
                Start camera
              </button>
              <button
                disabled={
                  !running ||
                  camera.pending ||
                  camera.job?.status === "stopping"
                }
                onClick={() => void camera.stop()}
              >
                {camera.job?.status === "stopping"
                  ? "Stopping…"
                  : "Stop camera"}
              </button>
            </div>
            <p className="hint">
              The camera closes when you leave this page. A live session lasts
              up to 10 minutes.
            </p>
          </section>
          <section className={`settings-section ${styles.imuCard}`}>
            <h2>Current IMU</h2>
            <dl className={styles.readings}>
              <dt>Acceleration / m/s²</dt>
              <dd data-testid="imu-acceleration">
                {vector(imu?.acceleration_m_s2)}
              </dd>
              <dt>Angular velocity / rad/s</dt>
              <dd>{vector(imu?.angular_velocity_rad_s, 4)}</dd>
              <dt>Acceleration magnitude / m/s²</dt>
              <dd>{number(imu?.acceleration_norm_m_s2)}</dd>
              <dt>Current tilt / degrees</dt>
              <dd data-testid="imu-tilt">{number(imu?.camera_tilt_degrees)}</dd>
              <dt>Accelerometer timestamp / µs</dt>
              <dd>{imu?.acc_timestamp_usec ?? "—"}</dd>
              <dt>Gyroscope timestamp / µs</dt>
              <dd>{imu?.gyro_timestamp_usec ?? "—"}</dd>
            </dl>
            <p className="hint">
              Tilt compares camera default down (+Y) with IMU gravity. The live
              value assumes the camera is stationary.
            </p>
          </section>
          <section className={`settings-section ${styles.calibrateCard}`}>
            <h2>Floor calibration</h2>
            <p className="hint">
              Fix the camera in its intended pose. Keep a broad, unobstructed
              floor patch visible and remain still for 10 seconds.
            </p>
            <button
              className="primary-button"
              disabled={
                !imu ||
                !cloud?.points.length ||
                camera.collecting ||
                camera.pending
              }
              onClick={() => void camera.calibrate()}
            >
              {camera.collecting
                ? attempt?.status === "processing"
                  ? "Fitting floor…"
                  : "Collecting static window…"
                : "Calibrate floor (10 s)"}
            </button>
            {camera.collecting && (
              <div className={styles.progress} role="status">
                <progress
                  max={10}
                  value={
                    attempt &&
                    ["collecting", "processing"].includes(attempt.status)
                      ? Math.min(10, attempt.elapsed_seconds)
                      : 0
                  }
                />
                <span>
                  {number(
                    attempt &&
                      ["collecting", "processing"].includes(attempt.status)
                      ? attempt.elapsed_seconds
                      : 0,
                    1,
                  )}{" "}
                  / 10 s
                </span>
              </div>
            )}
            {!!rejection.length && (
              <div className="error-banner" role="alert">
                <strong>Calibration rejected</strong>
                <p>
                  {[...rejection, ...frameReasons]
                    .join(" · ")
                    .replaceAll("_", " ")}
                </p>
              </div>
            )}
            {saved && !saved.orientation_matches && running && (
              <p className="error-banner" role="alert">
                Camera orientation changed. Recalibrate before using the saved
                floor.
              </p>
            )}
            <p className="hint">
              Recalibrate after moving the camera, including a change in height.
            </p>
          </section>
        </div>
        <div className={styles.display}>
          <PointCloudScene
            key={camera.job?.id ?? "idle"}
            points={cloud?.points ?? EMPTY_POINTS}
            gravity={imu?.gravity_direction_depth ?? null}
            plane={
              data?.status === "live" && saved?.orientation_matches
                ? (plane ?? null)
                : null
            }
            live={!!cloud && !!imu}
          />
          <section className={`settings-section ${styles.savedCard}`}>
            <div className={styles.sectionHeading}>
              <h2>Saved calibration</h2>
              {result && camera.job && (
                <a
                  className="text-link"
                  href={calibrationResultUrl(camera.settings, camera.job.id)}
                  download
                >
                  Download JSON ↓
                </a>
              )}
            </div>
            {plane && result ? (
              <>
                <p className="hint">
                  Preview +Y follows -n (down). Saved n, p and d use
                  depth-camera coordinates.
                </p>
                <dl className={styles.result}>
                  <dt>Camera tilt / degrees</dt>
                  <dd>{number(result.camera_tilt_degrees, 6)}</dd>
                  <dt>n / unit up normal</dt>
                  <dd>{vector(plane.n, 9)}</dd>
                  <dt>p / mm</dt>
                  <dd>{vector(plane.p, 3)}</dd>
                  <dt>d / mm</dt>
                  <dd>{number(plane.d, 3)}</dd>
                  <dt>Fit RMS / mm</dt>
                  <dd>{number(result.quality?.rms_mm)}</dd>
                  <dt>Accepted frames</dt>
                  <dd>
                    {result.quality?.accepted_frames} /{" "}
                    {result.quality?.total_frames}
                  </dd>
                </dl>
                <p className="hint mono">
                  n · x + d = 0 · d = −n · p · depth_camera · X right, Y down, Z
                  forward
                </p>
                <p className="hint resource-path">{saved?.path}</p>
                <p className="hint">
                  Saved for this camera pose. Fit residuals describe these
                  samples; absolute accuracy requires independent measurement.
                </p>
              </>
            ) : (
              <p className="hint">
                No accepted calibration in this session. Results appear after a
                static window passes gravity and floor quality checks.
              </p>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
