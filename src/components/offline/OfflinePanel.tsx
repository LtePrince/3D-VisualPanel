"use client";
import { useState } from "react";
import { useSettings } from "@/contexts/SettingsContext";
import { useResources } from "@/hooks/useResources";
import { useJobs } from "@/hooks/useJobs";
import { useUpload } from "@/hooks/useUpload";
import { startInference } from "@/lib/api/jobs";
import { UploadInput } from "@/components/resources/UploadInput";
import { JobList } from "@/components/resources/JobList";
import { PageHeading } from "@/components/layout/PageHeading";
import { isDualSession, jobActive } from "@/types/resources";
import type { Settings } from "@/types/results";
export function OfflinePanel() {
  const { settings, ready } = useSettings();
  return ready ? (
    <OfflineForm
      key={`${settings.serviceUrl}:${settings.resourceDir}`}
      defaults={settings}
    />
  ) : (
    <main className="management-page">
      <PageHeading
        eyebrow="OFFLINE / K4ABT"
        title="RGBD inference"
        description="Loading preferences…"
      />
    </main>
  );
}
function OfflineForm({ defaults }: { defaults: Settings }) {
  const library = useResources(),
    tasks = useJobs();
  const [selected, setSelected] = useState(""),
    [inputKind, setInputKind] = useState<"photo" | "video">("video"),
    [device, setDevice] = useState(defaults.device),
    [gpu, setGpu] = useState(defaults.gpuIndex),
    [limit, setLimit] = useState(defaults.maxFrames),
    [timeout, setTimeout] = useState(defaults.timeoutMs),
    [submitting, setSubmitting] = useState(false),
    [error, setError] = useState("");
  const { upload, progress, cancel } = useUpload(
    library,
    inputKind,
    setError,
    (item) => {
      if (item.kind === "photo" || item.kind === "video") {
        setInputKind(item.kind);
        setSelected(item.path);
      }
    },
  );
  const files = library.media.filter((r) => r.kind === inputKind),
    source = files.find((file) => file.path === selected) ?? files[0],
    path = source?.path ?? "",
    dual = source && isDualSession(source),
    missingCalibration = dual && !source.calibration_id;
  async function analyze(e: React.FormEvent) {
    e.preventDefault();
    if (!path || missingCalibration) return;
    setSubmitting(true);
    setError("");
    try {
      const job = await startInference(defaults, {
        path,
        device,
        gpu,
        limit: inputKind === "video" ? limit : dual ? 0 : 1,
        timeout,
      });
      tasks.update(job);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSubmitting(false);
    }
  }
  return (
    <main className="management-page">
      <PageHeading
        eyebrow="OFFLINE / K4ABT"
        title="RGBD inference"
        description="Add a photo folder or recording, then generate keypoint JSON."
      >
        <button onClick={() => void library.refresh()}>Refresh files</button>
      </PageHeading>
      {(error || library.error || tasks.error) && (
        <p className="error-banner" role="alert">
          {error || library.error || tasks.error}
        </p>
      )}
      <section className="settings-section">
        <UploadInput
          kind={inputKind}
          disabled={progress !== null}
          label={
            inputKind === "photo"
              ? "Upload RGBD photo folder"
              : "Upload RGBD MKV"
          }
          onSelect={upload}
        />
        {progress !== null && (
          <div className="upload-status" role="status">
            Uploading: {progress}%{" "}
            <button onClick={cancel}>Cancel upload</button>
          </div>
        )}
        <p className="hint section-note">
          Select a photo folder in Photo mode or an MKV in Video mode. RGBD
          input requires depth, IR and calibration.
        </p>
      </section>
      <form onSubmit={analyze} className="settings-section">
        <div className="settings-fields input-source-row">
          <label className="field-label">
            Input type
            <select
              value={inputKind}
              disabled={progress !== null}
              onChange={(e) => {
                setInputKind(e.target.value as "photo" | "video");
                setSelected("");
              }}
            >
              <option value="video">Video</option>
              <option value="photo">Photo</option>
            </select>
          </label>
          <label className="field-label">
            RGBD recording
            <select
              value={path}
              onChange={(e) => setSelected(e.target.value)}
              required
            >
              <option value="">Select a {inputKind}</option>
              {files.map((r) => (
                <option key={r.id} value={r.path}>
                  {isDualSession(r) ? "DUAL · " : ""}
                  {r.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="settings-fields section-note">
          <label className="field-label">
            Execution device
            <select
              value={device}
              onChange={(e) => setDevice(e.target.value as Settings["device"])}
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
              value={gpu}
              onChange={(e) => setGpu(Number(e.target.value))}
              required
            />
          </label>
          <label className="field-label">
            Capture limit
            <input
              type="number"
              min={0}
              step={1}
              value={limit === 0 ? "" : limit}
              onChange={(e) => setLimit(Number(e.target.value))}
              placeholder="0 means the full recording."
              disabled={inputKind === "photo"}
            />
          </label>
          <label className="field-label">
            SDK timeout / ms
            <input
              type="number"
              min={1000}
              step={1000}
              value={timeout}
              onChange={(e) => setTimeout(Number(e.target.value))}
              required
            />
          </label>
        </div>
        <p className="hint section-note">
          {missingCalibration
            ? "No matching calibration. Dual-camera fusion requires calibrated cameras."
            : `Results are saved to ${library.directory || defaults.resourceDir}/json/. Files are never overwritten.`}
        </p>
        <button
          className="primary-button"
          disabled={
            !path ||
            missingCalibration ||
            submitting ||
            progress !== null ||
            tasks.jobs.some(jobActive)
          }
        >
          {submitting ? "Starting…" : "Generate keypoints"}
        </button>
      </form>
      <JobList
        jobs={tasks.jobs.filter((j) => j.kind === "inference")}
        onUpdate={tasks.update}
      />
    </main>
  );
}
