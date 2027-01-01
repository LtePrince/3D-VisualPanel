import type { Resource } from "@/types/resources";

export type AnalysisResources = {
  masks: Resource | null;
  keypoints: Resource | null;
};
const basename = (path: string) => path.split(/[\\/]/).pop() ?? path;
const newest = (a: Resource, b: Resource) =>
  b.modified - a.modified ||
  a.name.localeCompare(b.name) ||
  a.path.localeCompare(b.path);

/** Filename discovery is literal; prefer the JSON paired with the latest masks. */
export function matchAnalysisResources(
  source: Resource | null,
  resources: Resource[],
): AnalysisResources {
  if (!source) return { masks: null, keypoints: null };
  const stem =
    source.kind === "photo" ? source.name : source.name.replace(/\.[^.]+$/, "");
  const belongs = (resource: Resource) =>
    !resource.source_file ||
    resource.source_file === source.path ||
    basename(resource.source_file) === source.name;
  const keypoints = resources
    .filter(
      (resource) =>
        resource.valid &&
        resource.kind === "json" &&
        resource.camera_mode !== "dual" &&
        belongs(resource) &&
        (resource.name.startsWith(stem + "-keypoints-") ||
          (!!resource.source_file &&
            basename(resource.source_file) === source.name)),
    )
    .sort(newest);
  const masks =
    resources
      .filter(
        (resource) =>
          resource.valid &&
          resource.kind === "masks" &&
          resource.camera_mode !== "dual" &&
          belongs(resource) &&
          resource.name.startsWith(stem + "-masks-"),
      )
      .sort(newest)[0] ?? null;
  const paired = masks?.keypoints_file;
  return {
    masks,
    keypoints: paired
      ? (keypoints.find(
          (resource) =>
            resource.path === paired || resource.name === basename(paired),
        ) ?? null)
      : (keypoints[0] ?? null),
  };
}
