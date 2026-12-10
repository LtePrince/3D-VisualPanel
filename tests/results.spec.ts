import assert from "node:assert/strict";
import { test } from "@playwright/test";
import { parseRecording, nearestFrame } from "../src/lib/results/parse";
import { floorReference } from "./fixtures/floor-reference";
import {
  project,
  presetView,
  DEFAULT_VIEW,
  CAMERA_ORIGIN,
} from "../src/lib/visualization/coordinates";
const raw = {
  joint_names: ["PELVIS", "HEAD"],
  bone_list: [["PELVIS", "HEAD"]],
  frames: [
    {
      frame_id: 0,
      timestamp_usec: 1000,
      num_bodies: 1,
      bodies: [
        {
          body_id: 7,
          joint_positions: [
            [1, 2, 3000],
            [10, -200, 3000],
          ],
          joint_confidences: [0, 2],
          joint_validity: [false, true],
        },
      ],
    },
    { frame_id: 1, timestamp_usec: 101000, num_bodies: 0, bodies: [] },
  ],
};
test("PDSE retains NONE joints and preserves no-body frames", () => {
  const r = parseRecording(raw, "test", "1");
  assert.equal(r.frames.length, 2);
  assert.deepEqual(r.edges, [[0, 1]]);
  assert.deepEqual(r.frames[0].bodies[0].confidence, [0, 2]);
  assert.deepEqual(r.frames[0].bodies[0].validity, [false, true]);
  assert.equal(r.frames[1].bodies.length, 0);
  assert.equal(r.frames[1].time, 0.1);
  assert.equal(r.floorCalibration, null);
});
test("embedded floor references remain attached without changing source joint positions or export", () => {
  const data = { ...raw, floor_calibration: floorReference };
  const before = JSON.stringify(data);
  const r = parseRecording(data, "calibrated", "1");
  assert.deepEqual(r.floorCalibration, floorReference);
  assert.deepEqual(
    r.frames[0].bodies[0].positions,
    raw.frames[0].bodies[0].joint_positions,
  );
  assert.equal(JSON.stringify(r.raw), before);
  assert.throws(
    () => parseRecording({ ...data, floor_calibration: {} }, "bad", "2"),
    /floor calibration/,
  );
});
test("official sample missing confidence stays unknown", () => {
  const sample = structuredClone(raw);
  delete (sample.frames[0].bodies[0] as Record<string, unknown>)
    .joint_confidences;
  delete (sample.frames[0].bodies[0] as Record<string, unknown>).joint_validity;
  assert.deepEqual(
    parseRecording(sample, "sample", "1").frames[0].bodies[0].confidence,
    [null, null],
  );
});
test("photo results use explicit metadata and require one frame", () => {
  const singleFrame = { ...raw, frames: [raw.frames[0]] };
  assert.equal(parseRecording(singleFrame, "short video", "1").kind, "video");
  const photo = parseRecording(
    { ...singleFrame, input_type: "rgbd_photo" },
    "photo",
    "2",
  );
  assert.equal(photo.kind, "photo");
  assert.equal(photo.frames[0].time, 0);
  assert.deepEqual(photo.frames[0].bodies[0].confidence, [0, 2]);
  assert.throws(
    () =>
      parseRecording(
        { ...raw, input_type: "rgbd_photo" },
        "invalid photo",
        "3",
      ),
    /exactly one frame/,
  );
});
test("unsafe topology, coordinates, counts and timestamps are rejected", () => {
  assert.throws(() =>
    parseRecording({ ...raw, bone_list: [["MISSING", "HEAD"]] }, "bad", "1"),
  );
  assert.throws(() =>
    parseRecording(
      { ...raw, coordinates: { frame: "world", unit: "m" } },
      "bad",
      "1",
    ),
  );
  const wrong = structuredClone(raw);
  wrong.frames[0].num_bodies = 2;
  assert.throws(() => parseRecording(wrong, "bad", "1"));
  assert.throws(() =>
    parseRecording({ ...raw, frames: [...raw.frames].reverse() }, "bad", "1"),
  );
});
test("time alignment preserves captures including frames without bodies", () => {
  const r = parseRecording(raw, "test", "1");
  assert.equal(nearestFrame(r, 0.09), 1);
  assert.equal(nearestFrame(r, -1), 0);
  const empty = parseRecording(
    { ...raw, frames: [raw.frames[1]] },
    "empty",
    "2",
  );
  assert.equal(nearestFrame(empty, 10), 0);
});
test("camera projection preserves fixed millimeter scale and absolute position", () => {
  const view = presetView("front"),
    point: [number, number, number] = [100, 200, 1800];
  const before = structuredClone(point),
    origin = project(point, view, 900, 600);
  const movedX = project([350, 200, 1800], view, 900, 600),
    movedY = project([100, 450, 1800], view, 900, 600);
  assert.equal(movedX[0] - origin[0], 60);
  assert.equal(movedY[1] - origin[1], 60);
  assert.deepEqual(point, before);
  assert.deepEqual(CAMERA_ORIGIN, [0, 0, 0]);
  assert.deepEqual(presetView("orbit"), DEFAULT_VIEW);
  assert.deepEqual(project(point, view, 900, 600), origin);
  const zoomed = project([350, 200, 1800], { ...view, zoom: 2 }, 900, 600),
    zoomedOrigin = project(point, { ...view, zoom: 2 }, 900, 600);
  assert.equal(zoomed[0] - zoomedOrigin[0], 120);
  for (const preset of ["orbit", "front", "side", "top"] as const)
    assert(
      project(CAMERA_ORIGIN, presetView(preset), 390, 425).every(
        Number.isFinite,
      ),
    );
});
