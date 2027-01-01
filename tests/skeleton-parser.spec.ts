import assert from "node:assert/strict";
import { test } from "@playwright/test";
import { readKeypointSource } from "../src/lib/api/client";
import { startSkeletonFit } from "../src/lib/api/skeleton";
import { readSkeletonClouds } from "../src/lib/api/skeleton-cloud";
import { DEFAULT_SETTINGS } from "../src/lib/config";
import { parseRecording } from "../src/lib/results/parse";
import {
  getSkeletonSelection,
  matchesSkeletonRun,
  parseSkeletonFit,
  parseSkeletonRuns,
  resolveRgbSource,
} from "../src/lib/results/skeleton";
import type { Resource } from "../src/types/resources";
import type { Point3 } from "../src/types/results";
import type { SkeletonFit, SkeletonRun } from "../src/types/skeleton";
import { floorReference } from "./fixtures/floor-reference";
import { enhancedFit, localFit } from "./fixtures/skeleton-fit";

const source: Resource = {
  id: "source",
  name: "source.json",
  path: "/outputs/json/source.json",
  kind: "json",
  size: 123,
  modified: 1,
  valid: true,
  error: null,
};
const capture = {
  frame_id: 91,
  body_id: 0,
  timestamp_usec: 10000,
  keypoints_sha256: "a".repeat(64),
};
const run: SkeletonRun = {
  ...capture,
  id: "fit-91",
  modified: 10,
  keypoints_file: source.path,
  gender: "female",
  version: "3.0.2",
  constraint_count: 8,
  weighted_rmse_mm: 1,
  termination_reason: "optimizer_stopped",
};
const camera = {
  frame: "depth_camera",
  unit: "mm",
  x: "right",
  y: "down",
  z: "forward",
} as const;
const names = Array.from({ length: 32 }, (_, i) =>
  i ? "Source" + i : "PELVIS",
);
names[13] = "HEAD";
names[14] = "NOSE";
names[15] = "EAR_LEFT";
names[16] = "EAR_RIGHT";
const positions = names.map((_, i): Point3 => [i, 0, 1000]);
const body = {
  body_id: 0,
  joint_positions: positions,
  joint_confidences: names.map(() => 2),
  joint_validity: names.map(() => true),
};
const recording = {
  schema_version: "pdse.keypoints.v1",
  skeleton_definition: "k4abt-32-v1.1",
  source_file: "capture.mkv",
  input_type: "rgbd_recording",
  coordinates: camera,
  joint_names: names,
  bone_list: [["PELVIS", "Source1"]],
  frames: [
    { frame_id: 83, status: "no_body", timestamp_usec: 0, bodies: [] },
    {
      frame_id: 91,
      status: "partial",
      timestamp_usec: 10000,
      bodies: [body, { ...body, body_id: 9 }],
    },
  ],
} as const;

function manifest(count = run.constraint_count): SkeletonFit {
  const joints = Array.from({ length: 24 }, (_, i) =>
    i ? "Target" + i : "pelvis",
  );
  joints[13] = "head";
  const active = names.slice(1, count + 1).map((name, i) => ({
    source_name: name,
    target_name: joints[i + 1],
    weight: 1,
  }));
  const metrics = { mean_mm: 1, rmse_mm: 1, max_mm: 1, weighted_rmse_mm: 1 };
  return {
    schema_version: "pdse.skeleton.v1",
    status: "completed",
    input: {
      ...capture,
      keypoints_file: run.keypoints_file,
      source_file: recording.source_file,
      schema_version: recording.schema_version,
      input_type: recording.input_type,
      skeleton_definition: recording.skeleton_definition,
      status: "partial",
    },
    observation: {
      joint_names: names,
      coordinates: camera,
      bone_list: null,
      joint_positions: positions,
      joint_validity: body.joint_validity,
      joint_confidences: body.joint_confidences,
    },
    mapping: {
      version: "test",
      active,
      excluded: names
        .filter((_, i) => i === 0 || i > count)
        .map((name) => ({
          source_name: name,
          target_name: null,
          weight: 0,
          reason: "not_mapped",
        })),
    },
    coordinates: { ...camera, floor_applied: false },
    floor_calibration: floorReference,
    model: {
      name: "SKEL",
      device: "cuda",
      weights_sha256: "b".repeat(64),
      version: run.version,
      gender: run.gender,
    },
    parameters: {
      betas: Array(10).fill(0),
      betas_fixed: true,
      poses_rad: Array(46).fill(0),
      trans_m: [0, 0, -1],
      parameter_frame: "skel_solver",
    },
    skeleton: {
      joint_names: joints,
      parents: joints.map((_, i) => i - 1),
      joint_positions_mm: joints.map((_, i) => [i, 1, 1000]),
      joint_orientations: joints.map(() => [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ]),
    },
    meshes: { skeleton: "skeleton.obj", skin: "skin.obj" },
    quality: {
      constraint_count: active.length,
      before: metrics,
      after: { ...metrics },
      joint_residuals: active.map((entry, i) => ({
        ...entry,
        observed_mm: positions[i + 1],
        fitted_mm: [i + 1, 1, 1000],
        residual_xyz_mm: [0, 1, 0],
        error_before_mm: 1,
        error_after_mm: 1,
      })),
    },
    optimization: { termination_reason: run.termination_reason, warnings: [] },
  };
}

