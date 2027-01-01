import type { Settings } from "@/types/results";
import type { Job } from "@/types/resources";
import type {
  MeshKind,
  SkeletonFit,
  SkeletonFitStrategy,
  SkeletonRun,
  SkeletonSelection,
  SkeletonTemplate,
} from "@/types/skeleton";
import {
  isSkeletonTemplate,
  parseSkeletonFit,
  parseSkeletonRuns,
} from "../results/skeleton";
import { api, apiResponse } from "./client";

export async function getSkeletonCapabilities(
  settings: Settings,
  signal: AbortSignal,
): Promise<SkeletonTemplate[]> {
  const data = await api<{ skeleton?: { device: string; templates: unknown } }>(
    settings,
    "/capabilities",
    { signal },
  );
  const info = data?.skeleton;
  if (info?.device !== "cuda" || !Array.isArray(info.templates)) return [];
  return info.templates.filter(isSkeletonTemplate);
}

export async function startSkeletonFit(
  settings: Settings,
  selection: SkeletonSelection,
  template: SkeletonTemplate,
  fitStrategy: SkeletonFitStrategy,
): Promise<Job> {
  const { path, keypoints_sha256, frame_id, body_id } = selection;
  const response = await apiResponse(settings, "/jobs/skeleton", {
    method: "POST",
    body: JSON.stringify({
      path,
      keypoints_sha256,
      frame_id,
      body_id,
      fit_strategy: fitStrategy,
      version: template.version,
      gender: template.gender,
    }),
  });
  const job: Job = await response.json();
  if (
    response.status !== 202 ||
    job?.kind !== "skeleton" ||
    !job.id ||
    job.source_path !== path ||
    job.keypoints_sha256 !== keypoints_sha256 ||
    job.frame_id !== frame_id ||
    job.body_id !== body_id ||
    (job.fit_strategy === undefined ? "keypoints" : job.fit_strategy) !==
      fitStrategy ||
    (job.timestamp_usec !== undefined &&
      job.timestamp_usec !== selection.timestamp_usec) ||
    job.version !== template.version ||
    job.gender !== template.gender
  )
    throw Error("Unexpected SKEL job response.");
  return job;
}

export async function listSkeletons(
  settings: Settings,
  signal: AbortSignal,
): Promise<SkeletonRun[]> {
  const data = await api<unknown>(settings, "/skeletons", { signal });
  return parseSkeletonRuns(data);
}

export async function readSkeletonFit(
  settings: Settings,
  run: SkeletonRun,
  signal: AbortSignal,
): Promise<SkeletonFit> {
  const data = await api<unknown>(
    settings,
    "/skeletons/file",
    { signal },
    { id: run.id, artifact: "result.json" },
  );
  return parseSkeletonFit(data, run);
}

export async function readSkeletonMesh(
  settings: Pick<Settings, "resourceDir">,
  id: string,
  kind: MeshKind,
  signal?: AbortSignal,
): Promise<ArrayBuffer> {
  const response = await apiResponse(
    settings,
    "/skeletons/file",
    { signal },
    { id, artifact: kind + ".obj" },
  );
  return response.arrayBuffer();
}
