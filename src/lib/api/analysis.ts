import type {
  AnalysisArtifacts,
  AnalysisInputs,
  PostureFit,
  PostureReport,
} from "@/types/analysis";
import type { Job } from "@/types/resources";
import type { Settings } from "@/types/results";
import {
  analysisParsers,
  parseLatestAnalysis,
  parsePostureFits,
  parsePostureReport,
} from "../results/analysis";
import { api, apiUrl } from "./client";
import { listSkeletons } from "./skeleton";

export async function listPostureFits(
  settings: Settings,
  signal: AbortSignal,
): Promise<PostureFit[]> {
  return parsePostureFits(await listSkeletons(settings, signal));
}

export async function readPosture(
  settings: Settings,
  fit: PostureFit,
  signal: AbortSignal,
): Promise<PostureReport> {
  const raw = await api<unknown>(
    settings,
    "/analyses/posture",
    { signal },
    { skeleton_id: fit.id },
  );
  return parsePostureReport(raw, fit);
}

export const startPhotoAnalysis = (
  settings: Settings,
  inputs: AnalysisInputs,
) =>
  api<Job>(settings, "/jobs/analysis", {
    method: "POST",
    body: JSON.stringify({
      path: inputs.source,
      masks_path: inputs.masks,
      keypoints_path: inputs.keypoints,
    }),
  });

export const readLatestAnalysis = (
  settings: Settings,
  inputs: AnalysisInputs,
  signal: AbortSignal,
) =>
  api<unknown>(
    settings,
    "/analyses",
    { signal },
    {
      source_path: inputs.source,
      masks_path: inputs.masks,
      keypoints_path: inputs.keypoints,
    },
  ).then(parseLatestAnalysis);

const artifactRoute = "/analyses/file";
export const analysisArtifactUrl = (
  settings: Settings,
  path: string,
  artifact: string,
) => apiUrl(settings, artifactRoute, { path, artifact });

export async function readAnalysisArtifact<K extends keyof AnalysisArtifacts>(
  settings: Settings,
  path: string,
  artifact: K,
  signal?: AbortSignal,
): Promise<AnalysisArtifacts[K]> {
  const raw = await api<unknown>(
    settings,
    artifactRoute,
    { signal },
    { path, artifact },
  );
  return analysisParsers[artifact](raw);
}
