import type { ReactNode } from "react";
import Link from "next/link";
import type { KeypointSourceState } from "@/hooks/useKeypointSources";
import { downloadResult } from "@/lib/export/download";

function captureSummary(
  dual: boolean,
  kind: "video" | "photo",
  count?: number,
) {
  if (dual) return `DUAL · ${count ?? "?"} ${count === 1 ? "pair" : "pairs"}`;
  return kind === "photo" ? "1 photo" : `${count ?? "?"} captures`;
}

function SourceRows({
  files,
  item,
  number,
  dual,
  count,
  suffix,
  open,
  remove,
}: {
  files: KeypointSourceState["files"];
  item: { id: string; name: string };
  number?: number;
  dual: boolean;
  count?: number;
  suffix: string;
  open: () => void;
  remove: () => void;
}) {
  const { active, photoPairs, frameIndex, selectPhoto, viewKind } = files;
  // Show a loaded burst in the existing file list. Removing it still hides one JSON.
  const pairs = item.id === active ? photoPairs : null;
  return (pairs ?? [null]).map((frame, index) => {
    const selected = item.id === active && (!frame || index === frameIndex);
    return (
      <div className="source-row" key={index}>
        <button
          className={`source-item ${selected ? "selected" : ""}`}
          aria-pressed={selected}
          onClick={frame ? () => selectPhoto(index) : open}
        >
          <span className={number ? "source-index mono" : "source-index"}>
            {number ? String(number).padStart(2, "0") : "L"}
          </span>
          <span>
            <strong>{item.name}</strong>
            <small>
              {frame
                ? `DUAL · Pair ${frame.pairIndex} · Frame ${frame.id}`
                : captureSummary(dual, viewKind, count)}
              {suffix}
            </small>
          </span>
        </button>
        {index === 0 && (
          <button
            className="source-hide"
            aria-label={`Remove ${item.name} from list`}
            onClick={remove}
          >
            ×
          </button>
        )}
      </div>
    );
  });
}

export function SourceKindSwitch({
  files,
}: {
  files: KeypointSourceState["files"];
}) {
  const { viewKind, switchKind } = files;
  return (
    <button
      className="capture-switch source-kind-switch"
      role="switch"
      aria-label="Photo results"
      aria-checked={viewKind === "photo"}
      onClick={() => switchKind(viewKind === "video" ? "photo" : "video")}
    >
      <span className={viewKind === "video" ? "active" : ""}>Videos</span>
      <span className={viewKind === "photo" ? "active" : ""}>Photos</span>
    </button>
  );
}

export function KeypointSources({
  files,
  children,
}: {
  files: KeypointSourceState["files"];
  children: ReactNode;
}) {
  const {
    directory,
    loading,
    viewKind,
    sources,
    local,
    opening,
    path,
    setPath,
    input,
    openFiles,
    reference,
    openResource,
    hide,
    activate,
    removeLoaded,
  } = files;
  return (
    <aside className="source-panel">
      <div className="panel-heading">
        <span className="eyebrow">SKELETON JSON</span>
        <SourceKindSwitch files={files} />
      </div>
      <div className="source-content">
        <div className="resource-directory mono">{directory}</div>
        <details className="add-source">
          <summary>Add JSON</summary>
          <form onSubmit={reference}>
            <label className="field-label">
              Backend file path
              <input
                value={path}
                onChange={(e) => setPath(e.target.value)}
                placeholder="/workspace/reference/result.json"
                required
              />
            </label>
            <button type="submit">Add reference</button>
          </form>
          <input
            ref={input}
            hidden
            type="file"
            accept=".json,application/json"
            multiple
            aria-label="Open keypoint JSON files"
            onChange={(e) => void openFiles(e.target.files)}
          />
          <button onClick={() => input.current?.click()}>
            Open local JSON
          </button>
          <p className="hint">
            References and hidden items stay in this browser. Local imports are
            kept in memory.
          </p>
        </details>
        <div className="source-list" aria-label="Loaded results">
          {sources.map((item, i) => (
            <SourceRows
              key={item.id}
              files={files}
              item={item}
              number={i + 1}
              dual={item.camera_mode === "dual"}
              count={item.frames}
              suffix={item.external ? " · reference" : ""}
              open={() => void openResource(item)}
              remove={() => hide(item.id)}
            />
          ))}
          {local.map((item) => (
            <SourceRows
              key={item.id}
              files={files}
              item={item}
              dual={!!item.rig}
              count={item.frames.length}
              suffix=" · local"
              open={() => activate(item)}
              remove={() => removeLoaded(item.id)}
            />
          ))}
        </div>
        {loading && <p className="hint">Loading resource directory…</p>}
        {!loading && !sources.length && !local.length && (
          <p className="hint">
            No visible {viewKind} skeleton JSON. Add a reference, open a local
            JSON, or generate results from an RGBD{" "}
            {viewKind === "photo" ? "photo" : "recording"}.
          </p>
        )}
        {opening && <p role="status">Opening result…</p>}
        {children}
      </div>
    </aside>
  );
}

export function KeypointLayerControls({
  state,
}: {
  state: KeypointSourceState;
}) {
  const { display, setOverrides } = state;
  return (
    <>
      <div className="section-divider" />
      <h2 className="eyebrow">DISPLAY LAYERS</h2>
      <div className="layer-controls">
        {(
          [
            ["showPoints", "Keypoints"],
            ["showBones", "Bone connections"],
            ["showGrid", "Reference grid"],
          ] as const
        ).map(([key, label]) => (
          <label key={key} className="check-row">
            <input
              type="checkbox"
              checked={display[key]}
              onChange={(e) =>
                setOverrides((v) => ({
                  ...v,
                  [key]: e.target.checked,
                }))
              }
            />
            {label}
          </label>
        ))}
      </div>
    </>
  );
}

export function KeypointLayers({ state }: { state: KeypointSourceState }) {
  const { recording } = state;
  if (!recording) return null;
  return (
    <>
      <KeypointLayerControls state={state} />
      <button
        className="export-button"
        onClick={() => downloadResult(recording.raw, recording.name)}
      >
        Export result JSON ↓
      </button>
    </>
  );
}

export function EmptyViewer() {
  return (
    <div className="viewer-placeholder">
      <span className="empty-cross">＋</span>
      <h2>Select a skeleton result</h2>
      <p>Connect PDSE to read your resource directory, or open a local JSON.</p>
      <Link href="/settings">Service & resource settings ↗</Link>
    </div>
  );
}
