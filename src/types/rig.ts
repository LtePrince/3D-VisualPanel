import type { FloorPlane } from "./calibration";
import type { Point3 } from "./results";

export type RigRecordingKind = "rig_recording" | "rig_photo";
export type RigJobKind =
  | "rig_preview"
  | "rig_capture"
  | "rig_calibration"
  | "rig_overlap"
  | RigRecordingKind;
export type CameraSide = "a" | "b";

export type RigDevice = {
  index: number;
  serial_number: string;
};

export type RigStreamSettings = {
  offset_us: number;
  tolerance_us: number;
  exposure_us: number;
  color: string;
  depth: string;
  fps: number;
};

export type RigCameraSettings = RigStreamSettings & {
  master_index: number;
  subordinate_index: number;
  master_serial: string;
  subordinate_serial: string;
};

export type RigSequence = {
  name: string;
  count: number;
  delay: number;
};

export type RigRecordingRequest = RigCameraSettings &
  (RigSequence | { name: string; duration: number });

/** Up is expressed in the depth coordinates of camera A, like both live clouds. */
export type RigLevelResult = {
  serial_a?: string;
  calibration_a?: string;
  up: Point3;
  tilt_degrees: number;
} & (
  { status: "floor"; plane: FloorPlane } | { status: "gravity"; plane?: never }
);

export type RigCalibrationRequest = {
  capture_id: string;
  square_mm: number;
  master_index?: number;
};

type RigRecord = {
  id: string;
  created: number;
  serial_a: string;
  serial_b: string;
  calibration_a: string;
  calibration_b: string;
};

export type RigCapture = RigRecord & {
  schema_version: "pdse.rig-capture.v1";
  name: string;
  count: number;
  complete: boolean;
  max_skew_us: number;
  settings?: Pick<RigStreamSettings, "color" | "depth" | "fps">;
};

export type RigCalibration = RigRecord & {
  schema_version: "pdse.rig-calibration.v1";
  capture_id: string;
  transform: "depth_b_to_depth_a";
  position_unit: "mm";
  square_mm: number;
  rms_px: number;
  baseline_mm: number;
  used_indices: number[];
  rejected: { index: number; reason: string }[];
  level?: RigLevelResult;
};

export type RigHistory = {
  directory: string;
  captures: RigCapture[];
  calibrations: RigCalibration[];
};

/** One publication from the rig worker, including both images and their timing. */
export type RigLive = {
  mode: "rgb" | "cloud";
  serial_a: string;
  serial_b: string;
  rgb_a: string;
  rgb_b: string;
  updated: number;
  synchronized: boolean;
  skew_us: number | null;
  depth_skew_us: number;
  color_skew_us: number;
  offset_us: number;
  tolerance_us: number;
  calibration_id: string | null;
  points_a: Point3[];
  points_b: Point3[];
  level?: RigLevelResult;
  notice?: string;
};
