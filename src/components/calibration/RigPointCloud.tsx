import { useMemo, useState } from "react";
import type { RigController } from "@/hooks/useRig";
import { presetView } from "@/lib/visualization/coordinates";
import type { CameraSide } from "@/types/rig";
import { PointCloudScene } from "./PointCloudScene";
import styles from "./RigPointCloud.module.css";

type Visibility = "both" | CameraSide;
const frontView = presetView("front");

function emptyMessage({ active, pending, live, waiting }: RigController) {
  if (pending === "start") return "Opening both cameras…";
  if (!active) return "Start both cameras to preview aligned depth points.";
  if (pending === "stop" || active.status === "stopping")
    return "Stopping cameras…";
  if (waiting || !live) return "Waiting for fresh depth frames.";
  if (!live.synchronized) return "Waiting for a synchronized pair.";
  if (live.notice)
    return "Point cloud unavailable. See the RGB preview for details.";
  return "Use Calibrate sequence to align and level the point clouds.";
}

export function RigPointCloud({ rig }: { rig: RigController }) {
  const [visibility, setVisibility] = useState<Visibility>("both");
  const { live } = rig;
  // Only the worker's matched, calibrated pair shares depth camera A's frame.
  const cloud =
    rig.active?.status === "running" &&
    rig.pending !== "stop" &&
    !rig.waiting &&
    live?.mode === "cloud" &&
    live.synchronized &&
    live.calibration_id
      ? live
      : undefined;
  const display = useMemo(() => {
    if (!cloud) return { points: [], highlighted: [] };
    const a = visibility === "b" ? [] : cloud.points_a;
    const b = visibility === "a" ? [] : cloud.points_b;
    const points = [...a, ...b];
    return { points, highlighted: points.map((_, i) => i < a.length) };
  }, [cloud, visibility]);
  const calibration = cloud?.calibration_id;
  // The worker identifies the calibration in use. The selected board sequence
  // can refer to a different camera pair and must not orient this preview.
  const level = cloud?.level;
  return (
    <div className={styles.panel} data-empty={!cloud}>
      <PointCloudScene
        key={rig.active?.id}
        heading={
          <div className={styles.heading}>
            <h2>Point cloud preview</h2>
            {calibration && (
              <span className={styles.calibration} title={calibration}>
                Calibration · {calibration.slice(0, 8)}
              </span>
            )}
            {cloud && (
              <span className={styles.level} role="status">
                {level
                  ? `${level.status === "floor" ? "Floor aligned" : "IMU only"} · Camera A tilt ${level.tilt_degrees.toFixed(1)}°`
                  : "No level saved. Use Calibrate sequence to level the cloud."}
              </span>
            )}
          </div>
        }
        controls={
          <select
            aria-label="Live clouds"
            value={visibility}
            disabled={!cloud}
            onChange={(event) =>
              setVisibility(event.target.value as Visibility)
            }
          >
            <option value="both">A and B</option>
            <option value="a">A only</option>
            <option value="b">B only</option>
          </select>
        }
        legend={
          <div className={styles.legend}>
            <span data-muted={visibility === "b"}>A · Master</span>
            <span data-muted={visibility === "a"}>B · Subordinate</span>
          </div>
        }
        emptyMessage={cloud ? undefined : emptyMessage(rig)}
        statusLabel={cloud ? "Live aligned" : "Inactive"}
        live={!!cloud}
        defaultView={frontView}
        points={display.points}
        highlighted={display.highlighted}
        secondaryColor="#edbf73"
        gravity={null}
        up={level?.up}
        plane={level?.status === "floor" ? level.plane : null}
      />
    </div>
  );
}
