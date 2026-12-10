"use client";

import { useState, type ReactNode } from "react";
import { usePhotoAnalysis } from "@/hooks/usePhotoAnalysis";
import type { AnalysisResources } from "@/lib/analysis/resources";
import type { AnalysisManifest } from "@/types/analysis";
import { jobActive, type Job, type Resource } from "@/types/resources";
import { AnalysisCloudResult, AnalysisMaskResult } from "./AnalysisResults";
import {
  AnalysisContoursResult,
  AnalysisReferenceResult,
} from "./AnalysisSurfaceResults";
import type { AnalysisSourceKind } from "./AnalysisSourceSelector";
import styles from "./analysis.module.css";

const STAGES = [
  {
    id: "masks",
    title: "Masks",
    description: "Verify the photo, mask and tracked person.",
  },
  {
    id: "back_cloud",
    title: "Calibrated back point cloud",
    description:
      "Select the visible torso surface and apply the saved floor reference.",
  },
  {
    id: "contours",
    title: "Surface contours",
    description:
      "Inspect gravity height sections and depth contours in the fixed torso frame.",
  },
  {
    id: "reference",
    title: "Estimated spinal surface line",
    description:
      "Trace depth and curvature candidates from dense horizontal sections across the back surface.",
  },
] as const;

function WorkflowHeader({ children }: { children: ReactNode }) {
  return (
    <>
      <h2 id="analysis-workflow-title">Analysis workflow</h2>
      <div className={styles.resultToolbar}>{children}</div>
    </>
  );
}

