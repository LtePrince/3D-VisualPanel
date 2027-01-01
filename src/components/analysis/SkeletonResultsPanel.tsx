import type { SkeletonFitState } from "@/hooks/useSkeletonFit";
import type { SkeletonLayers } from "@/types/skeleton";
import { downloadResult } from "@/lib/export/download";
import { cloudColors } from "@/lib/visualization/skeleton-cloud";
import styles from "./SkeletonResultsPanel.module.css";

const fitControls = [
  ["observation", "K4ABT joints"],
  ["joints", "SKEL joints"],
  ["connections", "Bone connections"],
  ["skeletonMesh", "Skeleton mesh"],
  ["skinMesh", "Skin mesh"],
  ["cloudA", "Point cloud A"],
  ["cloudB", "Point cloud B"],
  ["residuals", "Residuals"],
  ["grid", "Reference grid"],
] as const;

type SkeletonResultsPanelProps = {
  state: SkeletonFitState;
  layers: SkeletonLayers;
  dual: boolean;
  cloudMessage?: string;
  onLayersChange: (layers: SkeletonLayers) => void;
  opening: boolean;
};

export function SkeletonResultsPanel({
  state,
  layers,
  dual,
  cloudMessage,
  onLayersChange,
  opening,
}: SkeletonResultsPanelProps) {
  const { runs, selected, fit, playing, loading, fileError } = state;
  const sourceLabel = state.standalone ? "Saved snapshot" : "Current source";
  const exportFit =
    fit && selected ? () => downloadResult(fit, selected.id) : undefined;
  return (
    <aside aria-label="Skeleton results" className={styles.results}>
      <div className="panel-heading">
        <h2 className="eyebrow">SKELETON FILES</h2>
        <span className="muted text-xs">
          {loading ? "Loading…" : selected ? sourceLabel : runs.length}
        </span>
      </div>
      <div className={styles.files}>
        <div className={`source-list ${styles.list}`} aria-label="Saved fits">
          {runs.map((run, index) => {
            const active = run.id === selected?.id;
            return (
              <button
                key={run.id}
                className={`source-item ${styles.file} ${active ? "selected" : ""}`}
                title={run.id + "\n" + run.keypoints_file}
                aria-label={"Open fit " + run.id}
                aria-pressed={active}
                disabled={playing || opening}
                onClick={() => (active ? state.close() : state.open(run.id))}
              >
                <span className="source-index mono">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span>
                  <strong>{run.id}</strong>
                  <small>
                    {run.gender === "female" ? "Female" : "Male"} · v
                    {run.version}
                    {run.fit_strategy === "local_point_cloud" &&
                      " · Local cloud"}
                  </small>
                  <small>
                    Frame {run.frame_id} · Body {run.body_id}
                  </small>
                </span>
                {active && (
                  <span aria-hidden className="source-arrow">
                    ✓
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {!runs.length && !fileError && (
          <p className="hint">{loading ? "Loading files…" : "No saved fits"}</p>
        )}
        {fileError && (
          <p className={styles.error} role="alert">
            {fileError}
          </p>
        )}
      </div>
      <div className={styles.display}>
        <div className="section-divider" />
        <h2 className="eyebrow">DISPLAY LAYERS</h2>
        <div className="layer-controls">
          {fitControls.map(([key, label]) => (
            <label
              key={key}
              className="check-row"
              title={
                key === "cloudB" && !dual
                  ? "Requires a dual-camera result"
                  : undefined
              }
            >
              <input
                type="checkbox"
                checked={layers[key] && (key !== "cloudB" || dual)}
                disabled={key === "cloudB" && !dual}
                onChange={(event) =>
                  onLayersChange({
                    ...layers,
                    [key]: event.currentTarget.checked,
                  })
                }
              />
              {label}
              {(key === "cloudA" || key === "cloudB") && (
                <i
                  aria-hidden="true"
                  className="legend-dot"
                  style={{ backgroundColor: cloudColors[key] }}
                />
              )}
            </label>
          ))}
        </div>
        {cloudMessage && (
          <p role="status" className={styles.cloudMessage}>
            {cloudMessage}
          </p>
        )}
        <button
          className="export-button"
          disabled={!exportFit}
          onClick={exportFit}
        >
          Export fit JSON ↓
        </button>
      </div>
    </aside>
  );
}
