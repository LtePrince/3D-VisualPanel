"use client";

import { useState } from "react";
import { useSettings } from "@/contexts/SettingsContext";
import { useResources } from "@/hooks/useResources";
import { useJobs } from "@/hooks/useJobs";
import { jobActive } from "@/types/resources";
import { AnalysisWorkflow } from "./AnalysisWorkflow";
import { PageHeading } from "@/components/layout/PageHeading";
import { matchAnalysisResources } from "@/lib/analysis/resources";
import {
  AnalysisSourceSelector,
  type AnalysisSourceKind,
} from "./AnalysisSourceSelector";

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
  const [kind, setKind] = useState<AnalysisSourceKind>("photo");
  const [paths, setPaths] = useState({ video: "", photo: "" });
  const resources = library.visible.filter(
    (resource) => resource.valid && resource.kind === kind,
  );
  const selected =
    resources.find((resource) => resource.path === paths[kind]) ??
    resources[0] ??
    null;
  const matched = matchAnalysisResources(selected, library.visible);
  const locked = jobState.jobs.some(
    (job) =>
      job.kind === "analysis" &&
      jobActive(job) &&
      job.source_path === selected?.path,
  );

  return (
    <main className="management-page">
      <PageHeading
        eyebrow="BACK SURFACE / ANALYSIS"
        title="Analysis"
        description="Extract and floor-align a back surface from an RGBD photo."
      >
        <button
          disabled={library.loading}
          onClick={() => void library.refresh()}
        >
          Refresh files
        </button>
      </PageHeading>
      {library.error && (
        <p className="error-banner" role="alert">
          {library.error}
        </p>
      )}
      {jobState.error && (
        <p className="error-banner" role="alert">
          {jobState.error}
        </p>
      )}
      <AnalysisSourceSelector
        kind={kind}
        resources={resources}
        selected={selected}
        matched={matched}
        loading={library.loading}
        disabled={locked}
        onKindChange={setKind}
        onSelect={(path) =>
          setPaths((previous) => ({ ...previous, [kind]: path }))
        }
      />
      <AnalysisWorkflow
        kind={kind}
        source={selected}
        matched={matched}
        jobs={jobState.jobs}
        update={jobState.update}
      />
    </main>
  );
}
