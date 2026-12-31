"use client";
import Image from "next/image";
import { RigPreviewPanel } from "@/components/calibration/RigPreviewPanel";
import { useRecordingPreview } from "@/hooks/useRgbPreview";
import { useRigPreview } from "@/hooks/useRigPreview";
import type { Settings } from "@/types/results";
import type { Job } from "@/types/resources";

type PreviewProps = {
  job?: Job;
  settings: Settings;
};

export function RigRecordingPreview({ job, settings }: PreviewProps) {
  const snapshot = useRigPreview(
    settings,
    job?.status === "running" ? job.id : undefined,
  );
  return (
    <RigPreviewPanel
      recording
      rig={{
        active: job,
        job,
        pending: undefined,
        live: snapshot?.data,
        waiting: snapshot?.waiting,
        error: snapshot?.error,
      }}
    />
  );
}

export function RecordingPreview({ job, settings }: PreviewProps) {
  const { frame, notice, running, completedPhoto, expired } =
    useRecordingPreview(job, settings);
  return (
    <section className="recording-preview" aria-label="Camera preview">
      <div className="panel-heading">
        <span className="eyebrow">RGB PREVIEW</span>
        <span className={job && frame ? "preview-live" : "muted"}>
          {frame
            ? completedPhoto
              ? "PHOTO"
              : "LIVE"
            : (running || completedPhoto) && !expired
              ? "CONNECTING"
              : "IDLE"}
        </span>
      </div>
      <div className="recording-preview-image">
        {job && frame ? (
          <Image
            src={frame}
            alt={
              completedPhoto
                ? "Captured RGBD photo preview"
                : "Live RGB camera preview"
            }
            fill
            unoptimized
            sizes="(max-width: 900px) 100vw, 420px"
          />
        ) : (
          <p role="status">
            {expired
              ? "Photo preview finished."
              : job
                ? notice
                : "Start recording to view live RGB."}
          </p>
        )}
      </div>
      <p className="hint preview-caption">
        {completedPhoto
          ? "Captured RGB photo · preview available for 10 seconds."
          : "RGB · 5 Hz preview. Captures retain RGB, depth and IR."}
      </p>
    </section>
  );
}
