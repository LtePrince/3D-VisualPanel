"use client";
import type { Resource } from "@/types/resources";
import type { Settings } from "@/types/results";
import { fileSize, downloadUrl } from "@/lib/resources";
import { ResourceActions } from "./ResourceActions";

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
              <span className="chip">
                {item.kind === "json"
                  ? "JSON"
                  : item.kind === "masks"
                    ? "MASKS"
                    : item.kind === "photo"
                      ? "RGBD PHOTO"
                      : "RGBD MKV"}
              </span>
              <h2>{item.name}</h2>
              {hidden.includes(item.id) && (
                <span className="chip">REMOVED</span>
              )}
              {item.external && <span className="chip">REFERENCE</span>}
              {item.mask_status === "partial" && (
                <span className="chip">PARTIAL</span>
              )}
            </div>
            <code className="resource-path">{item.path}</code>
            <p className="hint">
              {fileSize(item.size)} ·{" "}
              {new Date(item.modified * 1000).toLocaleString()}
              {item.frames !== undefined ? ` · ${item.frames} captures` : ""}
            </p>
            {!item.valid && <p className="error-text">{item.error}</p>}
          </div>
          <div className="resource-card-controls">
            <a
              className="button-link"
              href={downloadUrl(
                item,
                settings.serviceUrl,
                settings.resourceDir,
              )}
            >
              Download
            </a>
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