test("selection uses the original capture and explicit body, including ID zero", () => {
  const parsed = {
    ...parseRecording(recording, source.name, source.id),
    sha256: capture.keypoints_sha256,
  };
  const choose = (index: number, id: number | null) =>
    getSkeletonSelection(parsed, index, source, id);
  assert.equal(choose(0, 0), null);
  assert.equal(choose(1, null), null);
  assert.equal(choose(1, 1), null);
  assert.deepEqual(choose(1, 0), { path: source.path, ...capture });
  assert.equal(
    getSkeletonSelection({ ...parsed, sha256: null }, 1, source, 0),
    null,
  );
  assert.equal(matchesSkeletonRun(run, choose(1, 9)), false);
  assert.equal(matchesSkeletonRun(run, choose(1, 0)), true);
  assert.equal(
    matchesSkeletonRun({ ...run, timestamp_usec: 10001 }, choose(1, 0)),
    false,
  );
  const frame = recording.frames[1];
  for (const value of [
    { ...frame, frame_id: undefined },
    { ...frame, bodies: [{ ...body, joint_confidences: undefined }] },
    { ...frame, bodies: [{ ...body, joint_validity: undefined }] },
  ]) {
    const legacy = parseRecording(
      { ...recording, frames: [value] },
      source.name,
      source.id,
    );
    assert.equal(
      getSkeletonSelection(
        { ...legacy, sha256: capture.keypoints_sha256 },
        0,
        source,
        0,
      ),
      null,
    );
  }
});

test("RGB matches a real capture without requiring a body or fingerprint", () => {
  const calibration = { id: "c".repeat(64) };
  const raw = { ...recording, calibration };
  const parsed = parseRecording(raw, source.name, source.id);
  const media: Resource = {
    ...source,
    kind: "video",
    name: "capture.mkv",
    path: "/lib/capture.mkv",
  };
  const copies = [media, { ...media, path: "/backup/capture.mkv" }];
  assert.deepEqual(resolveRgbSource([media], null, parsed, 0), {
    path: media.path,
    frame_id: 83,
    timestamp_usec: 0,
    camera_calibration_id: calibration.id,
  });
  assert.equal(resolveRgbSource(copies, null, parsed, 0), null);
  const fit = manifest();
  fit.input.source_file = media.path;
  fit.input.camera_calibration_id = calibration.id;
  assert.deepEqual(resolveRgbSource(copies, fit, parsed, 0), {
    path: media.path,
    frame_id: capture.frame_id,
    timestamp_usec: capture.timestamp_usec,
    camera_calibration_id: calibration.id,
  });
  const legacy = parseRecording(
    { ...raw, frames: [{ ...raw.frames[0], frame_id: undefined }] },
    source.name,
    source.id,
  );
  assert.equal(resolveRgbSource([media], null, legacy, 0), null);
});

