import type {
  Body,
  Frame,
  Point3,
  Recording,
  RigKeypointSource,
} from "../../types/results";
import { parseFloorReference } from "../api/calibration";
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw Error("Expected a JSON object.");
  return value as Record<string, unknown>;
}
function integer(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)
    throw Error(`Invalid ${label}.`);
  return value;
}
export function parseRigSource(value: unknown): RigKeypointSource {
  const { session_id, calibration_id, media_kind, reference_camera } =
    object(value);
  if (
    typeof session_id !== "string" ||
    !/^[0-9a-f]{32}$/.test(session_id) ||
    typeof calibration_id !== "string" ||
    !/^[0-9a-f]{32}$/.test(calibration_id) ||
    (media_kind !== "video" && media_kind !== "photo") ||
    reference_camera !== "a"
  )
    throw Error("Invalid dual-camera source or master camera.");
  return { session_id, calibration_id, media_kind, reference_camera };
}
export function parseRecording(
  raw: unknown,
  name: string,
  id: string,
): Recording {
  const data = object(raw),
    names = data.joint_names;
  if (
    !Array.isArray(names) ||
    !names.length ||
    names.length > 512 ||
    !names.every((n) => typeof n === "string") ||
    new Set(names).size !== names.length
  )
    throw Error("Invalid joint_names.");
  if (!Array.isArray(data.bone_list)) throw Error("Missing bone_list.");
  const edges = data.bone_list.map((edge): [number, number] => {
    if (!Array.isArray(edge) || edge.length !== 2)
      throw Error("Invalid bone edge.");
    const indices = edge.map((j) =>
      typeof j === "string" ? names.indexOf(j) : j,
    );
    if (
      !indices.every((j) => Number.isInteger(j) && j >= 0 && j < names.length)
    )
      throw Error("Bone edge references an unknown joint.");
    return indices as [number, number];
  });
  if (!Array.isArray(data.frames) || !data.frames.length)
    throw Error("The result contains no frames.");
  const rig =
    data.camera_mode === "dual" ? parseRigSource(data.rig) : undefined;
  // A multi-pair photo session is encoded as a recording for frame-level tools.
  const kind =
    rig?.media_kind ?? (data.input_type === "rgbd_photo" ? "photo" : "video");
  if (data.input_type === "rgbd_photo" && data.frames.length !== 1)
    throw Error("A photo result must contain exactly one frame.");
  const origin = integer(object(data.frames[0]).timestamp_usec, "timestamp");
  let previous = -1,
    previousPair = 0;
  const frames = data.frames.map((value, index): Frame => {
    const f = object(value),
      timestamp = integer(f.timestamp_usec, "timestamp");
    if (timestamp < previous) throw Error("Frame timestamps must be ordered.");
    previous = timestamp;
    const pairIndex = rig ? integer(f.pair_index, "pair index") : undefined;
    if (pairIndex !== undefined) {
      if (pairIndex <= previousPair)
        throw Error("Pair indices must be positive and increasing.");
      previousPair = pairIndex;
    }
    if (!Array.isArray(f.bodies)) throw Error("Missing bodies array.");
    const bodies = f.bodies.map((value): Body => {
      const b = object(value),
        points = b.joint_positions;
      if (
        !Array.isArray(points) ||
        points.length !== names.length ||
        !points.every(
          (p) =>
            Array.isArray(p) &&
            p.length === 3 &&
            p.every((n) => typeof n === "number" && Number.isFinite(n)),
        )
      )
        throw Error("Invalid joint_positions.");
      const confidence = b.joint_confidences;
      if (
        confidence !== undefined &&
        (!Array.isArray(confidence) ||
          confidence.length !== names.length ||
          !confidence.every((c) => Number.isInteger(c) && c >= 0 && c <= 3))
      )
        throw Error("Invalid joint_confidences.");
      const validity = b.joint_validity;
      if (
        validity !== undefined &&
        (!Array.isArray(validity) ||
          validity.length !== names.length ||
          !validity.every((v) => typeof v === "boolean"))
      )
        throw Error("Invalid joint_validity.");
      return {
        id: integer(b.body_id, "body ID"),
        positions: points as Point3[],
        confidence: Array.isArray(confidence)
          ? confidence
          : names.map(() => null),
        validity: Array.isArray(validity) ? validity : names.map(() => null),
      };
    });
    if (f.num_bodies !== undefined && f.num_bodies !== bodies.length)
      throw Error("Body count does not match bodies.");
    return {
      id:
        f.frame_id === undefined && !rig
          ? index
          : integer(f.frame_id, "frame ID"),
      pairIndex,
      timestampUs: timestamp,
      time: (timestamp - origin) / 1e6,
      status:
        typeof f.status === "string"
          ? f.status
          : bodies.length
            ? "detected"
            : "no_body",
      bodies,
    };
  });
  // The official K4ABT sample omits coordinates; its documented camera convention is known.
  const coord =
    data.coordinates === undefined
      ? { frame: "depth_camera", unit: "mm", scale: "metric" }
      : object(data.coordinates);
  if (
    coord.frame !== "depth_camera" ||
    coord.unit !== "mm" ||
    (coord.x !== undefined && coord.x !== "right") ||
    (coord.y !== undefined && coord.y !== "down") ||
    (coord.z !== undefined && coord.z !== "forward")
  )
    throw Error(
      "This viewer currently supports depth-camera coordinates in mm (X right, Y down, Z forward).",
    );
  return {
    id,
    name,
    kind,
    rig,
    jointNames: names,
    edges,
    frames,
    coordinates: {
      frame: "depth_camera",
      unit: "mm",
      scale: typeof coord.scale === "string" ? coord.scale : "unknown",
    },
    model:
      typeof data.k4abt_sdk_version === "string"
        ? `K4ABT ${data.k4abt_sdk_version}`
        : "Model unspecified",
    floorCalibration:
      data.floor_calibration == null
        ? null
        : parseFloorReference(data.floor_calibration),
    raw,
  };
}
export function nearestFrame(recording: Recording, time: number): number {
  let low = 0,
    high = recording.frames.length - 1;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (recording.frames[mid].time < time) low = mid + 1;
    else high = mid;
  }
  return low > 0 &&
    Math.abs(recording.frames[low - 1].time - time) <=
      Math.abs(recording.frames[low].time - time)
    ? low - 1
    : low;
}
