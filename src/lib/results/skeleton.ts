import { isDualSession, type Resource } from "../../types/resources";
import { skeletonFitStrategies } from "../../types/skeleton";
import type { Recording } from "@/types/results";
import type {
  JointResidual,
  RgbSource,
  SkeletonFit,
  SkeletonMetrics,
  SkeletonRun,
  SkeletonSelection,
  SkeletonTemplate,
} from "@/types/skeleton";
import { parseFloorReference } from "../api/calibration";
import { parseRigSource } from "./parse";

const HEAD_MAPPING = "k4abt32-skel24.v3";

const text = (v: unknown): v is string => typeof v === "string" && !!v.trim();
const digest = (v: unknown): v is string => text(v) && /^[0-9a-f]{64}$/.test(v);
const nonnegative = (v: number) => Number.isFinite(v) && v >= 0;
const positive = (v: number) => Number.isFinite(v) && v > 0;
const supportedStrategy = (value: unknown) =>
  value === undefined ||
  skeletonFitStrategies.some((item) => item.enabled && item.value === value);
const integer = (v: number) => Number.isSafeInteger(v) && v >= 0;
const fixed = <T>(
  values: T[],
  size: number,
  valid: (value: T, index: number) => boolean,
) => Array.isArray(values) && values.length === size && values.every(valid);
const point = (v: number[]) => fixed(v, 3, Number.isFinite);
const names = (v: string[], size: number) =>
  fixed(v, size, text) && new Set(v).size === size;
const camera = (
  v: SkeletonFit["observation"]["coordinates"] & {
    scale?: string;
    orientation_order?: string;
  },
) =>
  v?.frame === "depth_camera" &&
  v.unit === "mm" &&
  v.x === "right" &&
  v.y === "down" &&
  v.z === "forward" &&
  (v.scale === undefined || v.scale === "metric") &&
  (v.orientation_order === undefined || v.orientation_order === "wxyz");

export function isSkeletonTemplate(value: unknown): value is SkeletonTemplate {
  const t = value as SkeletonTemplate | null;
  return (
    (t?.version === "1.1.1" || t?.version === "3.0.2") &&
    (t.gender === "female" || t.gender === "male")
  );
}

// Playback may synthesize a frame index. Both preview and fitting need a true capture ID.
function recordingCapture(recording: Recording, frameIndex: number) {
  const raw = recording.raw as {
    schema_version?: string;
    skeleton_definition?: string;
    source_file?: string;
    input_type?: string;
    calibration?: { id?: string };
    coordinates: SkeletonFit["observation"]["coordinates"];
    frames?: { frame_id?: number; status?: string }[];
  };
  const frame = recording.frames[frameIndex];
  const capture = raw?.frames?.[frameIndex];
  if (!frame || capture?.frame_id !== frame.id) return null;
  return {
    raw,
    frame,
    status: capture.status,
    source_file: raw.source_file,
    input_type: raw.input_type,
    frame_id: frame.id,
    timestamp_usec: frame.timestampUs,
    camera_calibration_id: raw.calibration?.id,
  };
}

export function resolveRgbSource(
  media: Resource[],
  fit: SkeletonFit | null,
  recording: Recording | null,
  frameIndex: number,
): RgbSource | null {
  const input = fit
    ? fit.input
    : recording && recordingCapture(recording, frameIndex);
  if (!input) return null;
  const {
    source_file,
    input_type,
    frame_id,
    timestamp_usec,
    camera_calibration_id,
  } = input;
  if (
    !text(source_file) ||
    (input_type !== "rgbd_photo" && input_type !== "rgbd_recording") ||
    !digest(camera_calibration_id)
  )
    return null;

  // A host and a container can mount the same media at different paths.
  const rig = fit ? fit.input.rig : recording?.rig;
  const kind = input_type === "rgbd_photo" ? "photo" : "video";
  const compatible = media.filter((item) => {
    if (rig)
      return (
        isDualSession(item) &&
        item.kind === rig.media_kind &&
        item.session_id === rig.session_id &&
        item.calibration_id === rig.calibration_id
      );
    return item.camera_mode !== "dual" && item.kind === kind;
  });
  let item = compatible.find((r) => r.path === source_file);
  if (!item) {
    const name = source_file.split(/[\\/]/).pop();
    const matches = compatible.filter((r) => r.name === name);
    if (matches.length !== 1) return null;
    item = matches[0];
  }
  return { path: item.path, frame_id, timestamp_usec, camera_calibration_id };
}

