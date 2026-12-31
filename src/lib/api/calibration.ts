import type {
  CalibrationSnapshot,
  FloorPlane,
  FloorReference,
} from "@/types/calibration";

const point = (value: unknown): value is [number, number, number] =>
  Array.isArray(value) &&
  value.length === 3 &&
  value.every((item) => typeof item === "number" && Number.isFinite(item));

export function validFloorPlane(value: unknown): value is FloorPlane {
  const plane = value as FloorPlane | null;
  return (
    !!plane &&
    point(plane.n) &&
    point(plane.p) &&
    Number.isFinite(plane.d) &&
    plane.d > 0 &&
    plane.p_unit === "mm" &&
    plane.d_unit === "mm" &&
    Math.abs(Math.hypot(...plane.n) - 1) <= 1e-3 &&
    Math.abs(plane.n.reduce((sum, n, i) => sum + n * plane.p[i], plane.d)) <=
      1e-3
  );
}

export function parseFloorReference(value: unknown): FloorReference {
  const reference = value as FloorReference | null;
  const result = reference?.result;
  if (
    !reference ||
    typeof reference.id !== "string" ||
    !reference.id ||
    typeof reference.path !== "string" ||
    result?.schema_version !== "pdse.floor-calibration.v1" ||
    result.status !== "accepted" ||
    result.coordinate_system !== "depth_camera" ||
    result.position_unit !== "mm" ||
    typeof result.serial_number !== "string" ||
    !Number.isFinite(result.created) ||
    !validFloorPlane(result.plane)
  )
    throw Error("Invalid saved floor calibration.");
  return reference;
}

export function parseFloorReferences(value: unknown): FloorReference[] {
  const data = value as { items?: unknown[] } | null;
  if (!Array.isArray(data?.items))
    throw Error("Invalid floor calibration list.");
  return data.items
    .map(parseFloorReference)
    .sort(
      (a, b) => b.result.created - a.result.created || a.id.localeCompare(b.id),
    );
}

export function parseCalibrationSnapshot(text: string): CalibrationSnapshot {
  const data = JSON.parse(text) as CalibrationSnapshot;
  if (
    !data ||
    typeof data.session_id !== "string" ||
    !Number.isFinite(data.revision) ||
    !Number.isFinite(data.updated) ||
    !["live", "stale", "stopped"].includes(data.status) ||
    !data.calibration
  )
    throw Error("Invalid calibration update");
  if (
    data.imu &&
    (!point(data.imu.acceleration_m_s2) ||
      !point(data.imu.angular_velocity_rad_s) ||
      !point(data.imu.gravity_direction_depth) ||
      !Number.isFinite(data.imu.camera_tilt_degrees))
  )
    throw Error("Invalid IMU update");
  if (
    data.cloud &&
    (!Array.isArray(data.cloud.points) ||
      data.cloud.points.length > 4000 ||
      !data.cloud.points.every(point))
  )
    throw Error("Invalid point cloud update");
  const plane = data.saved?.result?.plane;
  if (
    plane &&
    (!point(plane.n) ||
      !point(plane.p) ||
      !Number.isFinite(plane.d) ||
      plane.p_unit !== "mm" ||
      plane.d_unit !== "mm")
  )
    throw Error("Invalid floor plane");
  return data;
}