test("dual snapshots and keypoints use the master frame of the matching session", () => {
  const folder = "standing_dual_1080p_NFOV_UNBINNED-dddddddd";
  const rig = {
    session_id: "d".repeat(32),
    media_kind: "photo",
    calibration_id: "c".repeat(32),
    reference_camera: "a",
  } as const;
  const data = {
    ...recording,
    camera_mode: "dual",
    source_file: `/workspace/photos/${folder}`,
    rig,
    calibration: { id: "a".repeat(64) },
    frames: recording.frames.map((frame, index) => ({
      ...frame,
      pair_index: index + 1,
    })),
  };
  const parsed = {
    ...parseRecording(data, source.name, source.id),
    sha256: capture.keypoints_sha256,
  };
  assert.equal(parsed.kind, "photo");
  assert.equal(parsed.frames[1].pairIndex, 2);
  assert.deepEqual(getSkeletonSelection(parsed, 1, source, 0), {
    path: source.path,
    ...capture,
  });
  const media: Resource = {
    ...source,
    kind: "photo",
    camera_mode: "dual",
    session_id: rig.session_id,
    calibration_id: rig.calibration_id,
    name: folder,
    path: `/lib/photos/${folder}`,
  };
  const expected = {
    path: media.path,
    frame_id: capture.frame_id,
    timestamp_usec: capture.timestamp_usec,
    camera_calibration_id: data.calibration.id,
  };
  assert.deepEqual(resolveRgbSource([media], null, parsed, 1), expected);
  assert.equal(
    resolveRgbSource([{ ...media, session_id: undefined }], null, parsed, 1),
    null,
  );
  const other = folder.replace("standing", "walking");
  assert.equal(
    resolveRgbSource(
      [{ ...media, name: other, path: `/lib/photos/${other}` }],
      null,
      parsed,
      1,
    ),
    null,
  );
  const fit = manifest();
  Object.assign(fit.input, {
    camera_mode: "dual",
    rig,
    pair_index: 2,
    source_file: data.source_file,
    camera_calibration_id: data.calibration.id,
  });
  assert.deepEqual(
    resolveRgbSource([media], parseSkeletonFit(fit, run), null, 0),
    expected,
  );
  const refined = localFit(fit);
  const localRun = { ...run, fit_strategy: refined.fit_strategy };
  assert.deepEqual(parseSkeletonFit(refined, localRun), refined);
  refined.quality.surface.views = ["b"];
  assert.deepEqual(parseSkeletonFit(refined, localRun), refined);
  assert.equal(
    resolveRgbSource([{ ...media, calibration_id: null }], null, parsed, 1),
    null,
  );
  assert.equal(
    resolveRgbSource(
      [{ ...media, session_id: "9".repeat(32), path: data.source_file }],
      null,
      parsed,
      1,
    ),
    null,
  );
  assert.throws(() =>
    parseRecording(
      { ...data, rig: { ...rig, reference_camera: "b" } },
      "invalid",
      "1",
    ),
  );
  assert.throws(() =>
    parseRecording(
      { ...data, frames: [data.frames[0], data.frames[0]] },
      "invalid",
      "1",
    ),
  );
  fit.input.pair_index = 0;
  assert.throws(() => parseSkeletonFit(fit, run));
});

test("SKEL history requires complete, distinct runs and immutable source identity", () => {
  const extended = { ...run, constraint_count: 13 };
  assert.deepEqual(parseSkeletonRuns({ items: [extended] }), [extended]);
  for (const items of [
    [run, run],
    [{ ...run, id: "../run" }],
    [{ ...run, keypoints_sha256: "stale" }],
    [{ ...run, constraint_count: 0 }],
    [{ ...run, weighted_rmse_mm: Infinity }],
  ])
    assert.throws(() => parseSkeletonRuns({ items }));
  const fit = manifest();
  const before = structuredClone(fit);
  assert.deepEqual(parseSkeletonFit(fit, run), before);
  for (const mismatch of [
    { constraint_count: 13 },
    { body_id: 1 },
    { frame_id: 0 },
    { timestamp_usec: 0 },
    { keypoints_sha256: "f".repeat(64) },
    { weighted_rmse_mm: 100 },
    { keypoints_file: "other.json" },
  ])
    assert.throws(() => parseSkeletonFit(fit, { ...run, ...mismatch }));
});

