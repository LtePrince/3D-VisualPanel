"use client";
import { useState } from "react";
import { deleteResource } from "@/lib/api/client";
import type { Resource } from "@/types/resources";
import type { Settings } from "@/types/results";
export function ResourceActions({
  item,
  settings,
  hide,
  onDeleted,
}: {
  item: Resource;
  settings: Settings;
  hide: () => void;
  onDeleted: () => void;
}) {
  const [confirm, setConfirm] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function remove() {
    setBusy(true);
    setError("");
    try {
      await deleteResource(settings, item.path);
      setConfirm(false);
      onDeleted();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="resource-actions">
      <button
        onClick={() => {
          try {
            hide();
          } catch (e) {
            setError(String(e));
          }
        }}
        disabled={busy}
      >
        Remove from list
      </button>
      <button
        className="danger-button"
        onClick={() => setConfirm(true)}
        disabled={busy}
      >
        {item.kind === "masks"
          ? "Delete masks"
          : item.kind === "photo"
            ? "Delete photo"
            : "Delete file"}
      </button>
      {confirm && (
        <div
          className="delete-confirm"
          role="dialog"
          aria-label={`Delete ${item.name}`}
        >
          <strong>
            {item.kind === "masks"
              ? "Delete this masks group permanently?"
              : item.kind === "photo"
                ? "Delete this photo and all its data permanently?"
                : "Delete this file permanently?"}
          </strong>
          <code>{item.path}</code>
          <p>
            This deletes the actual {item.external ? "referenced " : ""}
            {item.kind === "masks"
              ? "masks index and all indexed mask frames"
              : item.kind === "photo"
                ? "RGB, depth, IR and metadata files"
                : "file"}
            . It cannot be undone.
          </p>
          <div>
            <button onClick={() => setConfirm(false)} disabled={busy}>
              {item.kind === "masks" ? "Keep masks" : "Keep file"}
            </button>
            <button
              className="danger-button"
              onClick={() => void remove()}
              disabled={busy}
            >
              {busy
                ? "Deleting…"
                : item.kind === "masks"
                  ? "Confirm masks deletion"
                  : "Confirm file deletion"}
            </button>
          </div>
        </div>
      )}
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