export function getSkeletonSelection(
  recording: Recording,
  frameIndex: number,
  resource: Resource,
  chosenBodyId: number | null,
): SkeletonSelection | null {
  const capture = recordingCapture(recording, frameIndex);
  if (!capture) return null;
  const { raw, frame } = capture;
  const { sha256 } = recording;
  if (
    !resource.valid ||
    resource.kind !== "json" ||
    resource.id !== recording.id ||
    !text(resource.path) ||
    !digest(sha256) ||
    raw.schema_version !== "pdse.keypoints.v1" ||
    raw.skeleton_definition !== "k4abt-32-v1.1" ||
    !text(raw.source_file) ||
    !["rgbd_recording", "rgbd_photo"].includes(raw.input_type ?? "") ||
    !camera(raw.coordinates) ||
    recording.jointNames.length !== 32 ||
    (capture.status !== "detected" && capture.status !== "partial")
  )
    return null;
  const id =
    chosenBodyId ?? (frame.bodies.length === 1 ? frame.bodies[0].id : null);
  const bodies = frame.bodies.filter((item) => item.id === id);
  if (
    bodies.length !== 1 ||
    bodies[0].id >= 0xffffffff ||
    bodies[0].confidence.includes(null) ||
    bodies[0].validity.includes(null)
  )
    return null;
  return {
    path: resource.path,
    keypoints_sha256: sha256,
    frame_id: frame.id,
    timestamp_usec: frame.timestampUs,
    body_id: bodies[0].id,
  };
}

export function matchesSkeletonRun(
  run: SkeletonRun,
  selection: Omit<SkeletonSelection, "path"> | null,
) {
  return (
    !!selection &&
    selection.keypoints_sha256 === run.keypoints_sha256 &&
    selection.frame_id === run.frame_id &&
    selection.timestamp_usec === run.timestamp_usec &&
    selection.body_id === run.body_id
  );
}

export function parseSkeletonRuns(raw: unknown): SkeletonRun[] {
  const items = (raw as { items?: SkeletonRun[] } | null)?.items;
  if (
    !Array.isArray(items) ||
    items.some(
      (run) =>
        !isSkeletonTemplate(run) ||
        !supportedStrategy(run.fit_strategy) ||
        !text(run.id) ||
        run.id.startsWith(".") ||
        /[/\\]/.test(run.id) ||
        run.id.includes("\0") ||
        !nonnegative(run.modified) ||
        !text(run.keypoints_file) ||
        !digest(run.keypoints_sha256) ||
        ![
          run.frame_id,
          run.timestamp_usec,
          run.body_id,
          run.constraint_count,
        ].every(integer) ||
        run.body_id >= 0xffffffff ||
        run.constraint_count === 0 ||
        !nonnegative(run.weighted_rmse_mm) ||
        !text(run.termination_reason),
    ) ||
    new Set(items.map((run) => run.id)).size !== items.length
  )
    throw Error("Invalid SKEL history.");
  return items;
}

function validateObservation(o: SkeletonFit["observation"]) {
  if (
    !camera(o?.coordinates) ||
    !names(o.joint_names, 32) ||
    !fixed(o.joint_positions, 32, point) ||
    (o.joint_orientations !== undefined &&
      !fixed(o.joint_orientations, 32, (q) => fixed(q, 4, Number.isFinite))) ||
    !fixed(o.joint_confidences, 32, (v) => integer(v) && v <= 3) ||
    !fixed(o.joint_validity, 32, (v) => typeof v === "boolean") ||
    (o.bone_list !== null &&
      (!Array.isArray(o.bone_list) ||
        !o.bone_list.every((edge) =>
          fixed(edge, 2, (v) => o.joint_names.includes(v)),
        )))
  )
    throw Error("Invalid SKEL source observation.");
}