function WorkflowStages({
  manifest,
  autoOpen = false,
}: {
  manifest: AnalysisManifest | null;
  autoOpen?: boolean;
}) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>(() =>
    autoOpen && manifest?.stage ? { [manifest.stage]: true } : {},
  );
  return (
    <div className={styles.stages}>
      {STAGES.map((stage, index) => {
        const state = manifest?.stages[stage.id];
        const status = state?.status ?? "Not loaded";
        const available =
          state?.status === "completed" ||
          (stage.id === "reference" &&
            state?.status === "failed" &&
            state.artifacts.includes("reference-line.json"));
        const open = !!expanded[stage.id];
        const resultId = `analysis-stage-${stage.id}`;
        return (
          <section key={stage.id} className={styles.stage}>
            <button
              className={styles.stageHeading}
              aria-expanded={open}
              aria-controls={resultId}
              onClick={() =>
                setExpanded((previous) => ({ ...previous, [stage.id]: !open }))
              }
            >
              <span aria-hidden="true">{open ? "▾" : "▸"}</span>
              <span>
                {index + 1}. {stage.title}
              </span>
              <span
                className={`chip ${status === "failed" ? "error-text" : ""}`}
              >
                {status}
              </span>
            </button>
            {open && (
              <div id={resultId} className={styles.stageContent}>
                <p className="hint">{stage.description}</p>
                {available && manifest ? (
                  stage.id === "masks" ? (
                    <AnalysisMaskResult
                      path={manifest.path}
                      sourcePath={manifest.inputs.source}
                    />
                  ) : stage.id === "back_cloud" ? (
                    <AnalysisCloudResult path={manifest.path} />
                  ) : stage.id === "contours" ? (
                    <AnalysisContoursResult path={manifest.path} />
                  ) : (
                    <AnalysisReferenceResult path={manifest.path} />
                  )
                ) : (
                  <p className="hint" role="status">
                    {state?.status === "running"
                      ? "Processing…"
                      : state?.status === "failed"
                        ? "This stage failed. Earlier completed results remain available."
                        : state?.status === "cancelled"
                          ? "This stage was cancelled."
                          : "Not loaded. Start photo analysis to generate this result."}
                  </p>
                )}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

function PhotoWorkflow({
  source,
  matched,
  jobs,
  update,
}: {
  source: Resource;
  matched: Required<AnalysisResources>;
  jobs: Job[];
  update: (job: Job) => void;
}) {
  const inputs = {
    source: source.path,
    masks: matched.masks!.path,
    keypoints: matched.keypoints!.path,
  };
  const analysis = usePhotoAnalysis(inputs, jobs, update);
  const active = analysis.job && jobActive(analysis.job);
  const manifest =
    analysis.job && analysis.manifest?.id !== analysis.job.id
      ? null
      : analysis.manifest;
  const busy = jobs.some(jobActive);
  const autoOpen = !!active || analysis.startedId === manifest?.id;
  return (
    <section
      className="settings-section"
      aria-labelledby="analysis-workflow-title"
    >
      <WorkflowHeader>
        <button
          className="primary-button"
          disabled={busy || analysis.submitting || analysis.loading}
          onClick={() => void analysis.start()}
        >
          {analysis.submitting ? "Starting…" : "Analyze photo"}
        </button>
        {active && (
          <button
            disabled={analysis.job?.status === "stopping"}
            onClick={() => void analysis.cancel()}
          >
            {analysis.job?.status === "stopping"
              ? "Cancelling…"
              : "Cancel analysis"}
          </button>
        )}
        {analysis.loading && (
          <span className="hint">Loading saved workflow…</span>
        )}
        {busy && !active && (
          <span className="hint">Wait for the active task to finish.</span>
        )}
        {manifest && <span className="chip">{manifest.status}</span>}
      </WorkflowHeader>
      <p className="hint">
        Use a back-facing RGBD photo with one visible person and reliable
        shoulders and hips. This workflow reuses existing inference results.
      </p>
      {analysis.error && (
        <div role="alert">
          <p className="error-text">{analysis.error}</p>
          <button onClick={analysis.reload}>Reload saved workflow</button>
        </div>
      )}
      {(manifest?.error || analysis.job?.error) && (
        <p className="error-text" role="alert">
          {manifest?.error || analysis.job?.error}
        </p>
      )}
      {manifest && (
        <>
          <p className="hint">
            Frame {manifest.frame_id} · Body {manifest.body_id} · Floor
            reference:{" "}
            {manifest.floor_calibration.selection === "embedded_in_keypoints"
              ? "embedded in keypoints"
              : "latest at analysis"}{" "}
            · {new Date(manifest.created * 1000).toLocaleString()}
          </p>
          {manifest.warnings.map((warning) => (
            <p className="hint" key={warning}>
              {warning}
            </p>
          ))}
          {manifest.status === "completed" && (
            <p className="hint">
              Photo analysis complete. Contours and the estimated spinal surface
              line are available.
            </p>
          )}
        </>
      )}
      <WorkflowStages
        key={`${manifest?.id ?? "idle"}:${manifest?.stage ?? "idle"}:${autoOpen}`}
        manifest={manifest}
        autoOpen={autoOpen}
      />
    </section>
  );
}

export function AnalysisWorkflow({
  kind,
  source,
  matched,
  jobs,
  update,
}: {
  kind: AnalysisSourceKind;
  source: Resource | null;
  matched: AnalysisResources;
  jobs: Job[];
  update: (job: Job) => void;
}) {
  if (source?.kind === "photo" && matched.masks && matched.keypoints)
    return (
      <PhotoWorkflow
        key={`${source.path}:${matched.masks.path}:${matched.keypoints.path}`}
        source={source}
        matched={matched}
        jobs={jobs}
        update={update}
      />
    );
  return (
    <section
      className="settings-section"
      aria-labelledby="analysis-workflow-title"
    >
      <WorkflowHeader>
        <button className="primary-button" disabled>
          {kind === "video" ? "Analyze video" : "Analyze photo"}
        </button>
      </WorkflowHeader>
      <p className="hint">
        {kind === "video"
          ? "Video analysis is planned. Select Photo for the current workflow."
          : !source
            ? "Select an RGBD photo to begin."
            : "Run RGBD photo inference first so matching masks and keypoints are available."}
      </p>
      <WorkflowStages manifest={null} />
    </section>
  );
}
