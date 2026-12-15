import type {
  AnalysisArtifacts,
  AnalysisManifest,
  AnalysisStageId,
  CloudPreview,
  ContoursPreview,
  HeightContours,
  MaskPreview,
  SpinalReference,
  SurfaceLine,
} from "@/types/analysis";

const stages: AnalysisStageId[] = [
  "masks",
  "back_cloud",
  "contours",
  "reference",
];
const statuses = ["running", "completed", "failed", "cancelled"];
const text = (value: unknown) => typeof value === "string";
const finite = Number.isFinite;
const integer = (n: number) => Number.isSafeInteger(n) && n >= 0;
const arrayOf = <T>(items: T[], valid: (item: T) => boolean) =>
  Array.isArray(items) && items.every(valid);
const point = (p: number[]) => arrayOf(p, finite) && p.length === 3;
const pair = (p: number[]) => arrayOf(p, finite) && p.length === 2;

// The server orders runs newest first. An older result must not replace a
// malformed current run for the same photo.
export function parseLatestAnalysis(value: unknown): AnalysisManifest | null {
  const items = (value as { items?: unknown[] })?.items;
  if (!Array.isArray(items)) throw Error("Invalid analysis list.");
  if (!items.length) return null;
  const run = items[0] as AnalysisManifest;
  if (
    run?.schema_version !== "pdse.back-analysis.v2" ||
    !text(run.id) ||
    !text(run.path) ||
    !statuses.includes(run.status) ||
    !(run.stage === null || stages.includes(run.stage)) ||
    !finite(run.created) ||
    !integer(run.frame_id) ||
    !integer(run.body_id) ||
    !text(run.inputs?.source) ||
    !text(run.floor_calibration?.selection) ||
    !arrayOf(run.warnings, text) ||
    !(run.error === null || text(run.error)) ||
    !stages.every((id) => {
      const stage = run.stages?.[id];
      return (
        (stage?.status === "pending" || statuses.includes(stage?.status)) &&
        arrayOf(stage.artifacts, text)
      );
    })
  )
    throw Error("Invalid analysis manifest.");
  return run;
}

function validCloud(data: CloudPreview | ContoursPreview) {
  const plane = data?.floor_calibration?.result?.plane;
  return (
    point(plane?.n) &&
    point(plane.p) &&
    Math.abs(Math.hypot(...plane.n) - 1) <= 1e-3 &&
    finite(plane.d) &&
    plane.d > 0 &&
    arrayOf(data.points_camera_mm, point)
  );
}

function validLine(line: SurfaceLine) {
  return (
    arrayOf(line?.points_camera_mm, point) && arrayOf(line.points_shd_mm, point)
  );
}

// Each file determines the shape a renderer receives.
export const analysisParsers: {
  [K in keyof AnalysisArtifacts]: (value: unknown) => AnalysisArtifacts[K];
} = {
  "mask-preview.json"(value) {
    const data = value as Omit<MaskPreview, "labels"> & {
      labels_base64: string;
    };
    if (
      !integer(data?.width) ||
      !data.width ||
      !integer(data.height) ||
      !data.height ||
      !integer(data.selected_label) ||
      !integer(data.target_pixels) ||
      !integer(data.frame_id) ||
      !integer(data.body_id) ||
      !text(data.labels_base64)
    )
      throw Error("Invalid mask-preview.json.");
    const { labels_base64, ...fields } = data;
    const labels = atob(labels_base64);
    if (labels.length !== data.width * data.height)
      throw Error("Invalid mask dimensions in mask-preview.json.");
    return { ...fields, labels };
  },
  "cloud-preview.json"(value) {
    const data = value as CloudPreview;
    const q = data?.quality;
    if (
      !validCloud(data) ||
      !arrayOf(data.back, (flag) => typeof flag === "boolean") ||
      data.back.length !== data.points_camera_mm.length ||
      !integer(q?.body_points) ||
      !integer(q.back_points) ||
      !finite(q.yaw_degrees) ||
      !pair(q.height_range_mm)
    )
      throw Error("Invalid cloud-preview.json.");
    return data;
  },
  "contours-preview.json"(value) {
    const data = value as ContoursPreview;
    if (
      !validCloud(data) ||
      !arrayOf(data.height_lines, validLine) ||
      !arrayOf(data.depth_lines, validLine) ||
      !integer(data.quality?.valid_sections) ||
      !integer(data.quality.depth_levels)
    )
      throw Error("Invalid contours-preview.json.");
    return data;
  },
  "height-contours.json"(value) {
    const data = value as HeightContours;
    if (
      !arrayOf(
        data?.profiles,
        (profile) =>
          finite(profile?.height_mm) &&
          arrayOf(profile.segments, (segment) =>
            arrayOf(segment?.samples_sd_mm, pair),
          ),
      )
    )
      throw Error("Invalid height-contours.json.");
    return data;
  },
  "reference-line.json"(value) {
    const data = value as SpinalReference;
    const q = data?.quality;
    if (
      typeof data?.accepted !== "boolean" ||
      !text(data.limitations) ||
      !arrayOf(data.rejection_reasons, text) ||
      !arrayOf(data.segments, (line) =>
        arrayOf(
          line,
          (p) => point(p?.point_camera_mm) && point(p.point_shd_mm),
        ),
      ) ||
      !arrayOf(data.candidate_rows, (row) =>
        arrayOf(
          row?.candidates,
          (p) =>
            point(p?.point_camera_mm) &&
            finite(p.lateral_mm) &&
            finite(p.height_mm),
        ),
      ) ||
      !finite(q?.supported_span_mm) ||
      !finite(q.coverage) ||
      !integer(q.observed_rows) ||
      !integer(q.interpolated_rows)
    )
      throw Error("Invalid reference-line.json.");
    return data;
  },
};
