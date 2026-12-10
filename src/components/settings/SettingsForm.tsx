"use client";
import { useState } from "react";
import { useSettings } from "@/contexts/SettingsContext";
import { DEFAULT_SETTINGS } from "@/lib/config";
import type { Settings } from "@/types/results";
import { PageHeading } from "@/components/layout/PageHeading";
export function SettingsForm() {
  const { settings, save, ready } = useSettings();
  return ready ? (
    <SettingsFields initial={settings} save={save} />
  ) : (
    <main className="settings-page">
      <PageHeading
        eyebrow="WORKSPACE / PREFERENCES"
        title="Settings"
        description="Loading preferences…"
      />
    </main>
  );
}
function SettingsFields({
  initial,
  save,
}: {
  initial: Settings;
  save: (value: Settings) => void;
}) {
  const [draft, setDraft] = useState(initial),
    [message, setMessage] = useState(""),
    [error, setError] = useState("");
  function field<K extends keyof Settings>(key: K, value: Settings[K]) {
    setDraft((v) => ({ ...v, [key]: value }));
    setMessage("");
    setError("");
  }
  function submit(e: React.FormEvent) {
    e.preventDefault();
    try {
      save(draft);
      setMessage("Preferences saved to this browser.");
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save preferences.");
    }
  }
  return (
    <main className="settings-page">
      <PageHeading
        eyebrow="WORKSPACE / PREFERENCES"
        title="Settings"
        description="A few defaults. A focused workspace."
      >
        <span className="chip">BROWSER LOCAL</span>
      </PageHeading>
      <form onSubmit={submit}>
        <section className="settings-section">
          <div className="settings-section-heading">
            <span className="mono muted">01</span>
            <div>
              <h2>Viewer</h2>
              <p>Default layers and quality filtering for keypoint playback.</p>
            </div>
          </div>
          <div className="settings-fields">
            <div className="settings-checks">
              {(
                [
                  ["showPoints", "Show keypoints"],
                  ["showBones", "Show bone connections"],
                  ["showGrid", "Show reference grid"],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="check-row">
                  <input
                    type="checkbox"
                    checked={draft[key]}
                    onChange={(e) => field(key, e.target.checked)}
                  />
                  {label}
                </label>
              ))}
            </div>
            <label className="field-label">
              Minimum confidence
              <select
                value={draft.minConfidence}
                onChange={(e) => field("minConfidence", Number(e.target.value))}
              >
                <option value={0}>Show all levels</option>
                <option value={1}>LOW and above</option>
                <option value={2}>MEDIUM and above</option>
                <option value={3}>HIGH only</option>
              </select>
              <small>
                Unknown confidence remains visible and labeled unknown.
              </small>
            </label>
          </div>
        </section>
        <section className="settings-section">
          <div className="settings-section-heading">
            <span className="mono muted">02</span>
            <div>
              <h2>Service</h2>
              <p>Connect to PDSE and choose its resource directory.</p>
            </div>
          </div>
          <label className="field-label">
            PDSE service URL
            <input
              type="url"
              value={draft.serviceUrl}
              onChange={(e) => field("serviceUrl", e.target.value)}
              required
              placeholder="http://localhost:8000"
            />
            <small>
              Use the host address published for the PDSE container.
            </small>
          </label>
          <label className="field-label section-note">
            Default resource directory
            <input
              value={draft.resourceDir}
              onChange={(e) => field("resourceDir", e.target.value)}
              placeholder="outputs"
              required
            />
            <small>
              Backend path. Relative paths resolve from the PDSE repository.
              JSON and videos are stored in json/ and videos/.
            </small>
          </label>
        </section>
        <section className="settings-section">
          <div className="settings-section-heading">
            <span className="mono muted">03</span>
            <div>
              <h2>Inference defaults</h2>
              <p>Defaults used when submitting offline RGBD inference.</p>
            </div>
          </div>
          <div className="settings-fields">
            <label className="field-label">
              Execution device
              <select
                value={draft.device}
                onChange={(e) =>
                  field("device", e.target.value as Settings["device"])
                }
              >
                <option value="cuda">CUDA</option>
                <option value="cpu">CPU</option>
              </select>
            </label>
            <label className="field-label">
              GPU index
              <input
                type="number"
                min={0}
                step={1}
                value={draft.gpuIndex}
                onChange={(e) => field("gpuIndex", Number(e.target.value))}
                required
              />
            </label>
            <label className="field-label">
              SDK timeout / ms
              <input
                type="number"
                min={1000}
                step={1000}
                value={draft.timeoutMs}
                onChange={(e) => field("timeoutMs", Number(e.target.value))}
                required
              />
            </label>
            <label className="field-label">
              Capture limit
              <input
                type="number"
                min={0}
                step={1}
                value={draft.maxFrames === 0 ? "" : draft.maxFrames}
                placeholder="0 means the full recording."
                onChange={(e) => field("maxFrames", Number(e.target.value))}
              />
            </label>
          </div>
        </section>
        {error && (
          <div className="error-banner" role="alert">
            {error}
          </div>
        )}
        <div className="settings-footer">
          <button
            type="button"
            onClick={() => {
              setDraft(DEFAULT_SETTINGS);
              setMessage("Defaults restored in the form. Save to apply.");
            }}
          >
            Restore defaults
          </button>
          <span className="save-status" role="status">
            {message}
          </span>
          <button className="primary-button" type="submit">
            Save preferences
          </button>
        </div>
      </form>
    </main>
  );
}
