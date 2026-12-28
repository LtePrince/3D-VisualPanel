"use client";

import type { ReactNode } from "react";
import styles from "./analysis.module.css";

export type AnalysisSourceKind = "video" | "photo";
export type AnalysisMethod = "back" | "posture";
type Source = { name: string; path: string };

export function AnalysisSourceSelector({
  kind,
  resources,
  selected,
  method,
  onMethodChange,
  children,
  loading,
  disabled = false,
  onKindChange,
  onSelect,
}: {
  kind: AnalysisSourceKind;
  resources: Source[];
  selected: Source | null;
  method: AnalysisMethod;
  onMethodChange: (method: AnalysisMethod) => void;
  children: ReactNode;
  loading: boolean;
  disabled?: boolean;
  onKindChange: (kind: AnalysisSourceKind) => void;
  onSelect: (path: string) => void;
}) {
  return (
    <section
      className="settings-section"
      aria-labelledby="analysis-source-title"
    >
      <div className="settings-section-heading">
        <div>
          <h2 id="analysis-source-title">Source resource</h2>
          <p>
            {method === "back"
              ? "Select an RGBD video or a complete RGBD photo folder."
              : "Select a source and a saved SKEL fit."}
          </p>
        </div>
      </div>
      <div className="settings-fields input-source-row">
        <label className={`field-label ${styles.field}`}>
          Input type
          <select
            value={kind}
            disabled={disabled}
            onChange={(event) =>
              onKindChange(event.target.value as AnalysisSourceKind)
            }
          >
            <option value="video">Video</option>
            <option value="photo">Photo</option>
          </select>
        </label>
        <label className={`field-label ${styles.field}`}>
          {kind === "video" ? "RGBD video" : "RGBD photo"}
          <select
            value={selected?.path ?? ""}
            disabled={disabled || loading || !resources.length}
            onChange={(event) => onSelect(event.target.value)}
            aria-describedby={selected ? undefined : "analysis-source-detail"}
          >
            {!resources.length && (
              <option value="">
                {loading
                  ? "Loading resources…"
                  : `No RGBD ${kind === "video" ? "videos" : "photos"} available`}
              </option>
            )}
            {resources.map((resource) => (
              <option key={resource.path} value={resource.path}>
                {resource.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className={`settings-fields input-source-row ${styles.detail}`}>
        <label className={`field-label ${styles.field}`}>
          Analysis method
          <select
            value={method}
            disabled={disabled}
            onChange={(event) =>
              onMethodChange(event.target.value as AnalysisMethod)
            }
          >
            <option value="back">Back analysis</option>
            <option value="posture">Posture analysis</option>
          </select>
        </label>
        <label className={`field-label ${styles.field}`}>{children}</label>
      </div>
      {!selected && (
        <div className={styles.detail} id="analysis-source-detail">
          <p className="hint" role="status">
            {loading
              ? "Loading RGBD resources…"
              : method === "posture"
                ? "Save a fit in Skeleton display first."
                : "Add a source in Resources or capture one in RGBD recording."}
          </p>
        </div>
      )}
    </section>
  );
}
