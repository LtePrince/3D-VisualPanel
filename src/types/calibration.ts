import type { Point3 } from "./results";

export type FloorPlane = {
  n: Point3;
  p: Point3;
  d: number;
  p_unit: "mm";
  d_unit: "mm";
};
export type FloorReference = {
  id: string;
  path: string;
  result: {
    schema_version: "pdse.floor-calibration.v1";
    status: "accepted";
    coordinate_system: "depth_camera";
    position_unit: "mm";
    serial_number: string;
    created: number;
    plane: FloorPlane;
  };
};
export type CalibrationResult = {
  schema_version: string;
  status: "accepted" | "rejected";
  serial_number: string;
  created: number;
  camera_tilt_degrees: number | null;
  plane: FloorPlane | null;
  rejection_reasons: string[];
  quality: {
    total_frames: number;
    accepted_frames: number;
    rms_mm: number | null;
    height_stddev_mm: number | null;
  } | null;
  frames: {
    accepted: boolean;
    maximum_band_points: number;
    required_band_points: number;
    rejection_reasons: string[];
  }[];
};
export type CalibrationSnapshot = {
  schema_version?: string;
  session_id: string;
  revision: number;
  updated: number;
  status: "live" | "stale" | "stopped";
  job_status: string;
  error: string | null;
  serial_number?: string;
  imu: {
    acceleration_m_s2: Point3;
    angular_velocity_rad_s: Point3;
    acc_timestamp_usec: number;
    gyro_timestamp_usec: number;
    acceleration_norm_m_s2: number;
    gravity_direction_depth: Point3;
    camera_tilt_degrees: number;
  } | null;
  cloud: {
    timestamp_usec: number;
    points: Point3[];
    source_points: number;
    age_seconds: number;
  } | null;
  calibration: {
    id: string | null;
    status:
      | "idle"
      | "collecting"
      | "processing"
      | "accepted"
      | "rejected"
      | "cancelled";
    elapsed_seconds: number;
    result: CalibrationResult | null;
    error?: string;
  };
  saved: {
    path: string;
    result: CalibrationResult;
    orientation_matches: boolean;
    orientation_change_degrees: number;
  } | null;
};
