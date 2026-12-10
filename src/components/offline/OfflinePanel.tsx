"use client";
import { useEffect, useRef, useState } from "react";
import { useSettings } from "@/contexts/SettingsContext";
import { useResources } from "@/hooks/useResources";
import { useJobs } from "@/hooks/useJobs";
import { api, uploadSelection } from "@/lib/api/client";
import { UploadInput } from "@/components/resources/UploadInput";
import { JobList } from "@/components/resources/JobList";
import { PageHeading } from "@/components/layout/PageHeading";
import { jobActive, type Job } from "@/types/resources";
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
    [progress, setProgress] = useState<number | null>(null),
    [submitting, setSubmitting] = useState(false),
    [error, setError] = useState("");
  const uploadController = useRef<AbortController | null>(null);
  useEffect(() => () => uploadController.current?.abort(), []);
  const files = library.visible.filter((r) => r.kind === inputKind && r.valid),
    path = files.some((file) => file.path === selected)
      ? selected
      : files[0]?.path || "";
  async function add(files: File[]) {
    if (!files.length) return;
    uploadController.current = new AbortController();
    setProgress(0);
    setError("");
    try {
      const item = await uploadSelection(
        defaults,
        files,
        inputKind,
        uploadController.current.signal,
        setProgress,
      );
      await library.refresh();
      setInputKind(item.kind as "video" | "photo");
      setSelected(item.path);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setProgress(null);
    }
  }
  async function analyze(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const job = await api<Job>(defaults, "/jobs/inference", {
        method: "POST",
        body: JSON.stringify({
          path,
          device,
          gpu_index: gpu,
          max_frames: inputKind === "photo" ? 1 : limit,
          timeout_ms: timeout,
        }),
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
          onSelect={(files) => void add(files)}
        />
        {progress !== null && (
          <div className="upload-status" role="status">
            Uploading: {progress}%{" "}
            <button onClick={() => uploadController.current?.abort()}>
              Cancel upload
            </button>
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
          Results are saved to {library.directory || defaults.resourceDir}
          /json/. Files are never overwritten.
        </p>
        <button
          className="primary-button"
          disabled={
            !path ||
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
