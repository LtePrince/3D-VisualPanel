import type {
  AnalysisInputs,
  AnalysisStage,
  AnalysisStageId,
} from "./analysis";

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
};
export type Job = {
  id: string;
  kind: "inference" | "recording" | "photo" | "calibration" | "analysis";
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
  photo_count?: number | null;
  output_ids?: string[];
  source_path?: string | null;
  analysis_path?: string;
  analysis_inputs?: AnalysisInputs;
  analysis_revision?: number;
  analysis_stage?: AnalysisStageId | null;
  analysis_stages?: Record<AnalysisStageId, AnalysisStage>;
};
export const jobActive = (job: Job) =>
  job.status === "running" || job.status === "stopping";
