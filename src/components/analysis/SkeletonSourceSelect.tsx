import type { KeypointSourceState } from "@/hooks/useKeypointSources";
import { SourceKindSwitch } from "./KeypointSources";
import styles from "./SkeletonFitPanel.module.css";

// Reserve the suffix for the eight-character result ID and .json extension.
function fileLabel(name: string) {
  const characters = Array.from(name);
  if (characters.length <= 24) return name;
  return (
    characters.slice(0, 10).join("") + "…" + characters.slice(-13).join("")
  );
}

export function SkeletonSourceSelect({
  files,
}: {
  files: KeypointSourceState["files"];
}) {
  const { active, sources, loading, opening, openResource } = files;
  const current = sources.find((source) => source.id === active);
  return (
    <>
      <div className="panel-heading">
        <span className="eyebrow">KEYPOINT JSON</span>
        <SourceKindSwitch files={files} />
      </div>
      <div className="skeleton-source">
        <select
          aria-label="Keypoint JSON"
          className={styles.source}
          title={current?.name}
          value={current?.id ?? ""}
          disabled={opening || !sources.length}
          onChange={(event) => {
            const source = sources.find(
              (item) => item.id === event.target.value,
            );
            if (source) void openResource(source);
          }}
        >
          {!current && (
            <option value="" disabled>
              {loading
                ? "Loading…"
                : sources.length
                  ? "Select a file"
                  : "No keypoint JSON"}
            </option>
          )}
          {sources.map((source) => (
            <option key={source.id} value={source.id} title={source.name}>
              {source.camera_mode === "dual" ? "DUAL · " : ""}
              {fileLabel(source.name)}
            </option>
          ))}
        </select>
        {current && <code className="resource-path">{current.name}</code>}
      </div>
    </>
  );
}
