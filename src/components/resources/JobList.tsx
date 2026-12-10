"use client";
import { useState } from "react";
import { useSettings } from "@/contexts/SettingsContext";
import { stopJob } from "@/lib/api/client";
import { jobActive, type Job } from "@/types/resources";
import Link from "next/link";
export function JobList({
  jobs,
  onUpdate,
}: {
  jobs: Job[];
  onUpdate: (job: Job) => void;
}) {
  const { settings } = useSettings(),
    [error, setError] = useState("");
  async function stop(id: string) {
    try {
      onUpdate(await stopJob(settings, id));
      setError("");
    } catch (e) {
      setError(String(e));
    }
  }
  return (
    <section className="job-list">
      <div className="section-heading">
        <h2>Jobs</h2>
        <span className="hint">
          One capture, inference or analysis at a time.
        </span>
      </div>
      {error && (
        <p className="error-banner" role="alert">
          {error}
        </p>
      )}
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
            {job.kind.toUpperCase()} · {job.elapsed_seconds.toFixed(1)} s
            {job.kind === "inference"
              ? ` · ${job.captures_read} captures processed`
              : job.kind === "photo"
                ? ` · ${job.captures_read}/${job.photo_count ?? 1} photos captured`
                : ""}
          </p>
          {job.error && (
            <p className="error-text" role="alert">
              {job.error}
            </p>
          )}
          {jobActive(job) && (
            <button
              disabled={job.status === "stopping"}
              onClick={() => void stop(job.id)}
            >
              {job.status === "stopping"
                ? "Stopping…"
                : job.kind === "recording"
                  ? "Stop & save recording"
                  : job.kind === "photo"
                    ? "Stop photos"
                    : job.kind === "calibration"
                      ? "Stop camera"
                      : job.kind === "analysis"
                        ? "Cancel analysis"
                        : "Cancel inference"}
            </button>
          )}
          {(job.status === "completed" ||
            (job.kind === "photo" &&
              !jobActive(job) &&
              job.captures_read > 0)) && (
            <Link
              className="text-link"
              href={
                job.kind === "calibration"
                  ? "/calibration"
                  : job.kind === "analysis"
                    ? "/analysis"
                    : job.kind !== "inference"
                      ? "/offline"
                      : "/keypoints-display"
              }
            >
              {job.kind === "calibration"
                ? "Open calibration"
                : job.kind === "analysis"
                  ? "Open analysis"
                  : job.kind !== "inference"
                    ? job.kind === "photo"
                      ? "Analyze photo"
                      : "Analyze recording"
                    : "Open keypoints display"}{" "}
              ↗
            </Link>
          )}
        </article>
      ))}
      {!jobs.length && <p className="hint">No jobs in this service session.</p>}
    </section>
  );
}