test("local refinement requires matching v2 surface diagnostics and an enabled strategy", () => {
  const fit = localFit(manifest());
  const localRun = { ...run, fit_strategy: fit.fit_strategy };
  const items = [run, { ...localRun, id: "refined" }];
  assert.deepEqual(parseSkeletonRuns({ items }), items);
  for (const invalid of ["depth_point_cloud", null, "other"])
    assert.throws(() =>
      parseSkeletonRuns({ items: [{ ...run, fit_strategy: invalid }] }),
    );
  assert.deepEqual(parseSkeletonFit(fit, localRun), fit);
  const retained = localFit(manifest(), false);
  assert.deepEqual(parseSkeletonFit(retained, localRun), retained);
  assert.throws(() => parseSkeletonFit(fit, run));
  assert.throws(() =>
    parseSkeletonFit({ ...fit, fit_strategy: "keypoints" }, run),
  );
  for (const base of [manifest(), enhancedFit(manifest())])
    assert.throws(() =>
      parseSkeletonFit({ ...base, fit_strategy: fit.fit_strategy }, localRun),
    );

  const { surface } = fit.quality;
  const [region] = surface.regions;
  for (const fields of [
    { accepted: 1 },
    { views: [] },
    { views: ["b"] },
    { views: ["a", "a"] },
    { keypoint_rmse_mm: NaN },
    { before_rmse_mm: Infinity },
    { after_rmse_mm: -1 },
    { after_rmse_mm: surface.before_rmse_mm + 1 },
    { accepted: false, after_rmse_mm: surface.before_rmse_mm - 1 },
    { correspondence_count: 0 },
    { correspondence_count: 121 },
    { regions: [] },
    {
      regions: [
        { ...region, count: 60 },
        { ...region, count: 60 },
      ],
    },
    { regions: [{ ...region, count: 120, name: " " }] },
    { regions: [{ ...region, count: 120, after_rmse_mm: NaN }] },
    { regions: [{ ...region, count: 120, before_rmse_mm: -1 }] },
    {
      regions: [
        { ...region, count: 120 },
        { ...region, name: "Other", count: 0 },
      ],
    },
  ]) {
    const quality = { ...fit.quality, surface: { ...surface, ...fields } };
    assert.throws(
      () => parseSkeletonFit({ ...fit, quality }, localRun),
      /surface/,
    );
  }
});

test("v2 reads shape and solver diagnostics without changing the manifest", () => {
  const fit = enhancedFit(manifest());
  const original = structuredClone(fit);
  assert.deepEqual(parseSkeletonFit(fit, run), original);
  const fallback = enhancedFit(manifest());
  fallback.shape = {
    source: "template",
    reason: "insufficient_segments",
    segments: [],
    initial_loss: 0,
    final_loss: 0,
    iterations: 0,
  };
  fallback.parameters.betas.fill(0);
  fallback.quality.angular_residuals = [];
  assert.deepEqual(parseSkeletonFit(fallback, run), fallback);
  fallback.parameters.betas[0] = 0.5;
  assert.throws(() => parseSkeletonFit(fallback, run));
  assert.throws(() =>
    parseSkeletonFit({ ...fit, schema_version: "pdse.skeleton.v1" }, run),
  );
  assert.throws(() =>
    parseSkeletonFit({ ...fit, schema_version: "pdse.skeleton.v3" }, run),
  );
  assert.throws(() =>
    parseSkeletonFit(
      { ...manifest(), schema_version: "pdse.skeleton.v2" },
      run,
    ),
  );
});

test("v3 mapping accepts a thirteenth HEAD position and rejects unknown mappings", () => {
  const fit = enhancedFit(manifest(13));
  fit.mapping.version = "k4abt32-skel24.v3";
  const headRun = { ...run, constraint_count: 13 };
  const parsed = parseSkeletonFit(fit, headRun);
  const head = parsed.quality.joint_residuals.find(
    (row) => row.source_name === "HEAD",
  );
  assert.equal(head?.target_name, "head");
  fit.mapping.version = "k4abt32-skel24.v4";
  assert.throws(() => parseSkeletonFit(fit, headRun));
  const extra = enhancedFit(manifest(14));
  extra.mapping.version = "k4abt32-skel24.v3";
  assert.throws(() =>
    parseSkeletonFit(extra, { ...run, constraint_count: 14 }),
  );
});

test("only a mapped v3 HEAD can carry a corrected target and its SDK landmarks", () => {
  const fit = enhancedFit(manifest(13));
  const headRun = { ...run, constraint_count: 13 };
  fit.mapping.version = "k4abt32-skel24.v3";
  const row = fit.quality.joint_residuals[12];
  const alignment = {
    target_mm: [13, 2, 1000] as Point3,
    offset_mm: [0, 2, 0] as Point3,
    raw_error_after_mm: 1,
    landmarks: ["NOSE", "EAR_LEFT", "EAR_RIGHT"],
  };
  row.head_alignment = alignment;
  row.residual_xyz_mm = [0, -1, 0];
  const original = structuredClone(fit);
  assert.deepEqual(parseSkeletonFit(fit, headRun), original);
  for (const invalid of [
    { target_mm: [1, 2] },
    { offset_mm: [0, Infinity, 0] },
    { raw_error_after_mm: -1 },
    { landmarks: [] },
    { landmarks: ["unknown"] },
  ]) {
    Object.assign(row, { head_alignment: { ...alignment, ...invalid } });
    assert.throws(() => parseSkeletonFit(fit, headRun));
  }
  row.head_alignment = alignment;
  fit.mapping.version = "k4abt32-skel24.v2";
  assert.throws(() => parseSkeletonFit(fit, headRun));
  fit.mapping.version = "k4abt32-skel24.v3";
  fit.quality.joint_residuals[0].head_alignment = alignment;
  assert.throws(() => parseSkeletonFit(fit, headRun));
});

