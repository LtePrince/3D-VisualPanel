import type { FloorReference } from "./calibration";
import type { Point3 } from "./results";
import type { SkeletonFit, SkeletonRun, SkeletonSelection } from "./skeleton";

export type PostureFit = SkeletonRun &
  Pick<SkeletonFit["input"], "source_file" | "input_type">;

export type PostureMetric<T = Record<string, number>> = {
  joints: string[];
  joint?: string;
} & (
  | { status: "available"; values: T; reason: null }
  | { status: "unavailable"; values: null; reason: string }
);

type BilateralMetric = PostureMetric<{
  left_minus_right_mm: number;
  tilt_deg: number;
}>;

export type PostureReport = {
  schema_version: "pdse.posture.v1";
  skeleton_id: string;
  source: Omit<SkeletonSelection, "path">;
  skeleton_schema: SkeletonFit["schema_version"];
  model_version: SkeletonRun["version"];
  floor_calibration_id: string | null;
  up_depth_camera: Point3 | null;
  fit_warnings: string[];
  metrics: {
    shoulders: BilateralMetric;
    hips: BilateralMetric;
    trunk: PostureMetric<{ left_lean_deg: number; forward_lean_deg: number }>;
    head: PostureMetric<{ forward_offset_mm: number }>;
  };
};

export type AnalysisStageId = "masks" | "back_cloud" | "contours" | "reference";
export type AnalysisStage = {
  status: "pending" | "running" | "completed" | "failed" | "cancelled";
  artifacts: string[];
};
export type AnalysisInputs = {
  source: string;
  masks: string;
  keypoints: string;
  calibration?: string | null;
};
export type AnalysisManifest = {
  schema_version: "pdse.back-analysis.v2";
  id: string;
  path: string;
  status: "running" | "completed" | "failed" | "cancelled";
  stage: AnalysisStageId | null;
  revision: number;
  created: number;
  inputs: AnalysisInputs;
  frame_id: number;
  timestamp_usec: number;
  body_id: number;
  floor_calibration: FloorReference & { selection: string };
  stages: Record<AnalysisStageId, AnalysisStage>;
  error: string | null;
  warnings: string[];
};
export type MaskPreview = {
  width: number;
  height: number;
  labels: string;
  selected_label: number;
  frame_id: number;
  body_id: number;
  target_pixels: number;
};
export type CloudPreview = {
  points_camera_mm: Point3[];
  points_mm: Point3[];
  back: boolean[];
  floor_calibration: FloorReference;
  quality: {
    body_points: number;
    back_points: number;
    roi_points: number;
    yaw_degrees: number;
    height_range_mm: [number, number];
  };
};

export type SurfaceLine = {
  value_mm: number;
  points_shd_mm: Point3[];
  points_camera_mm: Point3[];
};
export type ContoursPreview = {
  position_unit: "mm";
  floor_calibration: FloorReference;
  points_camera_mm: Point3[];
  height_lines: SurfaceLine[];
  depth_lines: SurfaceLine[];
  quality: {
    vertices: number;
    triangles: number;
    valid_sections: number;
    height_sections: number;
    depth_levels: number;
    depth_range_mm: [number, number];
  };
};
export type HeightProfile = {
  height_mm: number;
  segments: {
    samples_sd_mm: [number, number][];
    measured_spacing_mm: number;
  }[];
};
export type HeightContours = { interval_mm: number; profiles: HeightProfile[] };
export type SpinalCandidate = {
  point_camera_mm: Point3;
  height_mm: number;
  lateral_mm: number;
  depth_mm: number;
  evidence_strength: number;
  prominence_mm: number;
  curvature_per_mm: number;
};
export type SpinalReference = {
  method: string;
  accepted: boolean;
  rejection_reasons: string[];
  limitations: string;
  segments: {
    point_camera_mm: Point3;
    point_shd_mm: Point3;
    interpolated: boolean;
    evidence_strength: number | null;
  }[][];
  candidate_rows: { height_mm: number; candidates: SpinalCandidate[] }[];
  quality: {
    supported_span_mm: number;
    coverage: number;
    observed_rows: number;
    interpolated_rows: number;
  };
};

export type AnalysisArtifacts = {
  "mask-preview.json": MaskPreview;
  "cloud-preview.json": CloudPreview;
  "contours-preview.json": ContoursPreview;
  "height-contours.json": HeightContours;
  "reference-line.json": SpinalReference;
};
