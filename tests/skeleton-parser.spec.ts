import assert from "node:assert/strict";
import { test } from "@playwright/test";
import { readKeypointSource } from "../src/lib/api/client";
import { startSkeletonFit } from "../src/lib/api/skeleton";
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

function manifest(): SkeletonFit {
  const joints = Array.from({ length: 24 }, (_, i) =>
    i ? "Target" + i : "pelvis",
  );
  const active = names.slice(1, 9).map((name, i) => ({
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
        .filter((_, i) => i === 0 || i > 8)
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
    for (const status of [200, 202]) {
      globalThis.fetch = async (_, options) => {
        assert.deepEqual(JSON.parse(String(options?.body)), {
          path: source.path,
          frame_id: 91,
          body_id: 0,
          keypoints_sha256: capture.keypoints_sha256,
          version: run.version,
          gender: run.gender,
        });
        return Response.json(
          {
            ...run,
            source_path: source.path,
            kind: "skeleton",
            status: "running",
          },
          { status },
        );
      };
      const request = startSkeletonFit(
        DEFAULT_SETTINGS,
        { path: source.path, ...capture },
        run,
      );
      if (status === 202) assert.equal((await request).id, run.id);
      else await assert.rejects(request, /Unexpected SKEL job/);
    }
  } finally {
    globalThis.fetch = original;
  }
});
