import type { AnalysisManifest, AnalysisInputs } from "@/types/analysis";
import type { Job } from "@/types/resources";
import type { Settings } from "@/types/results";
import { api } from "./client";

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

export const listAnalyses = (
  settings: Settings,
  inputs: AnalysisInputs,
  signal: AbortSignal,
) =>
  api<{ items: AnalysisManifest[] }>(
    settings,
    "/analyses",
    { signal },
    {
      source_path: inputs.source,
      masks_path: inputs.masks,
      keypoints_path: inputs.keypoints,
    },
  );

export const readAnalysisArtifact = <T>(
  settings: Settings,
  path: string,
  artifact: string,
  signal?: AbortSignal,
) => api<T>(settings, "/analyses/file", { signal }, { path, artifact });