function validateSkeleton(s: SkeletonFit["skeleton"]) {
  if (
    !names(s?.joint_names, 24) ||
    !fixed(s.parents, 24, (p, i) =>
      i === 0 ? p === -1 : integer(p) && p < i,
    ) ||
    !fixed(s.joint_positions_mm, 24, point) ||
    !fixed(s.joint_orientations, 24, (m) => fixed(m, 3, point))
  )
    throw Error("Invalid SKEL joints or topology.");
}

function validateSurface(fit: SkeletonFit) {
  if (fit.fit_strategy !== "local_point_cloud") {
    if ("surface" in fit.quality)
      throw Error("Unexpected surface diagnostics for a keypoint fit.");
    return;
  }
  const surface =
    fit.schema_version === "pdse.skeleton.v2" && fit.quality.surface;
  if (
    !surface ||
    typeof surface.accepted !== "boolean" ||
    !Array.isArray(surface.views) ||
    !surface.views.length ||
    !surface.views.every(
      (v) => v === "a" || (v === "b" && fit.input.camera_mode === "dual"),
    ) ||
    new Set(surface.views).size !== surface.views.length ||
    !integer(surface.correspondence_count) ||
    !surface.correspondence_count ||
    ![
      surface.before_rmse_mm,
      surface.after_rmse_mm,
      surface.keypoint_rmse_mm,
    ].every(nonnegative) ||
    surface.after_rmse_mm > surface.before_rmse_mm ||
    (!surface.accepted && surface.after_rmse_mm !== surface.before_rmse_mm) ||
    !Array.isArray(surface.regions) ||
    !surface.regions.every(
      (region) =>
        text(region?.name) &&
        integer(region.count) &&
        region.count > 0 &&
        nonnegative(region.before_rmse_mm) &&
        nonnegative(region.after_rmse_mm),
    ) ||
    new Set(surface.regions.map((r) => r.name)).size !==
      surface.regions.length ||
    surface.regions.reduce((total, r) => total + r.count, 0) !==
      surface.correspondence_count
  )
    throw Error("Invalid SKEL surface diagnostics.");
}

