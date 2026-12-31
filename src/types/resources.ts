import type { RigJobKind, RigRecordingKind } from "./rig";
import type {
  AnalysisInputs,
  AnalysisStage,
  AnalysisStageId,
} from "./analysis";
import type { SkeletonTemplate } from "./skeleton";

export type Resource = {
  id: string;
  name: string;
  path: string;
  kind: "json" | "video" | "photo" | "masks";
  size: number;
  modified: number;
  valid: boolean;
  error: string | null;
  frames?: number;
  joints?: number;
  input_type?: string;
  external?: boolean;
  source_file?: string | null;
  keypoints_file?: string | null;
  mask_status?: "completed" | "partial";
} & (
  | { camera_mode?: "single" }
  | {
      camera_mode: "dual";
      kind: "video" | "photo";
      // Invalid groups are listed with a path and error only.
      complete?: boolean;
      calibration_id?: string | null;
      serial_a?: string;
      serial_b?: string;
    }
);
export type Job = {
  id: string;
  kind:
    | RigJobKind
    | "inference"
    | "recording"
    | "photo"
    | "calibration"
    | "analysis"
    | "skeleton";
  status: "running" | "stopping" | "completed" | "failed" | "cancelled";
  directory: string;
  source_id: string | null;
  output_id: string | null;
  captures_read: number;
  elapsed_seconds: number;
  error: string | null;
  filename: string;
  created: number;
  duration: number | null;
  delay?: number | null;
  preview_until?: number | null;
  calibration_id?: string | null;
  photo_count?: number | null;
  output_ids?: string[];
  source_path?: string | null;
  analysis_path?: string;
  analysis_inputs?: AnalysisInputs;
  analysis_revision?: number;
  analysis_stage?: AnalysisStageId | null;
  analysis_stages?: Record<AnalysisStageId, AnalysisStage>;
  keypoints_sha256?: string;
  frame_id?: number;
  timestamp_usec?: number;
  body_id?: number;
  gender?: SkeletonTemplate["gender"];
  version?: SkeletonTemplate["version"];
  skeleton_id?: string | null;
  error_code?: string | null;
};
export const jobActive = (job: Job) =>
  job.status === "running" || job.status === "stopping";

export const isRigRecording = (kind: Job["kind"]): kind is RigRecordingKind =>
  kind === "rig_recording" || kind === "rig_photo";