test("only v3 mapping with a spine_to_head segment widens the shape bounds", () => {
  const fit = enhancedFit(manifest(13));
  const headRun = { ...run, constraint_count: 13 };
  fit.mapping.version = "k4abt32-skel24.v3";
  fit.parameters.betas[0] = -2;
  assert.deepEqual(parseSkeletonFit(fit, headRun), fit);
  fit.parameters.betas[0] = -2.01;
  assert.throws(() => parseSkeletonFit(fit, headRun));
  fit.shape.segments.push({ ...fit.shape.segments[0], name: "spine_to_head" });
  fit.parameters.betas[0] = -3;
  fit.parameters.betas[1] = 3;
  assert.deepEqual(parseSkeletonFit(fit, headRun), fit);
  for (const value of [-3.01, 3.01]) {
    fit.parameters.betas[0] = value;
    assert.throws(() => parseSkeletonFit(fit, headRun));
  }
  const legacy = enhancedFit(manifest());
  legacy.shape.segments = fit.shape.segments;
  legacy.parameters.betas[0] = 2.01;
  assert.throws(() => parseSkeletonFit(legacy, run));
});

test("v2 rejects invalid shape, angles, pose partition and stages", () => {
  const fit = enhancedFit(manifest());
  const mutations: ((f: typeof fit) => void)[] = [
    (f) => f.parameters.betas.pop(),
    (f) => (f.parameters.betas[0] = -2.01),
    (f) => (f.parameters.betas[2] = NaN),
    (f) => (f.mapping.version = "k4abt32-skel24.v1"),
    (f) => (f.shape.segments = []),
    (f) => (f.shape.segments[0].observed_mm = -1),
    (f) => (f.shape.segments[0].sigma_mm = 0),
    (f) => (f.shape.segments[0].weight = Infinity),
    (f) => (f.shape.initial_loss = -1),
    (f) => (f.shape.final_loss = 2 * f.shape.initial_loss),
    (f) => (f.shape.reason = "no_data"),
    (f) => (f.quality.shoulders.width_error_mm = Infinity),
    (f) => (f.quality.shoulders.midpoint_error_mm = -1),
    (f) => (f.quality.angular_residuals[0].weight = -1),
    (f) => (f.quality.angular_residuals[0].error_after_deg = 181),
    (f) => (f.optimization.pose_names[1] = f.optimization.pose_names[0]),
    (f) => (f.optimization.initial_poses[4] = Infinity),
    (f) => (f.optimization.frozen_reasons = {}),
    (f) => (f.optimization.frozen_reasons = { 42: "wrong_index" }),
    (f) => f.optimization.active_pose_indices.pop(),
    (f) => (f.optimization.active_pose_indices[0] = 45),
    (f) => (f.optimization.active_pose_indices[0] = 46),
    (f) => (f.optimization.stages[0].iterations = 0.5),
    (f) => (f.optimization.stages[0].final_loss = NaN),
    (f) => (f.optimization.stages = []),
  ];
  for (const mutate of mutations) {
    const invalid = structuredClone(fit);
    mutate(invalid);
    assert.throws(() => parseSkeletonFit(invalid, run));
  }
});