function validateQuality(fit: SkeletonFit) {
  const { mapping, quality, skeleton, observation } = fit;
  const validMetrics = (v: SkeletonMetrics) =>
    v &&
    [v.mean_mm, v.rmse_mm, v.max_mm, v.weighted_rmse_mm].every(nonnegative);
  const validHeadAlignment = (row: JointResidual) => {
    const alignment = row.head_alignment;
    if (alignment === undefined) return true;
    return (
      fit.schema_version === "pdse.skeleton.v2" &&
      mapping.version === HEAD_MAPPING &&
      row.source_name === "HEAD" &&
      row.target_name === "head" &&
      point(alignment?.target_mm) &&
      point(alignment.offset_mm) &&
      nonnegative(alignment.raw_error_after_mm) &&
      Array.isArray(alignment.landmarks) &&
      alignment.landmarks.length > 0 &&
      alignment.landmarks.every((name) =>
        observation.joint_names.includes(name),
      )
    );
  };
  const validResidual = (r: JointResidual) =>
    r &&
    observation.joint_names.includes(r.source_name) &&
    skeleton.joint_names.includes(r.target_name) &&
    nonnegative(r.weight) &&
    [r.observed_mm, r.fitted_mm, r.residual_xyz_mm].every(point) &&
    [r.error_before_mm, r.error_after_mm].every(nonnegative) &&
    validHeadAlignment(r);
  if (
    !text(mapping?.version) ||
    !Array.isArray(mapping.active) ||
    !Array.isArray(mapping.excluded) ||
    !mapping.excluded.every(
      (r) =>
        text(r?.reason) &&
        nonnegative(r.weight) &&
        observation.joint_names.includes(r.source_name) &&
        (r.target_name === null ||
          skeleton.joint_names.includes(r.target_name)),
    ) ||
    !validMetrics(quality?.before) ||
    !validMetrics(quality.after) ||
    mapping.active.length !== quality.constraint_count ||
    !fixed(
      quality.joint_residuals,
      quality.constraint_count,
      (r) =>
        validResidual(r) &&
        r.weight > 0 &&
        mapping.active.some(
          (m) =>
            m?.source_name === r.source_name &&
            m.target_name === r.target_name &&
            m.weight === r.weight,
        ),
    ) ||
    new Set(quality.joint_residuals.map((r) => r.source_name)).size !==
      quality.constraint_count
  )
    throw Error("Invalid SKEL mapping or residuals.");
  const pelvis = quality.pelvis_diagnostic;
  if (
    pelvis !== undefined &&
    (!validResidual(pelvis) ||
      pelvis.source_name !== "PELVIS" ||
      pelvis.target_name !== "pelvis" ||
      pelvis.weight !== 0)
  )
    throw Error("Invalid SKEL pelvis diagnostic.");
  if (fit.schema_version === "pdse.skeleton.v2") {
    const { shoulders, angular_residuals } = fit.quality;
    if (
      (mapping.version !== "k4abt32-skel24.v2" &&
        mapping.version !== HEAD_MAPPING) ||
      (mapping.version === HEAD_MAPPING && quality.constraint_count > 13)
    )
      throw Error("Invalid SKEL position mapping.");
    if (
      !Number.isFinite(shoulders?.width_error_mm) ||
      !nonnegative(shoulders.midpoint_error_mm) ||
      !Array.isArray(angular_residuals) ||
      !angular_residuals.every(
        (r) =>
          text(r?.name) &&
          ["direction", "orientation", "landmark"].includes(r.kind) &&
          (r.bone === undefined || skeleton.joint_names.includes(r.bone)) &&
          positive(r.weight) &&
          [r.error_before_deg, r.error_after_deg].every(
            (angle) => nonnegative(angle) && angle <= 180,
          ),
      )
    )
      throw Error("Invalid SKEL shoulder or angular diagnostics.");
  }
}

function validateShape(fit: SkeletonFit) {
  const { betas, betas_fixed } = fit.parameters;
  if (betas_fixed !== true || !fixed(betas, 10, Number.isFinite))
    throw Error("Invalid SKEL shape coefficients.");
  const template = betas.every((v) => v === 0);
  if (fit.schema_version === "pdse.skeleton.v1") {
    if (!template) throw Error("Expected fixed SKEL template.");
    return;
  }
  const { shape } = fit;
  if (
    !shape ||
    (shape.source !== "estimated" && shape.source !== "template") ||
    !integer(shape.iterations) ||
    !nonnegative(shape.initial_loss) ||
    !nonnegative(shape.final_loss) ||
    shape.final_loss > shape.initial_loss ||
    !Array.isArray(shape.segments) ||
    (shape.source === "estimated" &&
      (shape.reason !== null || !shape.segments.length)) ||
    (shape.source === "template" && (!template || !text(shape.reason))) ||
    !shape.segments.every(
      (s) =>
        text(s?.name) &&
        positive(s.weight) &&
        (s.sigma_mm === undefined || positive(s.sigma_mm)) &&
        [s.observed_mm, s.template_mm, s.estimated_mm].every(positive),
    )
  )
    throw Error("Invalid SKEL shape diagnostics.");
  const betaLimit =
    fit.mapping?.version === HEAD_MAPPING &&
    shape.segments.some((segment) => segment.name === "spine_to_head")
      ? 3
      : 2;
  if (betas.some((value) => Math.abs(value) > betaLimit))
    throw Error("SKEL shape coefficient out of range.");
}

