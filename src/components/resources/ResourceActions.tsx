"use client";
import { useState } from "react";
import { deleteResource } from "@/lib/api/client";
import type { Resource } from "@/types/resources";
import type { Settings } from "@/types/results";

function deletionDetails(item: Resource) {
  if (item.camera_mode === "dual") {
    if (!item.valid || !item.serial_a || !item.serial_b) return null;
    const media =
      item.kind === "video"
        ? "both MKV files, the frame pair index and the session manifest"
        : "all photo pairs, including RGB, depth, IR and metadata files";
    return {
      label: "Delete session",
      title: "Delete the entire dual-camera session permanently?",
      contents: `${media} for both cameras, A (${item.serial_a}) and B (${item.serial_b})`,
      unit: "session",
    };
  }
  if (item.kind === "masks")
    return {
      label: "Delete masks",
      title: "Delete this masks group permanently?",
      contents: "masks index and all indexed mask frames",
      unit: "masks",
    };
  if (item.kind === "photo")
    return {
      label: "Delete photo",
      title: "Delete this photo and all its data permanently?",
      contents: "RGB, depth, IR and metadata files",
      unit: "file",
    };
  return {
    label: "Delete file",
    title: "Delete this file permanently?",
    contents: "file",
    unit: "file",
  };
}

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
  const deletion = deletionDetails(item);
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
      {deletion && (
        <button
          className="danger-button"
          onClick={() => setConfirm(true)}
          disabled={busy}
        >
          {deletion.label}
        </button>
      )}
      {deletion && confirm && (
        <div
          className="delete-confirm"
          role="dialog"
          aria-label={`Delete ${item.name}`}
        >
          <strong>{deletion.title}</strong>
          <code>{item.path}</code>
          <p>
            This deletes {item.camera_mode === "dual" ? "" : "the actual "}
            {item.external ? "referenced " : ""}
            {deletion.contents}. It cannot be undone.
          </p>
          <div>
            <button onClick={() => setConfirm(false)} disabled={busy}>
              Keep {deletion.unit}
            </button>
            <button
              className="danger-button"
              onClick={() => void remove()}
              disabled={busy}
            >
              {busy ? "Deleting…" : `Confirm ${deletion.unit} deletion`}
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
