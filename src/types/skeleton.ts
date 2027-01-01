import type { FloorReference } from "./calibration";
import type { Point3, RigKeypointSource } from "./results";

export const skeletonFitStrategies = [
  { value: "keypoints", label: "Keypoints", enabled: true },
  {
    value: "local_point_cloud",
    label: "Local point cloud",
    enabled: true,
  },
  {
    value: "depth_point_cloud",
    label: "Direct depth fitting",
    enabled: false,
  },
] as const;
export type SkeletonFitStrategy = Extract<
  (typeof skeletonFitStrategies)[number],
  { enabled: true }
>["value"];

export type SkeletonTemplate = {
  version: "1.1.1" | "3.0.2";
  gender: "female" | "male";
};
export type SkeletonSelection = {
  path: string;
  keypoints_sha256: string;
  frame_id: number;
  timestamp_usec: number;
  body_id: number;
};
export type RgbSource = {
  path: string;
  frame_id: number;
  timestamp_usec: number;
  camera_calibration_id: string;
};
export type SkeletonRun = SkeletonTemplate &
  Omit<SkeletonSelection, "path"> & {
    id: string;
    fit_strategy?: SkeletonFitStrategy;
    modified: number;
    keypoints_file: string;
    constraint_count: number;
    weighted_rmse_mm: number;
    termination_reason: string;
  };
export type SkeletonLayers = {
  observation: boolean;
  joints: boolean;
  skeletonMesh: boolean;
  skinMesh: boolean;
  cloudA: boolean;
  cloudB: boolean;
  residuals: boolean;
  grid: boolean;
  connections: boolean;
};
/** Visible XYZ samples from each depth camera, both in camera A's frame (mm). */
export type SkeletonClouds = { a?: Float32Array; b?: Float32Array };
export type MeshKind = "skeleton" | "skin";
export type MeshData = { positions: Float32Array; indices: Uint32Array };
export type JointSelection = { layer: "observation" | "skel"; name: string };
export type JointResidual = {
  source_name: string;
  target_name: string;
  weight: number;
  observed_mm: Point3;
  fitted_mm: Point3;
  residual_xyz_mm: Point3;
  error_before_mm: number;
  error_after_mm: number;
  head_alignment?: {
    target_mm: Point3;
    offset_mm: Point3;
    raw_error_after_mm: number;
    landmarks: string[];
  };
};
export type SkeletonMetrics = {
  mean_mm: number;
  rmse_mm: number;
  max_mm: number;
  weighted_rmse_mm: number;
};
export type SurfaceQuality = {
  accepted: boolean;
  views: ("a" | "b")[];
  correspondence_count: number;
  before_rmse_mm: number;
  after_rmse_mm: number;
  keypoint_rmse_mm: number;
  regions: {
    name: string;
    count: number;
    before_rmse_mm: number;
    after_rmse_mm: number;
  }[];
};
type CameraCoordinates = {
  frame: "depth_camera";
  unit: "mm";
  x: "right";
  y: "down";
  z: "forward";
};
type JointMapping = {
  source_name: string;
  target_name: string | null;
  weight: number;
};
type PositionQuality = {
  constraint_count: number;
  before: SkeletonMetrics;
  after: SkeletonMetrics;
  joint_residuals: JointResidual[];
  pelvis_diagnostic?: JointResidual;
};
type Optimization = {
  termination_reason: string;
  warnings: string[];
};
type SolverDetails = {
  initial_poses: number[];
  active_pose_indices: number[];
  frozen_pose_indices: number[];
  stages: {
    name: string;
    iterations: number;
    initial_loss: number;
    final_loss: number;
    termination_reason: string;
  }[];
};
type LegacyFit = {
  schema_version: "pdse.skeleton.v1";
  quality: PositionQuality;
  optimization: Optimization & Partial<SolverDetails>;
};
type SkeletonFitV2 = {
  schema_version: "pdse.skeleton.v2";
  shape: {
    source: "estimated" | "template";
    reason: string | null;
    iterations: number;
    initial_loss: number;
    final_loss: number;
    segments: {
      name: string;
      observed_mm: number;
      template_mm: number;
      estimated_mm: number;
      weight: number;
      sigma_mm?: number;
    }[];
  };
  quality: PositionQuality & {
    surface?: SurfaceQuality;
    shoulders: { width_error_mm: number; midpoint_error_mm: number };
    angular_residuals: {
      name: string;
      kind: "direction" | "orientation" | "landmark";
      bone?: string;
      error_before_deg: number;
      error_after_deg: number;
      weight: number;
    }[];
  };
  optimization: Optimization &
    SolverDetails & {
      pose_names: string[];
      frozen_reasons: Record<string, string>;
    };
};
export type SkeletonFit = (LegacyFit | SkeletonFitV2) & {
  status: "completed";
  fit_strategy?: SkeletonFitStrategy;
  input: Omit<SkeletonSelection, "path"> & {
    schema_version: "pdse.keypoints.v1";
    keypoints_file: string;
    source_file: string;
    camera_calibration_id?: string | null;
    input_type: "rgbd_photo" | "rgbd_recording";
    camera_mode?: "single" | "dual";
    rig?: RigKeypointSource;
    pair_index?: number;
    status?: string;
    skeleton_definition: "k4abt-32-v1.1";
  };
  observation: {
    joint_names: string[];
    bone_list: [string, string][] | null;
    coordinates: CameraCoordinates;
    joint_positions: Point3[];
    joint_orientations?: [number, number, number, number][];
    joint_validity: boolean[];
    joint_confidences: number[];
  };
  mapping: {
    version: string;
    active: JointMapping[];
    excluded: (JointMapping & { reason: string })[];
  };
  coordinates: CameraCoordinates & { floor_applied: false };
  floor_calibration: FloorReference | null;
  model: SkeletonTemplate & {
    name: "SKEL";
    device: "cuda";
    weights_sha256: string;
  };
  parameters: {
    betas: number[];
    betas_fixed: true;
    poses_rad: number[];
    trans_m: Point3;
    parameter_frame: "skel_solver";
  };
  skeleton: {
    joint_names: string[];
    parents: number[];
    joint_positions_mm: Point3[];
    joint_orientations: [Point3, Point3, Point3][];
  };
  meshes: { skeleton: "skeleton.obj"; skin: "skin.obj" };
};