function validateOptimization(fit: SkeletonFit) {
  const {
    initial_poses,
    active_pose_indices: active,
    frozen_pose_indices: frozen,
    stages,
  } = fit.optimization;
  const required = fit.schema_version === "pdse.skeleton.v2";
  if (
    (required || initial_poses !== undefined) &&
    (!initial_poses || !fixed(initial_poses, 46, Number.isFinite))
  )
    throw Error("Invalid initial SKEL pose.");
  if (required || active !== undefined || frozen !== undefined) {
    if (!Array.isArray(active) || !Array.isArray(frozen))
      throw Error("Missing SKEL pose indices.");
    const all = [...active, ...frozen];
    if (
      !fixed(all, 46, (i) => integer(i) && i < 46) ||
      new Set(all).size !== 46
    )
      throw Error("Invalid SKEL pose indices.");
  }
  if (required || stages !== undefined) {
    if (
      !Array.isArray(stages) ||
      !stages.length ||
      !stages.every(
        (s) =>
          text(s?.name) &&
          integer(s.iterations) &&
          nonnegative(s.initial_loss) &&
          nonnegative(s.final_loss) &&
          text(s.termination_reason),
      )
    )
      throw Error("Invalid SKEL optimizer stages.");
  }
  if (fit.schema_version === "pdse.skeleton.v2") {
    const { pose_names, frozen_reasons, frozen_pose_indices } =
      fit.optimization;
    if (
      !names(pose_names, 46) ||
      !frozen_reasons ||
      typeof frozen_reasons !== "object" ||
      Array.isArray(frozen_reasons) ||
      Object.keys(frozen_reasons).length !== frozen_pose_indices.length ||
      !frozen_pose_indices.every((i) => text(frozen_reasons[i]))
    )
      throw Error("Invalid SKEL parameter names or freeze reasons.");
  }
}

export function parseSkeletonFit(raw: unknown, run: SkeletonRun): SkeletonFit {
  const fit = raw as SkeletonFit | null;
  if (
    (fit?.schema_version !== "pdse.skeleton.v1" &&
      fit?.schema_version !== "pdse.skeleton.v2") ||
    fit.status !== "completed" ||
    !supportedStrategy(fit.fit_strategy) ||
    (fit.fit_strategy ?? "keypoints") !== (run.fit_strategy ?? "keypoints") ||
    !camera(fit.coordinates) ||
    fit.coordinates.floor_applied !== false ||
    fit.meshes?.skeleton !== "skeleton.obj" ||
    fit.meshes?.skin !== "skin.obj"
  )
    throw Error("Invalid SKEL result, camera coordinates or mesh references.");
  const { input, model, parameters, optimization } = fit;
  if (input?.camera_mode === "dual") {
    parseRigSource(input.rig);
    if (
      !Number.isSafeInteger(input.pair_index) ||
      !input.pair_index ||
      input.pair_index < 1
    )
      throw Error("Invalid dual-camera pair index.");
  }
  if (
    input?.schema_version !== "pdse.keypoints.v1" ||
    input.skeleton_definition !== "k4abt-32-v1.1" ||
    !text(input.source_file) ||
    !["rgbd_photo", "rgbd_recording"].includes(input.input_type) ||
    (input.status !== undefined && !text(input.status)) ||
    input.keypoints_file !== run.keypoints_file ||
    !matchesSkeletonRun(run, input) ||
    model?.name !== "SKEL" ||
    model.device !== "cuda" ||
    !digest(model.weights_sha256) ||
    model.version !== run.version ||
    model.gender !== run.gender ||
    fit.quality?.constraint_count !== run.constraint_count ||
    fit.quality.after?.weighted_rmse_mm !== run.weighted_rmse_mm ||
    optimization?.termination_reason !== run.termination_reason
  )
    throw Error("SKEL result does not match the selected run.");
  if (
    parameters?.parameter_frame !== "skel_solver" ||
    !point(parameters.trans_m) ||
    !fixed(parameters.poses_rad, 46, Number.isFinite) ||
    !Array.isArray(optimization.warnings) ||
    !optimization.warnings.every(text)
  )
    throw Error("Invalid SKEL parameters or diagnostics.");
  validateObservation(fit.observation);
  validateSkeleton(fit.skeleton);
  validateShape(fit);
  validateOptimization(fit);
  validateQuality(fit);
  validateSurface(fit);
  if (fit.floor_calibration !== null)
    parseFloorReference(fit.floor_calibration);
  return fit;
}
