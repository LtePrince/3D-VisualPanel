"use client";
import { useState } from "react";
import { useSettings } from "@/contexts/SettingsContext";
import { stopJob } from "@/lib/api/client";
import { RIG_DESTINATIONS } from "@/lib/config";
import { isRigRecording, jobActive, type Job } from "@/types/resources";
import Link from "next/link";

function progress(job: Job) {
  switch (job.kind) {
    case "inference":
      return ` · ${job.captures_read} ${job.camera_mode === "dual" ? "pairs" : "captures"} processed`;
    case "photo":
      return ` · ${job.captures_read}/${job.photo_count ?? 1} photos captured`;
    case "rig_photo":
      return ` · ${job.captures_read}/${job.photo_count ?? 1} photo pairs captured`;
    case "rig_recording":
      return ` · ${job.captures_read} synchronized pairs`;
    default:
      return "";
  }
}

function stopLabel(job: Job) {
  if (job.status === "stopping") return "Stopping…";
  switch (job.kind) {
    case "recording":
    case "rig_recording":
      return "Stop & save recording";
    case "photo":
    case "rig_photo":
      return "Stop photos";
    case "calibration":
      return "Stop camera";
    case "analysis":
      return "Cancel analysis";
    default:
      return "Cancel inference";
  }
}

const resultLinks: Partial<Record<Job["kind"], [string, string]>> = {
  calibration: ["/calibration", "Open calibration"],
  analysis: ["/analysis", "Open analysis"],
  recording: ["/offline", "Analyze recording"],
  photo: ["/offline", "Analyze photo"],
  inference: ["/keypoints-display", "Open keypoints display"],
};

function JobResult({ job }: { job: Job }) {
  if (isRigRecording(job.kind)) {
    if (!job.output_id) return null;
    return (
      <div className="hint">
        <code className="resource-path">
          {job.directory}/{RIG_DESTINATIONS[job.kind]}/{job.filename}/
        </code>
        {job.calibration_id
          ? `Calibration ${job.calibration_id}`
          : "No matching calibration"}
      </div>
    );
  }
  if (
    job.status !== "completed" &&
    !(job.kind === "photo" && !jobActive(job) && job.captures_read > 0)
  )
    return null;
  const link = resultLinks[job.kind];
  if (!link) return null;
  const [href, label] = link;
  return (
    <Link className="text-link" href={href}>
      {label} ↗
    </Link>
  );
}

export function JobStopButton({
  job,
  onUpdate,
  className,
}: {
  job: Job;
  onUpdate: (job: Job) => void;
  className?: string;
}) {
  const { settings } = useSettings();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function stop() {
    if (pending || job.status !== "running") return;
    setPending(true);
    setError("");
    try {
      onUpdate(await stopJob(settings, job.id));
    } catch (e) {
      setError(String(e));
    } finally {
      setPending(false);
    }
  }
  return (
    <>
      <button
        type="button"
        className={className}
        disabled={pending || job.status === "stopping"}
        onClick={stop}
      >
        {stopLabel(job)}
      </button>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

export function JobList({
  jobs,
  onUpdate,
}: {
  jobs: Job[];
  onUpdate: (job: Job) => void;
}) {
  return (
    <section className="job-list">
      <div className="section-heading">
        <h2>Jobs</h2>
        <span className="hint">
          One capture, inference or analysis at a time.
        </span>
      </div>
      {jobs.map((job) => (
        <article key={job.id} className="job-card">
          <div className="job-heading">
            <strong>{job.filename}</strong>
            <span
              className={`chip ${job.status === "failed" ? "error-text" : ""}`}
            >
              {job.status.toUpperCase()}
            </span>
          </div>
          <p className="hint mono">
            {job.kind.replace("rig_", "dual ").toUpperCase()} ·{" "}
            {job.elapsed_seconds.toFixed(1)} s{progress(job)}
          </p>
          {job.error && (
            <p className="error-text" role="alert">
              {job.error}
            </p>
          )}
          {jobActive(job) && !isRigRecording(job.kind) && (
            <JobStopButton job={job} onUpdate={onUpdate} />
          )}
          <JobResult job={job} />
        </article>
      ))}
      {!jobs.length && <p className="hint">No jobs in this service session.</p>}
    </section>
  );
}
