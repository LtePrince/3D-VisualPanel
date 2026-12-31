import type { Job } from "@/types/resources";
import type { Point3, Settings } from "@/types/results";
import type {
  RigCalibration,
  RigCalibrationRequest,
  RigCameraSettings,
  RigCapture,
  RigDevice,
  RigHistory,
  RigJobKind,
  RigLevelResult,
  RigLive,
  RigRecordingRequest,
  RigSequence,
} from "@/types/rig";
import { validFloorPlane } from "./calibration";
import { api, apiResponse, apiUrl } from "./client";

const id = (value: unknown): value is string =>
  typeof value === "string" && /^[a-f0-9]{32}$/.test(value);
const point = (value: unknown): value is Point3 =>
  Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
const jpeg = (value: unknown): value is string =>
  typeof value === "string" &&
  value.startsWith("/9j/") &&
  value.length <= 8 * 1024 * 1024;

export async function listRigDevices(
  settings: Settings,
  signal: AbortSignal,
): Promise<RigDevice[]> {
  const response = await fetch(apiUrl(settings, "/rigs/devices"), {
    signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
    cache: "no-store",
  });
  if (response.status === 404)
    throw Error(
      "Camera discovery is unavailable. Rebuild pdse_k4a and restart PDSE.",
    );
  const data = await response.json();
  if (!response.ok)
    throw Error(
      typeof data?.detail === "string"
        ? data.detail
        : "Camera discovery failed.",
    );
  const devices = data?.devices;
  if (!Array.isArray(devices) || devices.length > 256)
    throw Error("Invalid camera list.");
  const indices = new Set<number>();
  const serials = new Set<string>();
  for (const device of devices) {
    if (
      !Number.isInteger(device?.index) ||
      device.index < 0 ||
      device.index > 255 ||
      typeof device.serial_number !== "string" ||
      !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(device.serial_number) ||
      indices.has(device.index) ||
      serials.has(device.serial_number)
    )
      throw Error("Invalid or duplicate camera identity. Rescan cameras.");
    indices.add(device.index);
    serials.add(device.serial_number);
  }
  return devices.sort((a, b) => a.index - b.index);
}

function validTiming(data: RigLive) {
  const { offset_us, tolerance_us, depth_skew_us, color_skew_us, skew_us } =
    data;
  return (
    [offset_us, tolerance_us, depth_skew_us, color_skew_us].every(
      Number.isSafeInteger,
    ) &&
    offset_us >= 160 &&
    offset_us <= 1000 &&
    tolerance_us >= 1 &&
    tolerance_us <= 5000 &&
    typeof data.synchronized === "boolean" &&
    (data.synchronized
      ? skew_us === depth_skew_us &&
        Math.abs(depth_skew_us) <= tolerance_us &&
        Math.abs(color_skew_us) <= tolerance_us
      : skew_us === null)
  );
}

// Invalid optional alignment must not discard an otherwise usable pair or record.
function levelResult(
  source: RigLive | RigCalibration,
): RigLevelResult | undefined {
  const level = source.level;
  if (
    (level?.status !== "floor" && level?.status !== "gravity") ||
    (level.serial_a !== undefined && level.serial_a !== source.serial_a) ||
    (level.calibration_a !== undefined &&
      "calibration_a" in source &&
      level.calibration_a !== source.calibration_a) ||
    (level.status === "gravity" && level.plane != null) ||
    !point(level.up) ||
    Math.abs(Math.hypot(...level.up) - 1) > 1e-3 ||
    !Number.isFinite(level.tilt_degrees) ||
    level.tilt_degrees < 0 ||
    level.tilt_degrees > 180 ||
    Math.abs(Math.cos((level.tilt_degrees * Math.PI) / 180) + level.up[1]) >
      1e-3
  )
    return;
  if (
    level.status === "floor" &&
    (!validFloorPlane(level.plane) ||
      level.plane.n.some((n, i) => Math.abs(n - level.up[i]) > 1e-3))
  )
    return;
  return level;
}

export async function readRigPreview(
  settings: Settings,
  jobId: string,
  signal: AbortSignal,
): Promise<RigLive | undefined> {
  const response = await fetch(
    apiUrl(settings, `/jobs/${jobId}/rig-preview`, { include_rgb: "true" }),
    {
      signal,
      cache: "no-store",
    },
  );
  if (response.status === 204) return;
  if (response.status === 404) {
    const body = await response.json().catch(() => null);
    if (body?.detail?.startsWith("Waiting for ")) return;
    throw Error("This camera preview is no longer available.");
  }
  if (!response.ok) throw Error("Dual-camera preview unavailable.");
  const data = await response.json();
  if (data?.status === "starting") return;
  if (
    !data ||
    !["rgb", "cloud"].includes(data.mode) ||
    !Number.isFinite(data.updated) ||
    ![data.serial_a, data.serial_b].every((s) => typeof s === "string" && s) ||
    data.serial_a === data.serial_b ||
    !jpeg(data.rgb_a) ||
    !jpeg(data.rgb_b) ||
    !validTiming(data) ||
    (data.notice != null && typeof data.notice !== "string") ||
    ![data.points_a, data.points_b].every(
      (points) =>
        Array.isArray(points) && points.length <= 4000 && points.every(point),
    ) ||
    (data.mode === "cloud"
      ? !data.synchronized ||
        !id(data.calibration_id) ||
        !data.points_a.length ||
        !data.points_b.length
      : data.calibration_id !== null ||
        !!data.points_a.length ||
        !!data.points_b.length)
  )
    throw Error("Invalid or mismatched live preview.");
  return { ...data, level: levelResult(data) };
}

