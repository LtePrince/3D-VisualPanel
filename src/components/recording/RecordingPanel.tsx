"use client";
import { useState } from "react";
import { useResources } from "@/hooks/useResources";
import { useJobs } from "@/hooks/useJobs";
import { api } from "@/lib/api/client";
import { JobList } from "@/components/resources/JobList";
import { RecordingPreview } from "@/components/recording/RecordingPreview";
import { PageHeading } from "@/components/layout/PageHeading";
import { jobActive, type Job } from "@/types/resources";
export function RecordingPanel() {
  const library = useResources(),
    tasks = useJobs();
  const [name, setName] = useState("femto-bolt"),
    [photo, setPhoto] = useState(false),
    [delay, setDelay] = useState(0),
    [count, setCount] = useState(1),
    [duration, setDuration] = useState(20),
    [color, setColor] = useState("720p"),
    [depth, setDepth] = useState("NFOV_UNBINNED"),
    [fps, setFps] = useState(15),
    [submitting, setSubmitting] = useState(false),
    [error, setError] = useState("");
  const previewJob =
    tasks.jobs.find(
      (job) =>
        (job.kind === "recording" || job.kind === "photo") && jobActive(job),
    ) ??
    tasks.jobs.find(
      (job) => job.kind === "photo" && !jobActive(job) && !!job.preview_until,
    );
  const frameRates = depth === "WFOV_UNBINNED" ? [5, 15] : [5, 15, 30];
  async function start(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const job = await api<Job>(
        library.settings,
        photo ? "/jobs/photo" : "/jobs/recording",
        {
          method: "POST",
          body: JSON.stringify(
            photo
              ? { name, delay, count, color, depth }
              : { name, duration, color, depth, fps },
          ),
        },
      );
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
        eyebrow="CAMERA / FEMTO BOLT"
        title="RGBD recording"
        description="Capture RGBD photos or record RGB, depth and infrared to a calibrated MKV."
      />
      {(error || tasks.error) && (
        <p className="error-banner" role="alert">
          {error || tasks.error}
        </p>
      )}
      <div className="recording-layout">
        <form className="settings-section recording-form" onSubmit={start}>
          <div className="capture-controls">
            <h2>{photo ? "Take photo" : "Start recording"}</h2>
            <button
              type="button"
              role="switch"
              aria-label="Photo mode"
              aria-checked={photo}
              className="capture-switch"
              onClick={() => setPhoto(!photo)}
            >
              <span className={!photo ? "active" : ""}>Video</span>
              <span className={photo ? "active" : ""}>Photo</span>
            </button>
          </div>
          <div className="settings-fields">
            <label className="field-label">
              {photo ? "Photo name" : "Recording name"}
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                maxLength={100}
              />
            </label>
            <label className="field-label">
              {photo
                ? "Capture interval / seconds"
                : "Wall-clock duration / seconds"}
              <input
                type="number"
                min={photo ? 0 : 1}
                max={photo ? 300 : 3600}
                value={photo ? delay : duration}
                onChange={(e) =>
                  photo
                    ? setDelay(Number(e.target.value))
                    : setDuration(Number(e.target.value))
                }
                required
              />
            </label>
            <label className="field-label">
              Color resolution
              <select value={color} onChange={(e) => setColor(e.target.value)}>
                <option>720p</option>
                <option>1080p</option>
              </select>
            </label>
            <label className="field-label">
              Depth mode
              <select
                value={depth}
                onChange={(e) => {
                  const mode = e.target.value;
                  setDepth(mode);
                  if (mode === "WFOV_UNBINNED" && fps === 30) setFps(15);
                }}
              >
                <option>NFOV_UNBINNED</option>
                <option>NFOV_2X2BINNED</option>
                <option>WFOV_2X2BINNED</option>
                <option>WFOV_UNBINNED</option>
              </select>
            </label>
            {photo ? (
              <label className="field-label">
                Photo count
                <input
                  type="number"
                  min={1}
                  max={1000}
                  step={1}
                  value={count}
                  onChange={(e) => setCount(Number(e.target.value))}
                  required
                />
              </label>
            ) : (
              <label className="field-label">
                Frame rate
                <select
                  value={fps}
                  onChange={(e) => setFps(Number(e.target.value))}
                >
                  {frameRates.map((v) => (
                    <option key={v} value={v}>
                      {v} FPS
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="field-label">
              Destination
              <code className="resource-path">
                {library.directory || library.settings.resourceDir}/
                {photo ? "photos" : "videos"}/
              </code>
            </div>
          </div>
          <p className="hint section-note">
            {photo ? (
              "After camera warmup, capture at the selected interval. Each photo is saved in its own numbered folder. The last preview stays visible for 10 seconds."
            ) : (
              <>
                Startup is included in the duration, so the saved video may be
                shorter. Stop & save closes the recorder before publishing a
                usable RGBD file.
              </>
            )}
          </p>
          <button
            className="primary-button"
            disabled={submitting || tasks.jobs.some(jobActive)}
          >
            {submitting
              ? "Starting…"
              : photo
                ? "Take photo"
                : "Start recording"}
          </button>
        </form>
        <RecordingPreview
          key={`${previewJob?.id ?? "idle"}:${previewJob?.status ?? "idle"}`}
          job={previewJob}
          settings={library.settings}
        />
      </div>
      <JobList
        jobs={tasks.jobs.filter(
          (j) => j.kind === "recording" || j.kind === "photo",
        )}
        onUpdate={tasks.update}
      />
    </main>
  );
}
