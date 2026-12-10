"use client";
import type { Body, Frame, Recording } from "@/types/results";
import type { FloorReference } from "@/types/calibration";
const CONFIDENCE = ["NONE", "LOW", "MEDIUM", "HIGH"];
export function JointInspector({
  recording,
  frame,
  body,
  floorReference,
  floorSource,
  floorError,
  floorLoading,
  joint,
  onJoint,
  bodyIndex,
  onBody,
}: {
  recording: Recording;
  frame: Frame;
  body: Body | undefined;
  floorReference: FloorReference | null;
  floorSource: "result" | "latest";
  floorError: string;
  floorLoading: boolean;
  joint: number;
  onJoint: (index: number) => void;
  bodyIndex: number;
  onBody: (index: number) => void;
}) {
  const point = body?.positions[joint],
    confidence = body?.confidence[joint],
    validity = body?.validity[joint];
  return (
    <aside className="inspector">
      <div className="panel-heading">
        <span className="eyebrow">INSPECTOR</span>
        <span className="mono muted">J{String(joint).padStart(2, "0")}</span>
      </div>
      <section className="inspector-section">
        <label className="field-label" htmlFor="selected-joint">
          Selected joint
        </label>
        <select
          id="selected-joint"
          value={joint}
          onChange={(e) => onJoint(Number(e.target.value))}
        >
          {recording.jointNames.map((name, i) => (
            <option key={name} value={i}>
              {name}
            </option>
          ))}
        </select>
        <h2 className="joint-name">
          {recording.jointNames[joint].replaceAll("_", " ")}
        </h2>
        <div className="coordinate-list">
          {["X", "Y", "Z"].map((axis, i) => (
            <div key={axis}>
              <span className="axis-label">{axis}</span>
              <strong className="mono">
                {point ? point[i].toFixed(1) : "—"}
              </strong>
              <span className="muted">mm</span>
            </div>
          ))}
        </div>
        <div className="quality-row">
          <span>Confidence</span>
          <span
            className={
              confidence !== null && confidence !== undefined && confidence <= 1
                ? "quality warning-text mono"
                : "quality mono"
            }
          >
            {confidence === null || confidence === undefined
              ? "UNKNOWN"
              : `${CONFIDENCE[confidence]} · ${confidence}`}
          </span>
        </div>
        <div className="quality-row">
          <span>Validity</span>
          <span className="mono">
            {validity == null ? "UNKNOWN" : validity ? "VALID" : "INVALID"}
          </span>
        </div>
        <p className="hint">
          SDK quality level, not a visibility score or accuracy guarantee.
        </p>
      </section>
      <section className="inspector-section">
        <h3 className="eyebrow">
          {recording.kind === "photo" ? "CURRENT PHOTO" : "CURRENT CAPTURE"}
        </h3>
        <dl className="metadata-list">
          <div>
            <dt>Status</dt>
            <dd className="mono">{frame.status.replaceAll("_", " ")}</dd>
          </div>
          <div>
            <dt>Frame ID</dt>
            <dd className="mono">{frame.id}</dd>
          </div>
          <div>
            <dt>Timestamp / µs</dt>
            <dd className="mono">{frame.timestampUs}</dd>
          </div>
          <div>
            <dt>Bodies</dt>
            <dd className="mono">{frame.bodies.length}</dd>
          </div>
        </dl>
        {frame.bodies.length > 1 && (
          <label className="field-label">
            Selected body
            <select
              value={bodyIndex}
              onChange={(e) => onBody(Number(e.target.value))}
            >
              {frame.bodies.map((b, i) => (
                <option key={b.id} value={i}>
                  Body {b.id}
                </option>
              ))}
            </select>
          </label>
        )}
      </section>
      <section className="inspector-section">
        <h3 className="eyebrow">COORDINATE SYSTEM</h3>
        {floorReference ? (
          <>
            <p className="hint" data-testid="skeleton-floor-source">
              {floorSource === "result"
                ? "Calibration saved in result"
                : "Latest saved calibration"}
              <br />
              {floorReference.result.serial_number} ·{" "}
              {new Date(floorReference.result.created * 1000).toLocaleString()}
            </p>
            <p className="hint">
              Floor aligned · millimeters
              <br />
              +Y = -n (down) · camera origin retained
              <br />Z follows the camera heading along the floor.
              <br />
              Scale: {recording.coordinates.scale}
            </p>
            <details>
              <summary className="hint">
                Source floor n, p, d · depth camera
              </summary>
              <p className="hint mono resource-path">
                n = [
                {floorReference.result.plane.n
                  .map((value) => value.toFixed(6))
                  .join(", ")}
                ]<br />p = [
                {floorReference.result.plane.p
                  .map((value) => value.toFixed(1))
                  .join(", ")}
                ] mm
                <br />d = {floorReference.result.plane.d.toFixed(1)} mm
                <br />
                {floorReference.id}
              </p>
            </details>
            {floorSource === "latest" && (
              <p className="hint">
                No floor reference in this file. Preview uses the latest saved
                calibration; the camera pose must match.
              </p>
            )}
          </>
        ) : (
          <p className="hint" data-testid="skeleton-floor-source">
            Depth camera · millimeters
            <br />X right · Y down · Z forward
            <br />
            Scale: {recording.coordinates.scale}
            <br />
            {floorLoading
              ? "Loading floor reference…"
              : floorError || "No saved floor calibration."}
          </p>
        )}
        <p className="hint">
          JSON export retains source coordinates and embedded calibration.
        </p>
        <p className="hint">
          {recording.model}
          <br />
          3D keypoint result · model output
        </p>
      </section>
    </aside>
  );
}