test("SKEL rejects unsafe geometry, mappings, diagnostics and artifact paths", () => {
  const fit = manifest();
  for (const invalid of [
    { coordinates: { ...fit.coordinates, floor_applied: true } },
    { floor_calibration: {} },
    { observation: { ...fit.observation, bone_list: [["PELVIS", "missing"]] } },
    { skeleton: { ...fit.skeleton, parents: Array(24).fill(-1) } },
    { parameters: { ...fit.parameters, betas: Array(10).fill(1) } },
    { meshes: { ...fit.meshes, skin: "../skin.obj" } },
  ])
    assert.throws(() => parseSkeletonFit({ ...fit, ...invalid }, run));
  const mutations: ((fit: SkeletonFit) => void)[] = [
    (f) => (f.skeleton.parents[2] = 3),
    (f) => (f.skeleton.joint_orientations[3][0][0] = NaN),
    (f) => (f.skeleton.joint_positions_mm[0][0] = Infinity),
    (f) => f.parameters.poses_rad.pop(),
    (f) => (f.mapping.excluded[0].weight = -1),
    (f) => (f.mapping.excluded[0].target_name = "missing"),
    (f) => (f.quality.joint_residuals[1].target_name = "pelvis"),
    (f) => (f.quality.joint_residuals[0].error_after_mm = -1),
  ];
  for (const mutate of mutations) {
    const invalid = structuredClone(fit);
    mutate(invalid);
    assert.throws(() => parseSkeletonFit(invalid, run));
  }
});

test("cloud reads validate A's identity and finite XYZ triples from each camera", async () => {
  const original = globalThis.fetch;
  const selection = { ...capture, path: source.path };
  const a = { ...capture, points_mm: [1, 2, 3] };
  const b = {
    frame_id: 1,
    body_id: 9,
    timestamp_usec: 45,
    points_mm: [4, 5, 6],
  };
  const read = (data: unknown) => {
    globalThis.fetch = async () => Response.json(data);
    return readSkeletonClouds(
      DEFAULT_SETTINGS,
      selection,
      new AbortController().signal,
    );
  };
  try {
    const cloud = await read({ ...capture, views: { a, b } });
    assert.deepEqual(cloud.a, new Float32Array(a.points_mm));
    assert.deepEqual(cloud.b, new Float32Array(b.points_mm));
    assert.equal((await read({ ...capture, views: { a } })).b, undefined);
    for (const invalid of [
      { keypoints_sha256: "b".repeat(64) },
      { timestamp_usec: capture.timestamp_usec + 1 },
      { views: { a: { ...a, frame_id: 2 } } },
      { views: { a: { ...a, body_id: 1 } } },
      { views: { a: { ...a, points_mm: [1, 2] } } },
      { views: { a, b: { ...b, points_mm: [1e100, 1, 1] } } },
      { views: { a, b: { ...b, points_mm: Array(18001 * 3).fill(1) } } },
    ])
      await assert.rejects(
        read({ ...capture, views: { a, b }, ...invalid }),
        /point cloud/i,
      );
  } finally {
    globalThis.fetch = original;
  }
});

test("fingerprinted reads reject weak and legacy ETags, submission requires 202", async () => {
  const original = globalThis.fetch;
  const digest = '"' + capture.keypoints_sha256 + '"';
  try {
    for (const etag of [digest, "W/" + digest, '"legacy"', ""]) {
      globalThis.fetch = async (url) => {
        assert.equal(
          new URL(String(url), "http://test").searchParams.get("fingerprint"),
          "sha256",
        );
        return Response.json({ ok: true }, { headers: { etag } });
      };
      const result = await readKeypointSource(DEFAULT_SETTINGS, source.path);
      assert.deepEqual(result.raw, { ok: true });
      assert.equal(
        result.sha256,
        etag === digest ? capture.keypoints_sha256 : null,
      );
    }
    for (const [status, requested, strategy] of [
      [200, "keypoints", "keypoints"],
      [202, "keypoints", "keypoints"],
      [202, "keypoints", undefined],
      [202, "keypoints", "local_point_cloud"],
      [202, "local_point_cloud", "local_point_cloud"],
      [202, "local_point_cloud", "keypoints"],
      [202, "local_point_cloud", undefined],
    ] as const) {
      globalThis.fetch = async (_, options) => {
        assert.deepEqual(JSON.parse(String(options?.body)), {
          path: source.path,
          frame_id: 91,
          body_id: 0,
          keypoints_sha256: capture.keypoints_sha256,
          fit_strategy: requested,
          version: run.version,
          gender: run.gender,
        });
        return Response.json(
          {
            ...run,
            source_path: source.path,
            kind: "skeleton",
            fit_strategy: strategy,
            status: "running",
          },
          { status },
        );
      };
      const request = startSkeletonFit(
        DEFAULT_SETTINGS,
        { path: source.path, ...capture },
        run,
        requested,
      );
      if (status === 202 && (strategy ?? "keypoints") === requested)
        assert.equal((await request).id, run.id);
      else await assert.rejects(request, /Unexpected SKEL job/);
    }
  } finally {
    globalThis.fetch = original;
  }
});
