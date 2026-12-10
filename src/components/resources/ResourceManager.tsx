"use client";
import { useEffect, useRef, useState } from "react";
import { useResources } from "@/hooks/useResources";
import { uploadSelection } from "@/lib/api/client";
import { UploadInput } from "./UploadInput";
import { ResourceList } from "./ResourceList";
import { PageHeading } from "@/components/layout/PageHeading";
import type { Resource } from "@/types/resources";
export function ResourceManager() {
  const library = useResources(),
    [showHidden, setShowHidden] = useState(false),
    [kind, setKind] = useState<Resource["kind"]>("json"),
    [path, setPath] = useState(""),
    [error, setError] = useState(""),
    [progress, setProgress] = useState<number | null>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  async function addReference(e: React.FormEvent) {
    e.preventDefault();
    try {
      await library.reference(path, kind);
      setPath("");
      setError("");
    } catch (e) {
      setError(String(e));
    }
  }
  async function addFile(files: File[]) {
    if (!files.length) return;
    controller.current = new AbortController();
    setProgress(0);
    setError("");
    try {
      const item = await uploadSelection(
        library.settings,
        files,
        kind,
        controller.current.signal,
        setProgress,
      );
      setKind(item.kind);
      await library.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setProgress(null);
    }
  }
  const items = (showHidden ? library.items : library.visible).filter(
    (r) => r.kind === kind,
  );
  return (
    <main className="management-page">
      <PageHeading
        eyebrow="WORKSPACE / LIBRARY"
        title="Resources"
        description={
          <>
            JSON, masks, RGBD photos and recordings in{" "}
            {library.directory || library.settings.resourceDir}.
          </>
        }
      >
        <button onClick={() => void library.refresh()}>Refresh</button>
      </PageHeading>
      {(error || library.error) && (
        <p className="error-banner" role="alert">
          {error || library.error}
        </p>
      )}
      <section className="settings-section">
        <div className="resource-toolbar">
          <label className="field-label">
            File type
            <select
              value={kind}
              disabled={progress !== null}
              onChange={(e) => setKind(e.target.value as Resource["kind"])}
            >
              <option value="json">Skeleton JSON</option>
              <option value="video">RGBD videos</option>
              <option value="photo">RGBD photos</option>
              <option value="masks">Masks</option>
            </select>
          </label>
          <label className="check-row">
            <input
              type="checkbox"
              checked={showHidden}
              onChange={(e) => setShowHidden(e.target.checked)}
            />
            Show removed items
          </label>
          <button
            onClick={() => {
              try {
                library.restore();
              } catch (e) {
                setError(String(e));
              }
            }}
          >
            Restore all to list
          </button>
          <UploadInput
            kind={kind}
            disabled={progress !== null}
            onSelect={(files) => void addFile(files)}
          />
        </div>
        {progress !== null && (
          <div className="upload-status" role="status">
            Uploading: {progress}%{" "}
            <button onClick={() => controller.current?.abort()}>
              Cancel upload
            </button>
          </div>
        )}
        {
          <>
            <form onSubmit={addReference} className="reference-form">
              <label className="field-label">
                Reference an existing{" "}
                {kind === "masks"
                  ? "masks folder"
                  : kind === "photo"
                    ? "photo folder"
                    : kind === "video"
                      ? "MKV"
                      : "JSON"}{" "}
                path visible to PDSE
                <input
                  value={path}
                  onChange={(e) => setPath(e.target.value)}
                  placeholder={
                    kind === "masks"
                      ? "/workspace/3D-PDSE/outputs/masks/source-masks-id"
                      : kind === "photo"
                        ? "/workspace/3D-PDSE/outputs/photos/photo-name"
                        : kind === "video"
                          ? "/workspace/reference/recording.mkv"
                          : "/workspace/reference/results.json"
                  }
                  required
                />
              </label>
              <button type="submit">Add reference</button>
            </form>
            <p className="hint">
              References and removed-list entries are saved only in this
              browser. Adding a path does not copy or move that file.
            </p>
          </>
        }
      </section>
      <ResourceList
        items={items}
        settings={library.settings}
        hidden={library.hidden}
        loading={library.loading}
        hide={library.hide}
        restore={library.restore}
        onError={setError}
        onDeleted={(item) => {
          library.removeReference(item.path);
          void library.refresh();
        }}
      />
      {library.references.length > 0 && (
        <section className="settings-section reference-list">
          <h2>Browser references</h2>
          {library.references.map((ref) => (
            <div key={ref}>
              <code>{ref}</code>
              <button
                onClick={() => {
                  try {
                    library.removeReference(ref);
                  } catch (e) {
                    setError(String(e));
                  }
                }}
              >
                Remove reference
              </button>
            </div>
          ))}
        </section>
      )}
    </main>
  );
}