function validRecord(item: RigCapture | RigCalibration) {
  return (
    id(item?.id) &&
    Number.isFinite(item.created) &&
    [
      item.serial_a,
      item.serial_b,
      item.calibration_a,
      item.calibration_b,
    ].every((value) => typeof value === "string" && value.length > 0) &&
    item.serial_a !== item.serial_b
  );
}

function validCapture(item: RigCapture) {
  return (
    validRecord(item) &&
    item.schema_version === "pdse.rig-capture.v1" &&
    typeof item.name === "string" &&
    Number.isInteger(item.count) &&
    item.count >= 1 &&
    item.count <= 1000 &&
    typeof item.complete === "boolean" &&
    Number.isFinite(item.max_skew_us) &&
    item.max_skew_us >= 0 &&
    (item.settings === undefined ||
      (typeof item.settings?.color === "string" &&
        typeof item.settings.depth === "string" &&
        Number.isInteger(item.settings.fps)))
  );
}

function validCalibration(item: RigCalibration) {
  return (
    validRecord(item) &&
    item.schema_version === "pdse.rig-calibration.v1" &&
    id(item.capture_id) &&
    item.transform === "depth_b_to_depth_a" &&
    item.position_unit === "mm" &&
    Number.isFinite(item.square_mm) &&
    item.square_mm > 0 &&
    Number.isFinite(item.baseline_mm) &&
    item.baseline_mm > 0 &&
    Number.isFinite(item.rms_px) &&
    item.rms_px >= 0 &&
    Array.isArray(item.used_indices) &&
    item.used_indices.length >= 5 &&
    item.used_indices.every((index) => Number.isInteger(index) && index > 0) &&
    Array.isArray(item.rejected) &&
    item.rejected.every(
      (row) =>
        Number.isInteger(row?.index) &&
        row.index > 0 &&
        typeof row.reason === "string",
    )
  );
}

export async function listRigs(
  settings: Settings,
  signal: AbortSignal,
): Promise<RigHistory> {
  const data = await api<RigHistory>(settings, "/rigs", {
    signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
  });
  if (
    typeof data?.directory !== "string" ||
    !data.directory ||
    !Array.isArray(data.captures) ||
    !data.captures.every(validCapture) ||
    !Array.isArray(data.calibrations) ||
    !data.calibrations.every(validCalibration)
  )
    throw Error("Invalid dual-camera history.");

  const newest = (
    a: RigCapture | RigCalibration,
    b: RigCapture | RigCalibration,
  ) => b.created - a.created || a.id.localeCompare(b.id);
  return {
    directory: data.directory,
    captures: data.captures.sort(newest),
    calibrations: data.calibrations.sort(newest).map((item) => ({
      ...item,
      level: levelResult(item),
    })),
  };
}

export const rigBoardUrl = (settings: Settings) =>
  apiUrl(settings, "/rigs/board.pdf");

export function rigCalibrationUrl(settings: Settings, calibrationId: string) {
  if (!id(calibrationId)) throw Error("Invalid calibration ID.");
  return apiUrl(settings, `/rigs/calibrations/${calibrationId}`);
}

async function submitRigJob(
  settings: Settings,
  route: string,
  kind: RigJobKind,
  input: RigCameraSettings | RigSequence | RigCalibrationRequest,
) {
  const response = await apiResponse(settings, route, {
    method: "POST",
    body: JSON.stringify(input),
  });
  const job: Job = await response.json();
  if (
    response.status !== 202 ||
    job?.kind !== kind ||
    !id(job.id) ||
    job.status !== "running" ||
    typeof job.directory !== "string" ||
    !Number.isFinite(job.created) ||
    !Number.isInteger(job.captures_read) ||
    !Number.isFinite(job.elapsed_seconds)
  )
    throw Error("Unexpected dual-camera job response.");
  return job;
}

export function startRigPreview(settings: Settings, input: RigCameraSettings) {
  return submitRigJob(settings, "/jobs/rig-preview", "rig_preview", input);
}

export function startRigRecording(
  settings: Settings,
  input: RigRecordingRequest,
) {
  return "duration" in input
    ? submitRigJob(settings, "/jobs/rig-recording", "rig_recording", input)
    : submitRigJob(settings, "/jobs/rig-photo", "rig_photo", input);
}

export async function captureRigSequence(
  settings: Settings,
  jobId: string,
  sequence: RigSequence,
) {
  if (!id(jobId)) throw Error("Invalid preview ID.");
  const job = await submitRigJob(
    settings,
    `/jobs/${jobId}/rig-capture`,
    "rig_capture",
    sequence,
  );
  if (job.id !== jobId || job.photo_count !== sequence.count)
    throw Error("Capture does not match the active preview.");
  return job;
}

export async function calibrateRig(
  settings: Settings,
  input: RigCalibrationRequest,
) {
  if (!id(input.capture_id)) throw Error("Invalid sequence ID.");
  const job = await submitRigJob(
    settings,
    "/jobs/rig-calibration",
    "rig_calibration",
    input,
  );
  if (job.source_id !== input.capture_id)
    throw Error("Calibration does not match the selected sequence.");
  return job;
}
