"use client";

import { useState } from "react";
import { useSettings } from "@/contexts/SettingsContext";
import { useResources } from "@/hooks/useResources";
import { useJobs } from "@/hooks/useJobs";
import { useAnalysisRequest } from "@/hooks/useAnalysisRequest";
import { listPostureFits } from "@/lib/api/analysis";
import type { PostureFit } from "@/types/analysis";
import { isDualSession, jobActive } from "@/types/resources";
import { skeletonFitStrategies } from "@/types/skeleton";
import { AnalysisWorkflow } from "./AnalysisWorkflow";
import { PostureWorkflow } from "./PostureWorkflow";
import { PageHeading } from "@/components/layout/PageHeading";
import { matchAnalysisResources } from "@/lib/analysis/resources";
import {
  AnalysisSourceSelector,
  type AnalysisMethod,
  type AnalysisSourceKind,
} from "./AnalysisSourceSelector";

function fitLabel(fit: PostureFit) {
  const strategy = skeletonFitStrategies.find(
    (item) => item.value === (fit.fit_strategy ?? "keypoints"),
  );
  const suffix = fit.id.split("-skeleton-").pop();
  return `Frame ${fit.frame_id} · Body ${fit.body_id} · ${strategy?.label} · ${fit.gender} · v${fit.version} · ${suffix}`;
}

export function AnalysisPanel() {
  const { settings, ready } = useSettings();
  return ready ? (
    <AnalysisWorkspace key={`${settings.serviceUrl}:${settings.resourceDir}`} />
  ) : (
    <main className="management-page">
      <PageHeading
        eyebrow="BACK SURFACE / ANALYSIS"
        title="Analysis"
        description="Loading preferences…"
      />
    </main>
  );
}

function AnalysisWorkspace() {
  const library = useResources();
  const jobState = useJobs();
  const history = useAnalysisRequest<PostureFit[]>();
  const refreshFits = () =>
    history.load((signal) => listPostureFits(library.settings, signal));
  const [method, setMethod] = useState<AnalysisMethod>("back");
  const [fitId, setFitId] = useState("");
  const [kind, setKind] = useState<AnalysisSourceKind>("photo");
  const [paths, setPaths] = useState({ video: "", photo: "" });
  const posture = method === "posture";
  const workflowError = posture ? history.error : jobState.error;
  const loading = library.loading || (posture && history.loading);
  const media = posture ? library.media : library.singleCameraMedia;
  const resources = media.filter((resource) => resource.kind === kind);
  const sources = resources.map((item) => ({
    path: item.path,
    name: isDualSession(item) ? `DUAL · ${item.name}` : item.name,
  }));
  const fits = history.data ?? [];
  const inputType = kind === "photo" ? "rgbd_photo" : "rgbd_recording";
  // A complete saved fit can outlive its capture. Keep hidden sources hidden.
  if (posture) {
    const known = new Set(library.items.map((item) => item.path));
    for (const { source_file: path, input_type } of fits) {
      if (input_type === inputType && !known.has(path)) {
        known.add(path);
        sources.push({ path, name: path.split(/[\\/]/).pop() || path });
      }
    }
  }
  const selected =
    sources.find((item) => item.path === paths[kind]) ?? sources[0] ?? null;
  const source = resources.find((item) => item.path === selected?.path) ?? null;
  // PDSE encodes a sequence of synchronized photo pairs as a recording.
  const photoSequence =
    source?.camera_mode === "dual" &&
    kind === "photo" &&
    (source.frames ?? 0) > 1;
  const candidates = fits.filter(
    (fit) =>
      fit.source_file === selected?.path &&
      fit.input_type === (photoSequence ? "rgbd_recording" : inputType),
  );
  const fit = candidates.find((item) => item.id === fitId) ?? candidates[0];
  const matched = matchAnalysisResources(
    posture ? null : source,
    library.visible,
  );
  const locked =
    !posture &&
    jobState.jobs.some(
      (job) =>
        job.kind === "analysis" &&
        jobActive(job) &&
        job.source_path === selected?.path,
    );

  return (
    <main className="management-page">
      <PageHeading
        eyebrow={posture ? "SKEL / ANALYSIS" : "BACK SURFACE / ANALYSIS"}
        title="Analysis"
        description={
          posture
            ? "Measure standing posture from a saved skeleton."
            : "Extract and floor-align a back surface from an RGBD photo."
        }
      >
        <button
          disabled={loading}
          onClick={() => {
            void library.refresh();
            if (posture) void refreshFits();
          }}
        >
          Refresh files
        </button>
      </PageHeading>
      {library.error && (
        <p className="error-banner" role="alert">
          {library.error}
        </p>
      )}
      {workflowError && (
        <p className="error-banner" role="alert">
          {workflowError}
        </p>
      )}
      <AnalysisSourceSelector
        kind={kind}
        resources={sources}
        selected={selected}
        method={method}
        onMethodChange={(next) => {
          setMethod(next);
          if (next === "posture") void refreshFits();
        }}
        loading={loading}
        disabled={locked}
        onKindChange={setKind}
        onSelect={(path) =>
          setPaths((previous) => ({ ...previous, [kind]: path }))
        }
      >
        {posture ? (
          <>
            SKEL fit
            <select
              aria-label="SKEL fit"
              disabled={loading || !fit}
              value={fit?.id ?? ""}
              onChange={(event) => setFitId(event.target.value)}
            >
              {!fit && (
                <option value="">
                  {loading ? "Loading fits…" : "No matching SKEL fit"}
                </option>
              )}
              {candidates.map((item) => (
                <option key={item.id} value={item.id} title={item.id}>
                  {fitLabel(item)}
                </option>
              ))}
            </select>
          </>
        ) : (
          <>
            Keypoints JSON
            <select
              aria-label="Keypoints JSON"
              disabled
              value={matched.keypoints?.id ?? ""}
            >
              <option value={matched.keypoints?.id ?? ""}>
                {loading
                  ? "Loading resources…"
                  : (matched.keypoints?.name ?? "No matching keypoints JSON")}
              </option>
            </select>
          </>
        )}
      </AnalysisSourceSelector>
      {posture ? (
        <PostureWorkflow key={fit?.id} fit={loading ? undefined : fit} />
      ) : (
        <AnalysisWorkflow
          kind={kind}
          source={source}
          matched={matched}
          jobs={jobState.jobs}
          update={jobState.update}
        />
      )}
    </main>
  );
}
