"use client";
import { isDualSession, type Resource } from "@/types/resources";
import type { Settings } from "@/types/results";
import { fileSize } from "@/lib/resources";
import { resourceFileUrl } from "@/lib/api/client";
import { ResourceActions } from "./ResourceActions";

const resourceLabels = {
  json: "JSON",
  masks: "MASKS",
  photo: "RGBD PHOTO",
  video: "RGBD MKV",
};

function frameCount(item: Resource) {
  if (item.frames === undefined) return "";
  const unit = item.camera_mode === "dual" ? "pair" : "capture";
  return ` · ${item.frames} ${unit}${item.frames === 1 ? "" : "s"}`;
}

type Props = {
  items: Resource[];
  settings: Settings;
  hidden: string[];
  loading: boolean;
  hide: (id: string) => void;
  restore: (id: string) => void;
  onDeleted: (item: Resource) => void;
  onError: (message: string) => void;
};

export function ResourceList({
  items,
  settings,
  hidden,
  loading,
  hide,
  restore,
  onDeleted,
  onError,
}: Props) {
  return (
    <section className="resource-table" aria-label="Resource files">
      {items.map((item) => (
        <article className="resource-card" key={item.id}>
          <div>
            <div className="resource-card-title">
              <span className="chip">{resourceLabels[item.kind]}</span>
              {item.camera_mode === "dual" && (
                <span className="chip">
                  DUAL
                  {item.kind === "masks" && item.camera
                    ? ` · ${item.camera.toUpperCase()}`
                    : ""}
                </span>
              )}
              <h2>{item.name}</h2>
              {hidden.includes(item.id) && (
                <span className="chip">REMOVED</span>
              )}
              {item.external && <span className="chip">REFERENCE</span>}
              {(item.mask_status === "partial" ||
                (isDualSession(item) && item.complete === false)) && (
                <span className="chip">PARTIAL</span>
              )}
            </div>
            <code className="resource-path">{item.path}</code>
            <p className="hint">
              {fileSize(item.size)} ·{" "}
              {new Date(item.modified * 1000).toLocaleString()}
              {frameCount(item)}
            </p>
            {isDualSession(item) && item.valid && (
              <p className="hint resource-cameras">
                <span>A · {item.serial_a}</span>
                <span>B · {item.serial_b}</span>
                <span>
                  {item.calibration_id
                    ? `Calibration ${item.calibration_id}`
                    : "No matching calibration"}
                </span>
              </p>
            )}
            {!item.valid && <p className="error-text">{item.error}</p>}
          </div>
          <div className="resource-card-controls">
            {(!isDualSession(item) || item.valid) && (
              <a
                className="button-link"
                href={resourceFileUrl(settings, item.path)}
              >
                {isDualSession(item) ? "Download ZIP" : "Download"}
              </a>
            )}
            {hidden.includes(item.id) && (
              <button
                onClick={() => {
                  try {
                    restore(item.id);
                  } catch (e) {
                    onError(String(e));
                  }
                }}
              >
                Restore to list
              </button>
            )}
            <ResourceActions
              item={item}
              settings={settings}
              hide={() => hide(item.id)}
              onDeleted={() => onDeleted(item)}
            />
          </div>
        </article>
      ))}
      {!items.length && (
        <div className="empty-resource">
          {loading ? "Loading resources…" : "No resources match this view."}
        </div>
      )}
    </section>
  );
}
