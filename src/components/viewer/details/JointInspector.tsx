"use client";
import { useId } from "react";
import type { Body, Frame, Recording } from "@/types/results";
import type { FloorReference } from "@/types/calibration";
export const CONFIDENCE = ["NONE", "LOW", "MEDIUM", "HIGH"];

type JointProps = {
  recording: Recording;
  body: Body | undefined;
  joint: number;
  onJoint: (index: number) => void;
};

export function JointReadout({ recording, body, joint, onJoint }: JointProps) {
  const jointId = useId();
  const point = body?.positions[joint],
    confidence = body?.confidence[joint],
    validity = body?.validity[joint];
  return (
    <>
      <div className="panel-heading">
        <span className="eyebrow">INSPECTOR</span>
        <span className="mono muted">J{String(joint).padStart(2, "0")}</span>
      </div>
      <section className="inspector-section">
        <label className="field-label" htmlFor={jointId}>
          Selected joint
        </label>
        <select
          id={jointId}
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
    </>
  );
}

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
}: JointProps & {
  frame: Frame;
  floorReference: FloorReference | null;
  floorSource: "result" | "latest";
  floorError: string;
  floorLoading: boolean;
  bodyIndex: number;
  onBody: (index: number) => void;
}) {
  return (
    <aside className="inspector">
      <JointReadout
        recording={recording}
        body={body}
        joint={joint}
        onJoint={onJoint}
      />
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
            {floorSource === "latest" && (
              <p className="hint">
                No floor reference in this file. Preview uses the latest saved
                calibration; the camera pose must match.
              </p>
            )}
          </>
        ) : (
          <p className="hint" data-testid="skeleton-floor-source">
            {recording.rig
              ? "Camera A depth coordinates."
              : floorLoading
                ? "Loading floor reference…"
                : floorError || "No saved floor calibration."}
          </p>
        )}
      </section>
    </aside>
  );
}
