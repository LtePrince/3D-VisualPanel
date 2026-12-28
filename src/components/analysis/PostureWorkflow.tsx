"use client";

import { useSettings } from "@/contexts/SettingsContext";
import { useAnalysisRequest } from "@/hooks/useAnalysisRequest";
import { readPosture } from "@/lib/api/analysis";
import type {
  PostureFit,
  PostureMetric,
  PostureReport,
} from "@/types/analysis";
import styles from "./analysis.module.css";

const reasons: Record<string, string> = {
  missing_floor_calibration: "No saved floor calibration",
  invalid_floor_calibration: "Invalid floor calibration",
  unconstrained_joint: "No reliable joint constraint",
  missing_joint: "Missing joint",
  invalid_joint: "Invalid joint position",
  degenerate_geometry: "Insufficient joint separation or alignment",
  missing_head_alignment: "Head alignment unavailable",
};

const height = [
  [
    "left_minus_right_mm",
    "Height difference",
    "mm",
    "Left higher",
    "Right higher",
  ],
  ["tilt_deg", "Tilt", "°", "Left higher", "Right higher"],
] as const;

const measurementGroups = [
  ["shoulders", "Shoulders", height],
  ["hips", "Hips", height],
  [
    "trunk",
    "Trunk",
    [
      ["left_lean_deg", "Lateral lean", "°", "Left", "Right"],
      ["forward_lean_deg", "Forward lean", "°", "Forward", "Backward"],
    ],
  ],
  [
    "head",
    "Head",
    [
      [
        "forward_offset_mm",
        "Offset from shoulders",
        "mm",
        "Forward",
        "Backward",
      ],
    ],
  ],
] as const;

function renderValue(
  value: number | undefined,
  unit: string,
  positive: string,
  negative: string,
) {
  if (value === undefined) return <strong>-</strong>;
  const rounded = Number(value.toFixed(2));
  return (
    <>
      <span>{rounded > 0 ? positive : rounded < 0 ? negative : ""}</span>
      <strong>
        {rounded > 0 ? "+" : ""}
        {rounded.toFixed(2)}
        {unit === "mm" ? " mm" : "°"}
      </strong>
    </>
  );
}

function Measurements({ metrics }: { metrics?: PostureReport["metrics"] }) {
  return (
    <div
      className={styles.measurements}
      aria-label="Posture measurements"
      role="group"
    >
      {measurementGroups.map(([group, label, rows]) => {
        const metric: PostureMetric | undefined = metrics?.[group];
        return (
          <section key={group}>
            <h3>{label}</h3>
            <dl>
              {rows.map(([key, name, unit, positive, negative]) => (
                <div key={key}>
                  <dt>{name}</dt>
                  <dd>
                    {renderValue(
                      metric?.values?.[key],
                      unit,
                      positive,
                      negative,
                    )}
                  </dd>
                </div>
              ))}
            </dl>
            {metric?.status === "unavailable" && (
              <p className="hint">
                {reasons[metric.reason] ?? metric.reason.replaceAll("_", " ")}
                {metric.joint && ` (${metric.joint})`}
              </p>
            )}
          </section>
        );
      })}
    </div>
  );
}

export function PostureWorkflow({ fit }: { fit?: PostureFit }) {
  const { settings } = useSettings();
  const {
    data: report,
    error,
    loading,
    load,
  } = useAnalysisRequest<PostureReport>();

  const available = measurementGroups.filter(
    ([group]) => report?.metrics[group].status === "available",
  ).length;
  return (
    <section
      className="settings-section"
      aria-labelledby="analysis-workflow-title"
    >
      <h2 id="analysis-workflow-title">Analysis workflow</h2>
      <div className={styles.resultToolbar}>
        <button
          className="primary-button"
          disabled={!fit || loading}
          onClick={() => {
            if (fit) void load((signal) => readPosture(settings, fit, signal));
          }}
        >
          {loading ? "Analyzing…" : "Analyze posture"}
        </button>
        {report && (
          <span className="chip" role="status">
            completed · {available} / {measurementGroups.length} groups
          </span>
        )}
      </div>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      <Measurements metrics={report?.metrics} />
      {!!report?.fit_warnings.length && (
        <details className={`hint ${styles.detail}`}>
          <summary>Fit warnings ({report.fit_warnings.length})</summary>
          {report.fit_warnings.map((warning, i) => (
            <p key={i}>{warning.replaceAll("_", " ")}</p>
          ))}
        </details>
      )}
    </section>
  );
}
