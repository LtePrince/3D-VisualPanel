"use client";

import type { Resource } from "@/types/resources";
import type { AnalysisResources } from "@/lib/analysis/resources";
import styles from "./analysis.module.css";

export type AnalysisSourceKind = "video" | "photo";

export function AnalysisSourceSelector({
  kind,
  resources,
  selected,
  matched,
  loading,
  disabled = false,
  onKindChange,
  onSelect,
}: {
  kind: AnalysisSourceKind;
  resources: Resource[];
  selected: Resource | null;
  matched: AnalysisResources;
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
          <p>Select an RGBD video or a complete RGBD photo folder.</p>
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
              <option key={resource.id} value={resource.path}>
                {resource.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className={`settings-fields input-source-row ${styles.detail}`}>
        <label className={`field-label ${styles.field}`}>
          Masks
          <select aria-label="Masks" disabled value={matched.masks?.id ?? ""}>
            <option value={matched.masks?.id ?? ""}>
              {loading
                ? "Loading resources…"
                : (matched.masks?.name ?? "No matching masks")}
            </option>
          </select>
        </label>
        <label className={`field-label ${styles.field}`}>
          Keypoints JSON
          <select
            aria-label="Keypoints JSON"
            disabled
            value={matched.keypoints?.id ?? ""}
          >
            <option value={matched.keypoints?.id ?? ""}>
              {loading
                ? "Loading resources…"
                : (matched.keypoints?.name ?? "No matching keypoints JSON")}
            </option>
          </select>
        </label>
      </div>
      {!selected && (
        <div className={styles.detail} id="analysis-source-detail">
          <p className="hint" role="status">
            {loading
              ? "Loading RGBD resources…"
              : "Add a source in Resources or capture one in RGBD recording."}
          </p>
        </div>
      )}
    </section>
  );
}
