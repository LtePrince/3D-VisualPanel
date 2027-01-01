import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { DEFAULT_VIEW } from "../src/lib/visualization/coordinates";
import {
  normalAlignedFrame,
  projectPointCloud,
} from "../src/lib/visualization/point-cloud";
import type { Point3 } from "../src/types/results";
import type {
  SkeletonFit,
  SkeletonFitStrategy,
  SkeletonRun,
} from "../src/types/skeleton";
import { floorReference } from "./fixtures/floor-reference";
import { enhancedFit, localFit } from "./fixtures/skeleton-fit";

const names: string[] = JSON.parse(
  readFileSync("public/samples/femto-bolt-keypoints.json", "utf8"),
).joint_names;
const directory = "/test/outputs";
const path = directory + "/json/captures.json";
const longName =
  "femto-bolt_720p_NFOV_UNBINNED_30fps-31049b59-keypoints-69ac28ef.json";
const longPath = directory + "/json/" + longName;
const photoPath = directory + "/json/photo.json";
const digest = "c".repeat(64);
const photoDigest = "f".repeat(64);
const template = { version: "1.1.1", gender: "female" } as const;
const camera = {
  frame: "depth_camera",
  unit: "mm",
  x: "right",
  y: "down",
  z: "forward",
} as const;
const capture = {
  frame_id: 91,
  body_id: 0,
  timestamp_usec: 5000,
  keypoints_sha256: digest,
};
const body = {
  body_id: 0,
  joint_confidences: names.map(() => 2),
  joint_validity: names.map(() => true),
  joint_positions: names.map((name, i): Point3 =>
    name === "ELBOW_LEFT" ? [-500, -780, 1900] : [i * 14, i * 10, 2000],
  ),
};
function images(timestamp: number) {
  // K4ABT records the depth timestamp, even when the color image arrived earlier.
  return {
    color: { format: "MJPEG", timestamp_usec: timestamp - 1102 },
    depth: { format: "DEPTH16", timestamp_usec: timestamp },
  };
}
const data = {
  schema_version: "pdse.keypoints.v1" as const,
  skeleton_definition: "k4abt-32-v1.1" as const,
  source_file: directory + "/videos/example.mkv",
  calibration: { id: "a".repeat(64) },
  input_type: "rgbd_recording" as const,
  joint_names: names,
  coordinates: camera,
  bone_list: [["PELVIS", "SPINE_NAVEL"]] as [string, string][],
  frames: [
    {
      frame_id: 91,
      timestamp_usec: 5000,
      images: images(5000),
      status: "detected",
      bodies: [body, { ...body, body_id: 2 }],
    },
    {
      frame_id: 105,
      timestamp_usec: 805000,
      images: images(805000),
      status: "partial",
      bodies: [body],
    },
    {
      frame_id: 111,
      timestamp_usec: 6005000,
      images: images(6005000),
      status: "no_body",
      bodies: [],
    },
  ],
};
const photo = {
  ...data,
  source_file: directory + "/photos/standing",
  input_type: "rgbd_photo" as const,
  calibration: { id: "e".repeat(64) },
  frames: [
    {
      frame_id: 59,
      timestamp_usec: 1796634812724220,
      images: images(1796634812724220),
      status: "detected",
      bodies: [body],
    },
  ],
};
const dualSources = (["video", "photo"] as const).map((kind) => {
  const session = (kind === "video" ? "d" : "e").repeat(32);
  const name = `standing_dual_1080p_NFOV_UNBINNED${kind === "video" ? "_15fps" : ""}-${session.slice(0, 8)}`;
  const media = {
    id: session,
    name,
    path: `${directory}/${kind}s/${name}`,
    kind,
    valid: true,
    camera_mode: "dual",
    session_id: session,
    calibration_id: "b".repeat(32),
  };
  const item = {
    id: `dual-${kind}`,
    name: `dual-${kind}.json`,
    path: `${directory}/json/dual-${kind}.json`,
    kind: "json",
    valid: true,
    camera_mode: "dual",
    input_type: "rgbd_recording",
    source_file: media.path,
    rig: {
      media_kind: kind,
      session_id: session,
      calibration_id: media.calibration_id,
      reference_camera: "a",
    },
    frames: 2,
  };
  const recording = {
    ...data,
    camera_mode: item.camera_mode,
    rig: item.rig,
    source_file: media.path,
    frames: [
      { ...data.frames[0], pair_index: 1 },
      {
        ...data.frames[1],
        pair_index: 2,
        bodies: [body, { ...body, body_id: 7 }],
      },
    ],
  };
  return { media, item, recording, digest: session.repeat(2) };
});
const run = {
  id: "example-skeleton-08d85567",
  modified: 23,
  ...capture,
  ...template,
  keypoints_file: "/container/outputs/json/captures.json",
  constraint_count: 8,
  weighted_rmse_mm: 2,
  termination_reason: "iteration_limit",
};
const photoRun = {
  ...run,
  id: "photo-91-female",
  modified: 25,
  keypoints_file: photoPath,
  keypoints_sha256: photoDigest,
  frame_id: photo.frames[0].frame_id,
  timestamp_usec: photo.frames[0].timestamp_usec,
};
const completed = { ...run, id: "example-skeleton-1a2b3c4d", modified: 30 };

function manifest(item: SkeletonRun): SkeletonFit {
  const source = item.id === photoRun.id ? photo : data;
  const joints = Array.from({ length: 24 }, (_, i) =>
    i ? "joint" + i : "pelvis",
  );
  const pairs = names.slice(1, 9).map((source_name, i) => ({
    source_name,
    target_name: joints[i + 1],
    weight: 1,
  }));
  const metrics = {
    mean_mm: 2,
    rmse_mm: 2,
    weighted_rmse_mm: item.weighted_rmse_mm,
    max_mm: 2,
  };
  const fitted = body.joint_positions
    .slice(0, 24)
    .map(([x, y, z]): Point3 => [x + 2, y, z]);
  return {
    schema_version: "pdse.skeleton.v1",
    status: "completed",
    input: {
      frame_id: item.frame_id,
      body_id: item.body_id,
      timestamp_usec: item.timestamp_usec,
      keypoints_sha256: item.keypoints_sha256,
      keypoints_file: item.keypoints_file,
      schema_version: source.schema_version,
      skeleton_definition: source.skeleton_definition,
      source_file: source.source_file,
      camera_calibration_id: source.calibration.id,
      input_type: source.input_type,
      status: "detected",
    },
    coordinates: { ...camera, floor_applied: false },
    floor_calibration: null,
    observation: {
      ...body,
      coordinates: camera,
      joint_names: names,
      bone_list: data.bone_list,
    },
    mapping: {
      version: "test",
      active: pairs,
      excluded: names
        .filter((_, i) => !i || i > 8)
        .map((source_name) => ({
          source_name,
          target_name: null,
          weight: 0,
          reason: "not_mapped",
        })),
    },
    parameters: {
      betas_fixed: true,
      betas: Array(10).fill(0),
      poses_rad: Array(46).fill(0),
      trans_m: [0, 0, -2],
      parameter_frame: "skel_solver",
    },
    model: {
      ...template,
      name: "SKEL",
      device: "cuda",
      weights_sha256: "b".repeat(64),
    },
    skeleton: {
      joint_names: joints,
      parents: joints.map((_, i) => i - 1),
      joint_positions_mm: fitted,
      joint_orientations: joints.map(() => [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ]),
    },
    quality: {
      constraint_count: pairs.length,
      before: metrics,
      after: metrics,
      joint_residuals: pairs.map((pair, i) => ({
        ...pair,
        observed_mm: body.joint_positions[i + 1],
        fitted_mm: fitted[i + 1],
        residual_xyz_mm: [2, 0, 0],
        error_before_mm: 2,
        error_after_mm: 2,
      })),
    },
    meshes: { skeleton: "skeleton.obj", skin: "skin.obj" },
    optimization: {
      termination_reason: run.termination_reason,
      warnings: ["pose_iteration_limit"],
    },
  };
}

async function setup(page: Page, weights = true, entry = "/skeleton-display") {
  const jpeg = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = 180;
    return canvas.toDataURL("image/jpeg").split(",")[1];
  });
  const state = {
    digest,
    submissions: [] as unknown[],
    meshes: [] as string[],
    lists: 0,
    stopped: 0,
    runs: [photoRun, run] as SkeletonRun[],
    surfaceAccepted: true,
    previews: [] as Record<string, string>[],
    previewStatus: 200,
    previewType: "image/jpeg",
    previewGate: null as Promise<void> | null,
  };
  const job = {
    id: "worker",
    kind: "skeleton",
    fit_strategy: "keypoints" as SkeletonFitStrategy,
    status: "running",
    source_path: path,
    directory,
    ...capture,
    ...template,
    created: 1,
    elapsed_seconds: 2,
  };
  await page.addInitScript(() => {
    class Stream extends EventTarget {
      static OPEN = 1;
      readyState = 1;
      forward = (e: Event) =>
        this.dispatchEvent(
          new MessageEvent("job-update", { data: (e as CustomEvent).detail }),
        );
      constructor() {
        super();
        window.addEventListener("fit-job", this.forward);
      }
      close() {
        window.removeEventListener("fit-job", this.forward);
      }
    }
    window.EventSource = Stream as unknown as typeof EventSource;
  });
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    switch (url.pathname.slice("/api/v1".length)) {
      case "/resources":
        return route.fulfill({
          json: {
            directory,
            items: [
              {
                id: "captures",
                name: "captures.json",
                kind: "json",
                input_type: "rgbd_recording",
                source_file: data.source_file,
                valid: true,
                path,
                frames: 3,
              },
              {
                id: "second",
                name: longName,
                kind: "json",
                input_type: "rgbd_recording",
                source_file: data.source_file,
                valid: true,
                path: longPath,
                frames: 3,
              },
              {
                id: "photo-json",
                name: "photo.json",
                kind: "json",
                input_type: "rgbd_photo",
                source_file: photo.source_file,
                valid: true,
                path: photoPath,
                frames: 1,
              },
              {
                id: "video",
                kind: "video",
                name: "example.mkv",
                path: data.source_file,
                valid: true,
              },
              {
                id: "photo",
                kind: "photo",
                name: "standing",
                path: photo.source_file,
                valid: true,
              },
              ...dualSources.flatMap(({ item, media }) => [item, media]),
            ],
          },
        });
      case "/resources/file": {
        const file = url.searchParams.get("path");
        const dual = dualSources.find(({ item }) => item.path === file);
        if (dual)
          return route.fulfill({
            json: dual.recording,
            headers: { ETag: '"' + dual.digest + '"' },
          });
        const hash =
          file === photoPath
            ? photoDigest
            : file === longPath
              ? "0".repeat(64)
              : state.digest;
        return route.fulfill({
          json: file === photoPath ? photo : data,
          headers: { ETag: '"' + hash + '"' },
        });
      }
      case "/resources/rgb/preview":
        expect(route.request().method()).toBe("GET");
        state.previews.push(Object.fromEntries(url.searchParams));
        if (state.previewGate) await state.previewGate;
        if (state.previewStatus !== 200)
          return route.fulfill({
            status: state.previewStatus,
            json: { detail: "Capture identity mismatch" },
          });
        return route.fulfill({
          contentType: state.previewType,
          body: Buffer.from(jpeg, "base64"),
        });
      case "/jobs":
        return route.fulfill({ json: [] });
      case "/capabilities":
        return route.fulfill({
          json: {
            skeleton: { device: "cuda", templates: weights ? [template] : [] },
          },
        });
      case "/calibrations":
        return route.fulfill({ json: { items: [floorReference] } });
      case "/jobs/skeleton": {
        const request = route.request().postDataJSON();
        state.submissions.push(request);
        job.fit_strategy = request.fit_strategy;
        const dual = dualSources.find(({ item }) => item.path === request.path);
        return route.fulfill({
          status: 202,
          json: dual
            ? {
                ...job,
                source_path: dual.item.path,
                keypoints_sha256: dual.digest,
                frame_id: 105,
                timestamp_usec: 805000,
                body_id: 7,
              }
            : job,
        });
      }
      case "/jobs/worker/stop":
        state.stopped++;
        return route.fulfill({ json: { ...job, status: "cancelled" } });
      case "/skeletons":
        state.lists++;
        return route.fulfill({ json: { items: state.runs } });
      case "/skeletons/file": {
        const item = state.runs.find(
          (item) => item.id === url.searchParams.get("id"),
        );
        if (!item) return route.fulfill({ status: 404 });
        const artifact = url.searchParams.get("artifact")!;
        if (artifact === "result.json") {
          const fit = manifest(item);
          if (item.fit_strategy === "local_point_cloud")
            return route.fulfill({
              json: localFit(fit, state.surfaceAccepted),
            });
          return route.fulfill({
            json: item.id === run.id ? fit : enhancedFit(fit),
          });
        }
        state.meshes.push(artifact);
        // The two wireframes occupy opposite halves of the calibrated front view.
        const side = artifact === "skeleton.obj" ? -1 : 1;
        return route.fulfill({
          contentType: "model/obj",
          body: `v ${side * 200} -1400 1800
v ${side * 700} -1400 1800
v ${side * 450} -800 1800
f 1 2 3
`,
        });
      }
      default:
        return route.fulfill({ status: 404 });
    }
  });
  await page.goto(entry);
  await expect(page.getByRole("slider")).toBeVisible();
  const select = () =>
    page.getByRole("combobox", { name: "Body", exact: true }).selectOption("0");
  const complete = async () => {
    state.runs.unshift({
      ...completed,
      fit_strategy: job.fit_strategy,
      weighted_rmse_mm:
        job.fit_strategy === "local_point_cloud"
          ? 1.5
          : completed.weighted_rmse_mm,
    });
    await page.evaluate(
      (value) =>
        window.dispatchEvent(
          new CustomEvent("fit-job", { detail: JSON.stringify(value) }),
        ),
      { ...job, status: "completed", skeleton_id: completed.id },
    );
  };
  return { state, select, complete };
}

function fitButton(page: Page, id = run.id) {
  return page.getByRole("button", { name: "Open fit " + id, exact: true });
}

function fitQuality(page: Page) {
  return page
    .locator(".skeleton-workspace .source-panel")
    .getByRole("button", { name: /^FIT QUALITY/ });
}

function qualityDialog(page: Page) {
  return page.getByRole("dialog", { name: "Fit quality" });
}

async function loadedRgb(page: Page, frameId: number) {
  const image = page.getByRole("img", {
    name: "Original RGB frame " + frameId,
    exact: true,
  });
  await expect(image).toBeVisible();
  await expect(image).toHaveJSProperty("naturalWidth", 320);
  return image;
}

test.afterEach(async ({ page }) => {
  expect(await page.pageErrors()).toEqual([]);
});

test("Skeleton display follows Keypoints display and owns all fitting requests and controls", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (!url.pathname.startsWith("/api/v1/")) return;
    if (url.searchParams.has("fingerprint"))
      requests.push(url.searchParams.get("fingerprint")!);
    if (/\/(?:capabilities|jobs|skeletons)(?:\/|$)/.test(url.pathname))
      requests.push(url.pathname);
  });
  const { state } = await setup(page, true, "/keypoints-display");
  const links = page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link");
  await expect(links.nth(3)).toHaveAccessibleName("Keypoints display");
  await expect(links.nth(4)).toHaveAccessibleName("Skeleton display");
  await expect(links.nth(5)).toHaveAccessibleName("Analysis");
  const fit = page.getByRole("button", { name: "Fit skeleton" });
  await expect(fit).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Strategy" })).toHaveCount(0);
  await expect(page.getByLabel("Selected body")).toBeVisible();
  const joint = page.getByRole("combobox", { name: "Selected joint" });
  await joint.selectOption("2");
  expect(requests).toEqual([]);
  expect(state.previews).toHaveLength(0);
  await expect(page.getByRole("button", { name: /RGB preview/ })).toHaveCount(
    0,
  );

  await links.nth(4).click();
  await expect(page).toHaveURL(/\/skeleton-display$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Skeleton display",
  );
  await expect(fit).toBeVisible();
  await expect(page.getByRole("slider")).toBeVisible();
  await loadedRgb(page, 91);
  await expect(joint).toHaveCount(0);
  await expect
    .poll(() => requests)
    .toEqual(expect.arrayContaining(["sha256", "/api/v1/capabilities"]));
  const workspace = page.locator(".skeleton-workspace");
  await expect(workspace.getByTestId("skeleton-floor-source")).toHaveCount(0);
  await expect(workspace).not.toContainText(
    /CURRENT PHOTO|CURRENT VIDEO|COORDINATE SYSTEM|Add JSON|All history|Selected joint|Export result JSON/,
  );
  const left = workspace.locator(".source-panel");
  for (const name of ["Keypoint JSON", "Body", "Version", "Gender"])
    await expect(
      left.getByRole("combobox", { name, exact: true }),
    ).toBeVisible();
  const strategy = left
    .getByRole("region", { name: "SKEL fit" })
    .getByRole("combobox", { name: "Strategy", exact: true });
  await expect(strategy).toBeVisible();
  await expect(strategy).toHaveValue("keypoints");
  const keypoints = strategy.locator('option[value="keypoints"]');
  await expect(keypoints).toHaveText("Keypoints");
  await expect(keypoints).toBeEnabled();
  const local = strategy.locator('option[value="local_point_cloud"]');
  await expect(local).toHaveText("Local point cloud");
  await expect(local).toBeEnabled();
  await expect(
    strategy.locator('option[value="depth_point_cloud"]'),
  ).toBeDisabled();
  await expect(
    left.getByRole("switch", { name: "Photo results" }),
  ).toBeVisible();
  await expect(fitQuality(page)).toBeDisabled();
  await expect(qualityDialog(page)).toBeHidden();
  await expect(left).not.toContainText("DISPLAY LAYERS");
  const right = page.getByRole("complementary", { name: "Skeleton results" });
  await expect(right).toContainText("SKELETON FILES");
  await expect(right).toContainText("DISPLAY LAYERS");
  await expect(right.getByRole("checkbox")).toHaveCount(9);
  await expect(right.getByLabel("Point cloud B")).toBeDisabled();
  await expect(right.getByLabel("Point cloud B")).not.toBeChecked();
  await expect(right.getByLabel("Point cloud A")).not.toBeChecked();
  for (const [name, checked] of [
    ["K4ABT joints", true],
    ["SKEL joints", true],
    ["Bone connections", true],
    ["Skeleton mesh", true],
    ["Skin mesh", false],
    ["Residuals", false],
    ["Reference grid", true],
  ] as const) {
    const control = right.getByRole("checkbox", { name, exact: true });
    await expect(control).toBeVisible();
    await expect(control).toBeEnabled();
    await expect(control).toBeChecked({ checked });
  }
  const exportFit = right.getByRole("button", { name: /Export fit JSON/ });
  await expect(exportFit).toBeVisible();
  await expect(exportFit).toBeDisabled();
  await expect(workspace.locator(".scene-legend")).toContainText(
    "Low / no confidence",
  );
  // Results from other inputs follow the same newest-first order.
  const entries = right.getByRole("button", { name: /^Open fit / });
  await expect(entries).toHaveCount(2);
  await expect(entries.first()).toHaveAccessibleName("Open fit " + photoRun.id);
  await expect(entries.last()).toHaveAccessibleName("Open fit " + run.id);

  await links.nth(3).click();
  await expect(page).toHaveURL(/\/keypoints-display$/);
  await expect(page.getByLabel("Selected body")).toBeVisible();
  await expect(joint).toBeVisible();
  await expect(fit).toHaveCount(0);
  await expect(page.getByRole("img", { name: /Original RGB/ })).toHaveCount(0);
});

test("dual cloud layers share one selected-body read and clear stale points after seeking", async ({
  page,
}) => {
  await setup(page);
  const [dual] = dualSources;
  const requests: Record<string, string>[] = [];
  const a = {
    frame_id: 91,
    body_id: 0,
    timestamp_usec: 5000,
    points_mm: [-400, 300, 1800],
  };
  const b = {
    frame_id: 80,
    body_id: 14,
    timestamp_usec: 1234,
    points_mm: [400, 300, 1800],
  };
  await page.route("**/api/v1/skeletons/point-cloud?*", (route) => {
    const request = route.request();
    expect(request.method()).toBe("GET");
    requests.push(Object.fromEntries(new URL(request.url()).searchParams));
    return route.fulfill({
      json: { ...capture, keypoints_sha256: dual.digest, views: { a, b } },
    });
  });
  await page
    .getByRole("combobox", { name: "Keypoint JSON" })
    .selectOption(dual.item.id);
  await loadedRgb(page, 91);
  const cloudA = page.getByLabel("Point cloud A");
  const cloudB = page.getByLabel("Point cloud B");
  await expect(cloudB).toBeEnabled();
  await cloudA.check();
  await expect(
    page.getByRole("status").filter({ hasText: "Choose a body" }),
  ).toBeVisible();
  expect(requests).toEqual([]);
  await page
    .getByRole("combobox", { name: "Body", exact: true })
    .selectOption("0");
  const canvas = page.getByRole("img", { name: /3D body keypoints/ });
  const pixels = () =>
    canvas.evaluate((node) => (node as HTMLCanvasElement).toDataURL());
  await expect
    .poll(() => requests)
    .toEqual([
      {
        directory: "outputs",
        path: dual.item.path,
        keypoints_sha256: dual.digest,
        frame_id: "91",
        body_id: "0",
      },
    ]);
  const status = page
    .getByRole("complementary", { name: "Skeleton results" })
    .getByRole("status");
  await expect(status).toHaveCount(0);
  const onlyA = await pixels();
  await cloudB.check();
  await expect.poll(pixels).not.toBe(onlyA);
  const both = await pixels();
  await cloudA.uncheck();
  await expect.poll(pixels).not.toBe(both);
  expect(await pixels()).not.toBe(onlyA);
  expect(requests).toHaveLength(1);
  await page.getByRole("button", { name: "Next frame" }).click();
  await page
    .getByRole("combobox", { name: "Body", exact: true })
    .selectOption("7");
  await expect(status).toContainText(
    "Point cloud does not match this frame and body",
  );
  expect(requests.at(-1)).toMatchObject({ frame_id: "105", body_id: "7" });
  await cloudB.uncheck();
  await expect(status).toHaveCount(0);
});

test("a saved fit loads camera A points on demand from its own source", async ({
  page,
}) => {
  await setup(page);
  await fitButton(page).click();
  const canvas = page.getByTestId("skeleton-fit-canvas");
  await expect(canvas).toBeVisible();
  const pixels = () =>
    canvas.evaluate((node) => (node as HTMLCanvasElement).toDataURL());
  const original = await pixels();
  await page.route("**/api/v1/skeletons/point-cloud?*", (route) => {
    const query = new URL(route.request().url()).searchParams;
    expect(query.get("path")).toBe(run.keypoints_file);
    expect(query.get("keypoints_sha256")).toBe(run.keypoints_sha256);
    return route.fulfill({
      json: {
        ...capture,
        views: { a: { ...capture, points_mm: [350, -750, 1850] } },
      },
    });
  });
  const toggle = page.getByLabel("Point cloud A");
  await toggle.check();
  await expect.poll(pixels).not.toBe(original);
  await toggle.uncheck();
  await expect.poll(pixels).toBe(original);
});

test("layer choices persist across preview, saved fit and source changes without moving the controls", async ({
  page,
}) => {
  const { state, select } = await setup(page);
  await select();
  const right = page.getByRole("complementary", { name: "Skeleton results" });
  const layers = right.locator(".layer-controls");
  const exportFit = right.getByRole("button", { name: /Export fit JSON/ });
  const entry = fitButton(page);
  await expect(entry).toBeVisible();
  const boxes = async () => [
    await layers.boundingBox(),
    await exportFit.boundingBox(),
  ];
  const initial = await boxes();
  const toggle = (name: string) =>
    right.getByRole("checkbox", { name, exact: true });
  for (const name of [
    "K4ABT joints",
    "Bone connections",
    "Reference grid",
    "Skeleton mesh",
  ])
    await toggle(name).uncheck();
  await toggle("Residuals").check();
  await expect(page.getByText("Keypoints hidden")).toBeVisible();
  await entry.click();
  await expect(page.getByTestId("skeleton-fit-canvas")).toBeVisible({
    timeout: 15000,
  });
  await expect(exportFit).toBeEnabled();
  await expect(layers.getByRole("checkbox")).toHaveCount(9);
  expect(await boxes()).toEqual(initial);
  const legend = page.locator(".scene-legend");
  await expect(legend).toContainText("Residuals");
  await expect(legend).not.toContainText(/K4ABT|Grid|Skeleton/);
  expect(state.meshes).toEqual([]);
  await entry.click();
  await expect(page.getByText("Keypoints hidden")).toBeVisible();
  await expect(exportFit).toBeDisabled();
  expect(await boxes()).toEqual(initial);
  await page.getByRole("switch", { name: "Photo results" }).click();
  await loadedRgb(page, 59);
  await expect(page.locator(".skeleton-source code")).toHaveText("photo.json");
  await expect(page.getByText("Keypoints hidden")).toBeVisible();
  await expect(toggle("Residuals")).toBeChecked();
  await expect(toggle("Skeleton mesh")).not.toBeChecked();
  await expect(toggle("Reference grid")).not.toBeChecked();
  await toggle("K4ABT joints").check();
  await expect(page.getByText("Keypoints hidden")).toBeHidden();
});

test("a paused capture survives opening and closing a fit and drops its RGB while seeking", async ({
  page,
}) => {
  const { state, select } = await setup(page);
  const slider = page.getByRole("slider");
  const preview = page.getByRole("img", { name: /^3D body keypoints/ });
  const entry = fitButton(page);
  const quality = fitQuality(page);
  const first = await loadedRgb(page, 91);
  await expect(preview).toBeVisible();
  expect(state.previews.at(-1)).toMatchObject({
    directory: "outputs",
    path: data.source_file,
    frame_id: "91",
    timestamp_usec: "5000",
    camera_calibration_id: data.calibration.id,
  });
  await select();
  await entry.click();
  await expect(page.getByTestId("skeleton-fit-canvas")).toBeVisible({
    timeout: 15000,
  });
  await expect(slider).toHaveValue("0");
  await expect(entry).toHaveAttribute("aria-pressed", "true");
  await expect(quality).toBeEnabled();
  await expect(qualityDialog(page)).toBeHidden();
  await expect(page.getByText(/Saved snapshot/)).toHaveCount(0);
  await loadedRgb(page, 91);
  await entry.click();
  await expect(entry).toHaveAttribute("aria-pressed", "false");
  await expect(quality).toBeDisabled();
  await expect(preview).toBeVisible();
  await expect(slider).toHaveValue("0");
  await loadedRgb(page, 91);
  const reads = state.lists;

  let release!: () => void;
  state.previewGate = new Promise<void>((resolve) => {
    release = resolve;
  });
  try {
    await page.getByRole("button", { name: "Next frame" }).click();
    await expect(slider).toHaveValue("1");
    await expect
      .poll(() => state.previews.at(-1))
      .toMatchObject({
        path: data.source_file,
        frame_id: "105",
        timestamp_usec: "805000",
        camera_calibration_id: data.calibration.id,
      });
    await expect(first).toBeHidden();
  } finally {
    release();
  }
  await loadedRgb(page, 105);
  expect(state.lists).toBe(reads);
  await expect(preview).toBeVisible();
});

test("RGB controls leave the scene in place and a rejected photo can be retried", async ({
  page,
}) => {
  const { state } = await setup(page);
  const image = await loadedRgb(page, 91);
  const scene = page.getByRole("img", { name: /^3D body keypoints/ });
  const sceneRect = await scene.boundingBox();
  const width = (await image.boundingBox())!.width;
  const control = (name: string) =>
    page.getByRole("button", { name: name + " RGB preview" });
  await control("Enlarge").click();
  await expect
    .poll(async () => (await image.boundingBox())?.width)
    .toBeGreaterThan(width);
  expect(await scene.boundingBox()).toEqual(sceneRect);
  await control("Reduce").click();
  await control("Collapse").click();
  await expect(image).toBeHidden();
  const reads = state.previews.length;
  await page.getByRole("slider").fill("1");
  await expect(page.getByRole("slider")).toHaveValue("1");
  expect(state.previews).toHaveLength(reads);
  await control("Show").click();
  const current = await loadedRgb(page, 105);
  state.previewStatus = 409;
  await page.getByRole("switch", { name: "Photo results" }).click();
  await expect(current).toBeHidden();
  await expect(page.getByRole("slider")).toHaveCount(0);
  await expect(page.getByText("CURRENT PHOTO")).toHaveCount(0);
  await expect(scene).toBeVisible();
  await expect
    .poll(() => state.previews.at(-1))
    .toMatchObject({
      path: photo.source_file,
      frame_id: "59",
      timestamp_usec: String(photo.frames[0].timestamp_usec),
      camera_calibration_id: photo.calibration.id,
    });
  await expect(page.getByText("RGB unavailable")).toBeVisible();
  state.previewStatus = 200;
  state.previewType = "application/octet-stream";
  const attempts = state.previews.length;
  await control("Retry").click();
  await expect.poll(() => state.previews.length).toBe(attempts + 1);
  await expect(page.getByText("RGB unavailable")).toBeVisible();
  state.previewType = "image/jpeg";
  await control("Retry").click();
  await loadedRgb(page, 59);
  await expect(page.getByText("RGB unavailable")).toBeHidden();
});

test("a saved video snapshot uses its own original capture while a different photo is selected", async ({
  page,
}) => {
  const { state } = await setup(page);
  await page.getByRole("switch", { name: "Photo results" }).click();
  const photoRgb = await loadedRgb(page, 59);
  const entry = fitButton(page);
  await entry.click();
  await expect(page.getByTestId("skeleton-fit-canvas")).toBeVisible({
    timeout: 15000,
  });
  await expect(photoRgb).toBeHidden();
  await expect(page.getByText(/Saved snapshot/)).toBeVisible();
  await loadedRgb(page, 91);
  expect(state.previews.at(-1)).toMatchObject({
    path: data.source_file,
    frame_id: "91",
    timestamp_usec: "5000",
    camera_calibration_id: data.calibration.id,
  });
  await entry.click();
  await loadedRgb(page, 59);
});

test("a failed saved snapshot never displays the current person's joints or RGB", async ({
  page,
}) => {
  await setup(page);
  const current = page.getByRole("img", { name: /3D body keypoints/ });
  await expect(current).toBeVisible();
  const entry = fitButton(page, photoRun.id);
  await page.route("**/api/v1/skeletons/file?*", (route) =>
    route.fulfill({ status: 404, json: { detail: "Missing snapshot" } }),
  );
  await entry.click();
  await expect(page.getByText("Missing snapshot")).toBeVisible();
  await expect(current).toBeHidden();
  await expect(page.getByRole("img", { name: /Original RGB/ })).toBeHidden();
  await entry.click();
  await expect(current).toBeVisible();
});

test("refresh retries model discovery after a service error", async ({
  page,
}) => {
  const { select } = await setup(page);
  await select();
  const refresh = page.getByRole("button", { name: "Refresh resources" });
  await page.route(
    "**/api/v1/capabilities?*",
    (route) =>
      route.fulfill({ status: 503, json: { detail: "Model service offline" } }),
    { times: 1 },
  );
  await refresh.click();
  await expect(page.getByText("Model service offline")).toBeVisible();
  await refresh.click();
  await expect(
    page.getByRole("button", { name: "Fit skeleton" }),
  ).toBeEnabled();
});

test("multibody fit requires a choice, submits capture IDs and can be cancelled after seeking", async ({
  page,
}) => {
  const { state, select } = await setup(page);
  const fit = page.getByRole("button", { name: "Fit skeleton" });
  await expect(fit).toBeDisabled();
  await select();
  await fit.click();
  await expect
    .poll(() => state.submissions)
    .toEqual([
      {
        path,
        frame_id: 91,
        body_id: 0,
        keypoints_sha256: digest,
        fit_strategy: "keypoints",
        ...template,
      },
    ]);
  await page.getByRole("slider").fill("2");
  await page.getByRole("button", { name: "Cancel fit" }).click();
  await expect(page.getByText(/Fit cancelled/)).toBeVisible();
  expect(state.stopped).toBe(1);
  await expect(fit).toBeDisabled();
  await page.getByRole("slider").fill("0");
  await expect(fit).toBeDisabled();
});

for (const { item, media, digest } of dualSources) {
  test(`dual ${media.kind} fits the selected body in camera A's frame with Keypoints`, async ({
    page,
  }) => {
    const { state } = await setup(page);
    if (media.kind === "photo")
      await page.getByRole("switch", { name: "Photo results" }).click();
    const source = page.getByRole("combobox", { name: "Keypoint JSON" });
    await source.selectOption(item.id);
    await expect(source).toHaveValue(item.id);
    await page.getByRole("button", { name: "Next frame" }).click();
    await loadedRgb(page, 105);
    expect(state.previews.at(-1)).toMatchObject({
      path: media.path,
      frame_id: "105",
      timestamp_usec: "805000",
      camera_calibration_id: data.calibration.id,
    });
    await expect(page.getByRole("combobox", { name: "Strategy" })).toHaveValue(
      "keypoints",
    );
    const fit = page.getByRole("button", { name: "Fit skeleton" });
    await expect(fit).toBeDisabled();
    await page
      .getByRole("combobox", { name: "Body", exact: true })
      .selectOption("7");
    await fit.click();
    await expect(
      page.getByRole("button", { name: "Cancel fit" }),
    ).toBeVisible();
    expect(state.submissions).toEqual([
      {
        path: item.path,
        frame_id: 105,
        body_id: 7,
        keypoints_sha256: digest,
        fit_strategy: "keypoints",
        ...template,
      },
    ]);
  });
}

for (const accepted of [true, false]) {
  test(`local refinement reports the ${accepted ? "refined" : "retained"} fit separately from surface errors`, async ({
    page,
  }) => {
    const { state, select, complete } = await setup(page);
    state.surfaceAccepted = accepted;
    await select();
    const strategy = page.getByRole("combobox", { name: "Strategy" });
    await strategy.selectOption("local_point_cloud");
    await page.getByRole("button", { name: "Fit skeleton" }).click();
    await expect(
      page.getByRole("button", { name: "Cancel fit" }),
    ).toBeVisible();
    await expect(strategy).toBeDisabled();
    expect(state.submissions).toEqual([
      {
        path,
        frame_id: capture.frame_id,
        body_id: capture.body_id,
        keypoints_sha256: digest,
        fit_strategy: "local_point_cloud",
        ...template,
      },
    ]);
    await complete();
    const entry = fitButton(page, completed.id);
    await expect(entry).toContainText("Local cloud");
    await expect(fitQuality(page)).toContainText("RMSE 2.00 mm");
    await fitQuality(page).click();
    const dialog = qualityDialog(page);
    await expect(
      dialog.getByRole("heading", { name: "Local point cloud refinement" }),
    ).toBeVisible();
    await expect(dialog).toContainText(
      accepted ? "Refinement accepted" : "Keypoint fit retained",
    );
    await expect(dialog).toContainText(
      `Views A · Weighted joint RMSE ${accepted ? "1.75" : "1.50"} mm → 1.50 mm`,
    );
    const surface = dialog.getByRole("table", {
      name: "Surface RMSE in millimeters",
    });
    await expect(
      surface.getByRole("row", { name: /All regions/ }).getByRole("cell"),
    ).toHaveText([
      "120",
      "10.00",
      accepted ? "8.00" : "10.00",
      accepted ? "-2.00" : "0.00",
    ]);
    await expect(
      surface.getByRole("row", { name: /Left forearm/ }),
    ).toContainText("40");
    await page.keyboard.press("Escape");
    await fitButton(page).click();
    await fitQuality(page).click();
    await expect(dialog).not.toContainText("Local point cloud refinement");
  });
}

test("missing depth data reports the backend error and leaves Keypoints available", async ({
  page,
}) => {
  const { select } = await setup(page);
  await page.route("**/api/v1/jobs/skeleton?*", (route) =>
    route.fulfill({ status: 422, json: { detail: "Point cloud unavailable" } }),
  );
  await select();
  const strategy = page.getByRole("combobox", { name: "Strategy" });
  await strategy.selectOption("local_point_cloud");
  await page.getByRole("button", { name: "Fit skeleton" }).click();
  await expect(
    page.getByRole("region", { name: "SKEL fit" }).getByRole("alert"),
  ).toContainText("Point cloud unavailable");
  await strategy.selectOption("keypoints");
  await expect(
    page.getByRole("button", { name: "Fit skeleton" }),
  ).toBeEnabled();
});

test("a fit uses its directory name for display, mesh loading and JSON export", async ({
  page,
}) => {
  const { state, select } = await setup(page);
  await select();
  const entry = fitButton(page);
  await expect(entry.locator("strong")).toHaveText(run.id);
  await expect(entry).toContainText("Female");
  await expect(entry).toContainText("Frame 91 · Body 0");
  await entry.click();
  await expect(page.getByTestId("skeleton-fit-canvas")).toBeVisible({
    timeout: 15000,
  });
  await expect.poll(() => state.meshes).toContain("skeleton.obj");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /Export fit JSON/ }).click();
  expect((await download).suggestedFilename()).toBe(run.id + ".json");
});

test("completion refreshes all files, opens the exact result and keeps the list during playback", async ({
  page,
}) => {
  const { state, select, complete } = await setup(page);
  const files = page.getByRole("button", { name: /^Open fit / });
  await expect(files).toHaveCount(2);
  const reads = state.lists;
  await select();
  await page.getByRole("button", { name: "Fit skeleton" }).click();
  await expect(page.getByRole("button", { name: "Cancel fit" })).toBeVisible();
  await complete();
  const canvas = page.getByTestId("skeleton-fit-canvas");
  await expect(canvas).toBeVisible({ timeout: 15000 });
  expect(state.lists).toBeGreaterThan(reads);
  await expect(files).toHaveCount(3);
  await expect(files.first()).toHaveAccessibleName("Open fit " + completed.id);
  await expect(files.nth(1)).toHaveAccessibleName("Open fit " + photoRun.id);
  await expect(files.last()).toHaveAccessibleName("Open fit " + run.id);
  await expect(fitButton(page, completed.id)).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(fitQuality(page)).toBeEnabled();
  await expect(qualityDialog(page)).toBeHidden();
  const n = state.lists;
  const image = await loadedRgb(page, 91);
  const previews = state.previews.length;
  await page.getByRole("button", { name: "Play recording" }).click();
  await expect(canvas).toHaveCount(0);
  await expect(image).toBeHidden();
  await expect(page.getByText("Pause for RGB")).toBeVisible();
  await expect(page.getByRole("slider")).toHaveValue("1");
  await expect(files).toHaveCount(3);
  expect(state.lists).toBe(n);
  expect(state.previews).toHaveLength(previews);
  await page.getByRole("button", { name: "Pause playback" }).click();
  await loadedRgb(page, 105);
  expect(state.lists).toBe(n);
});

test("joint selection highlights the canvas without changing the fit summary or viewport", async ({
  page,
}) => {
  const { state, select } = await setup(page);
  await select();
  await fitButton(page).click();
  const canvas = page.getByTestId("skeleton-fit-canvas");
  await expect(canvas).toBeVisible({ timeout: 15000 });
  const quality = fitQuality(page);
  await expect(quality).toContainText("RMSE 2.00 mm");
  const dialog = qualityDialog(page);
  await expect(dialog).toBeHidden();
  const summary = await quality.innerText();
  await expect(
    page.getByRole("combobox", { name: "Selected joint" }),
  ).toHaveCount(0);
  await expect(page.locator(".scene-legend")).toContainText("Low / invalid");
  const right = page.getByRole("complementary", { name: "Skeleton results" });
  await expect(
    right.getByRole("button", { name: /Export fit JSON/ }),
  ).toBeVisible();
  await expect(right.getByLabel("K4ABT joints")).toBeChecked();
  await expect(right.getByLabel("SKEL joints")).toBeChecked();
  const size = await canvas.evaluate((node) => ({
    width: node.clientWidth,
    height:
      parseFloat(getComputedStyle(node.parentElement!).minHeight) ||
      node.clientHeight,
  }));
  const [x, y] = projectPointCloud(
    body.joint_positions[names.indexOf("ELBOW_LEFT")],
    normalAlignedFrame(floorReference.result.plane.n),
    DEFAULT_VIEW,
    size.width,
    size.height,
  );
  const overlay = () =>
    canvas.evaluate((node) => (node as HTMLCanvasElement).toDataURL());
  const before = await overlay();
  await canvas.click({ position: { x, y } });
  await expect.poll(overlay).not.toBe(before);
  expect(await quality.innerText()).toBe(summary);
  const rect = await canvas.boundingBox();
  await quality.click();
  await expect(dialog.getByText("Iteration limit reached")).toBeVisible();
  const metrics = dialog.getByRole("table", {
    name: "Fit errors in millimeters",
  });
  await expect(metrics).toBeVisible();
  await expect(dialog).toContainText("Template shape");
  await expect(dialog).not.toContainText("corrected target");
  await expect(dialog).toContainText("No angular constraints recorded.");
  await dialog.getByRole("button", { name: "Close fit quality" }).click();
  await expect(dialog).toBeHidden();
  await expect(quality).toBeFocused();
  expect(await canvas.boundingBox()).toEqual(rect);
  const camera = page.getByRole("combobox", { name: "Camera view" });
  await expect(camera).toBeVisible();
  await expect(camera.locator("option")).toHaveText([
    "Orbit",
    "Front",
    "Side",
    "Back",
    "Top",
  ]);
  await expect(page.locator(".scene-actions button")).toHaveText([
    "Reset view",
    "PNG ↓",
  ]);
  await camera.selectOption("back");
  await expect(camera).toHaveValue("back");
  await page.getByRole("button", { name: "Reset view" }).click();
  await expect(camera).toHaveValue("orbit");
  await expect(dialog).toBeHidden();
  await quality.click();
  await expect(metrics).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(quality).toBeFocused();
  expect(await quality.innerText()).toBe(summary);
  await expect.poll(() => state.meshes).toContain("skeleton.obj");
  expect(state.meshes).not.toContain("skin.obj");
  await page.getByLabel("K4ABT joints").uncheck();
  await page.getByLabel("SKEL joints").uncheck();
  const legend = page.locator(".scene-legend");
  await expect(legend).toContainText("Skeleton");
  await expect(legend).not.toContainText(/K4ABT|SKEL|Low/);
  expect(await canvas.boundingBox()).toEqual(rect);
  await page.getByLabel("Skin mesh").check();
  await expect.poll(() => state.meshes).toContain("skin.obj");
  await expect(page.getByText(/Loading (skin|skeleton) mesh/)).toHaveCount(0);
  await expect(page.locator(".viewer-column [role=alert]")).toHaveCount(0);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "PNG ↓" }).click();
  expect((await download).suggestedFilename()).toBe("pdse-skeleton-fit.png");
  await expect(dialog).toBeHidden();
  await fitButton(page, photoRun.id).click();
  await loadedRgb(page, 59);
  await expect(quality).toBeEnabled();
  await expect(dialog).toBeHidden();
  await quality.click();
  await expect(dialog).toContainText("Frame 59");
  await expect(dialog).toContainText("Estimated from segment lengths");
  await page.keyboard.press("Escape");
  await expect(fitButton(page)).toHaveAttribute("aria-pressed", "false");
});

function paintedMeshHalves(page: Page) {
  return page.getByTestId("skeleton-mesh-canvas").evaluate((node) => {
    const canvas = node as HTMLCanvasElement;
    const ctx = canvas.getContext("2d")!;
    const half = Math.floor(canvas.width / 2);
    const painted = (x: number) => {
      const { data } = ctx.getImageData(x, 0, half, canvas.height);
      for (let i = 3; i < data.length; i += 4) if (data[i]) return true;
      return false;
    };
    return [painted(0), painted(half)];
  });
}

test("without WebGL2, CPU wireframes follow the camera, layer toggles and PNG export", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const prototype = HTMLCanvasElement.prototype;
    prototype.getContext = new Proxy(prototype.getContext, {
      apply(target, canvas, args) {
        return args[0] === "webgl2"
          ? null
          : Reflect.apply(target, canvas, args);
      },
    });
  });
  await setup(page);
  await fitButton(page).click();
  const mesh = page.getByTestId("skeleton-mesh-canvas");
  await expect(mesh).toHaveAttribute("data-renderer", "cpu");
  await expect(page.locator(".scene-corner")).toContainText("CPU");
  const camera = page.getByLabel("Camera view");
  await camera.selectOption("front");
  const halves = () => paintedMeshHalves(page);
  await expect.poll(halves).toEqual([true, false]);
  await page.getByLabel("Skin mesh").check();
  await expect.poll(halves).toEqual([true, true]);
  await page.getByLabel("Skeleton mesh").uncheck();
  await expect.poll(halves).toEqual([false, true]);
  await camera.selectOption("back");
  await expect.poll(halves).toEqual([true, false]);
  await expect(page.locator(".viewer-column [role=alert]")).toHaveCount(0);

  const snapshot = async () => {
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "PNG ↓" }).click();
    const path = await (await download).path();
    const bytes = readFileSync(path!);
    expect(bytes.subarray(1, 4).toString()).toBe("PNG");
    return bytes;
  };
  const withSkin = await snapshot();
  await page.getByLabel("Skin mesh").uncheck();
  await expect(mesh).toHaveCount(0);
  expect(withSkin.equals(await snapshot())).toBe(false);
});

test("a failed skin upload keeps both decoded layers on the CPU", async ({
  page,
}) => {
  const { state } = await setup(page);
  await fitButton(page).click();
  const mesh = page.getByTestId("skeleton-mesh-canvas");
  await expect.poll(() => state.meshes).toContain("skeleton.obj");
  await expect(page.getByText("Loading skeleton mesh…")).toHaveCount(0);
  test.skip(
    (await mesh.getAttribute("data-renderer")) !== "webgl2",
    "No WebGL2 context",
  );
  await page.getByLabel("Camera view").selectOption("front");
  await mesh.evaluate((node) => {
    const gl = (node as HTMLCanvasElement).getContext("webgl2")!;
    gl.getError = () => gl.OUT_OF_MEMORY;
  });
  await page.getByLabel("Skin mesh").check();
  await expect(mesh).toHaveAttribute("data-renderer", "cpu");
  await expect.poll(() => paintedMeshHalves(page)).toEqual([true, true]);
  await expect(page.locator(".viewer-column [role=alert]")).toHaveCount(0);
  expect(state.meshes).toEqual(["skeleton.obj", "skin.obj"]);
});

test("WebGL context loss and recovery reuse the mesh and preserve the view", async ({
  page,
}) => {
  const supported = await page.evaluate(
    () =>
      !!document
        .createElement("canvas")
        .getContext("webgl2")
        ?.getExtension("WEBGL_lose_context"),
  );
  test.skip(!supported, "Browser cannot simulate WebGL context loss");
  const { state } = await setup(page);
  await fitButton(page).click();
  const mesh = page.getByTestId("skeleton-mesh-canvas");
  await expect(mesh).toHaveAttribute("data-renderer", "webgl2");
  await page.getByLabel("Camera view").selectOption("front");
  await expect.poll(() => state.meshes).toContain("skeleton.obj");
  await expect(page.getByText("Loading skeleton mesh…")).toHaveCount(0);
  const requests = state.meshes.length;
  const extension = await mesh.evaluateHandle((node) =>
    (node as HTMLCanvasElement)
      .getContext("webgl2")!
      .getExtension("WEBGL_lose_context")!,
  );
  await extension.evaluate((ext) => ext.loseContext());
  await expect(mesh).toHaveAttribute("data-renderer", "cpu");
  await expect.poll(() => paintedMeshHalves(page)).toEqual([true, false]);
  await expect(page.locator(".viewer-column [role=alert]")).toHaveCount(0);
  await extension.evaluate((ext) => ext.restoreContext());
  await expect(mesh).toHaveAttribute("data-renderer", "webgl2");
  await expect(page.getByLabel("Camera view")).toHaveValue("front");
  expect(state.meshes).toHaveLength(requests);
});

test("HEAD residuals start at the corrected target while selection highlights the SDK marker", async ({
  page,
}) => {
  await setup(page);
  const fit = enhancedFit(structuredClone(manifest(photoRun)));
  fit.mapping.version = "k4abt32-skel24.v3";
  const raw: Point3 = [440, -700, 1850];
  const target: Point3 = [452, -735, 1850];
  const fitted: Point3 = [560, -735, 1850];
  const pair = { source_name: "HEAD", target_name: "head", weight: 1 };
  const excluded = fit.mapping.excluded.find(
    (row) => row.source_name === "HEAD",
  )!;
  excluded.source_name = fit.mapping.active[0].source_name;
  fit.mapping.active[0] = pair;
  fit.observation.joint_positions[names.indexOf("HEAD")] = raw;
  fit.skeleton.joint_names[1] = "head";
  fit.skeleton.joint_positions_mm[1] = fitted;
  fit.quality.joint_residuals[0] = {
    ...pair,
    observed_mm: raw,
    fitted_mm: fitted,
    residual_xyz_mm: [108, 0, 0],
    error_before_mm: 118,
    error_after_mm: 108,
    head_alignment: {
      target_mm: target,
      offset_mm: [12, -35, 0],
      raw_error_after_mm: 125,
      landmarks: ["NOSE", "EAR_LEFT", "EAR_RIGHT"],
    },
  };
  await page.route("**/api/v1/skeletons/file?*", (route) =>
    new URL(route.request().url()).searchParams.get("artifact") ===
    "result.json"
      ? route.fulfill({ json: fit })
      : route.fallback(),
  );
  await page.getByLabel("Reference grid").uncheck();
  await page.getByLabel("Bone connections").uncheck();
  await fitButton(page, photoRun.id).click();
  await fitQuality(page).click();
  const dialog = qualityDialog(page);
  await expect(dialog).toContainText("HEAD uses a corrected target.");
  await expect(dialog).toContainText("X +12.00 · Y -35.00 · Z 0.00");
  await expect(dialog).toContainText("Raw distance after fitting · 125.00 mm");
  await expect(dialog).toContainText("NOSE, EAR_LEFT, EAR_RIGHT");
  await page.keyboard.press("Escape");
  const canvas = page.getByTestId("skeleton-fit-canvas");
  await expect(canvas).toBeVisible();
  const size = await canvas.evaluate((node) => ({
    width: node.clientWidth,
    height:
      parseFloat(getComputedStyle(node.parentElement!).minHeight) ||
      node.clientHeight,
  }));
  const project = (p: Point3) =>
    projectPointCloud(
      p,
      normalAlignedFrame(floorReference.result.plane.n),
      DEFAULT_VIEW,
      size.width,
      size.height,
    );
  const painted = (point: Point3, dx = 0) =>
    canvas.evaluate(
      (node, [x, y, dx]) => {
        const ctx = (node as HTMLCanvasElement).getContext("2d")!;
        const pixels = ctx.getImageData(
          Math.round(x + dx) - 1,
          Math.round(y) - 1,
          3,
          3,
        );
        return pixels.data.some((value, i) => i % 4 === 3 && value > 0);
      },
      [...project(point), dx],
    );
  await expect.poll(() => painted(raw)).toBe(true);
  expect(await painted(target)).toBe(false);
  await page.getByLabel("Residuals").check();
  await expect.poll(() => painted(target)).toBe(true);
  expect(await painted(raw, -6)).toBe(false);
  const [x, y] = project(fitted);
  await canvas.click({ position: { x, y } });
  await expect.poll(() => painted(raw, -6)).toBe(true);
});

test("fit quality scrolls inside the dialog on a narrow display", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 720 });
  await setup(page, false);
  await fitButton(page, photoRun.id).click();
  const trigger = fitQuality(page);
  await trigger.click();
  const dialog = qualityDialog(page);
  const body = dialog.getByRole("region", { name: "Fit details" });
  const close = dialog.getByRole("button", { name: "Close fit quality" });
  const box = await close.boundingBox();
  await expect(dialog).toContainText("Shoulder width error");
  await expect(dialog).toContainText("Angular constraints");
  await expect(dialog).toContainText("45 / 46");
  await expect(dialog).toContainText("-1.00 mm");
  await expect(
    dialog
      .getByRole("table", { name: "Joint errors in millimeters" })
      .locator("tbody tr"),
  ).toHaveCount(8);
  await expect(
    dialog.getByLabel("Shape coefficients").locator("dd"),
  ).toHaveCount(10);
  await expect(dialog.getByLabel("Shape coefficients")).toContainText("0.3120");
  await expect(
    dialog.getByRole("table", { name: "Segment lengths in millimeters" }),
  ).toContainText("314.00");
  await expect(
    dialog.getByRole("table", { name: "Angular errors in degrees" }),
  ).toContainText("-12.00");
  await expect(
    dialog
      .getByRole("table", { name: "Optimization stages" })
      .locator("tbody tr"),
  ).toHaveCount(3);
  const parameters = dialog.getByRole("table", {
    name: "Pose parameters in radians",
  });
  await expect(parameters.locator("tbody tr")).toHaveCount(46);
  await expect(
    parameters.getByRole("row", { name: /head_twist/ }),
  ).toContainText("0.4000");
  await expect(parameters).toContainText("missing hand direction");
  await body.evaluate((node) => node.scrollTo(0, node.scrollHeight));
  expect(await body.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
  expect(await body.evaluate((node) => node.scrollWidth)).toBeLessThanOrEqual(
    await body.evaluate((node) => node.clientWidth),
  );
  expect(await close.boundingBox()).toEqual(box);
  await expect(close).toBeInViewport();
  await close.click();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(body).toHaveJSProperty("scrollTop", 0);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("changing the JSON clears fit and body selection while stale runs remain available without weights", async ({
  page,
}) => {
  const { state, select } = await setup(page, false);
  const source = page.getByRole("combobox", { name: "Keypoint JSON" });
  const filename = page.locator(".skeleton-source code");
  const option = source.locator('option[value="second"]');
  await expect(option).toHaveText(/^femto-.*….*69ac28ef\.json$/);
  await expect(option).toHaveAttribute("title", longName);
  await expect(source).toHaveValue("captures");
  await select();
  const history = fitButton(page);
  await history.click();
  await expect(page.getByTestId("skeleton-fit-canvas")).toBeVisible({
    timeout: 15000,
  });
  await expect(
    page.getByRole("button", { name: "Fit skeleton" }),
  ).toBeDisabled();
  state.digest = "d".repeat(64);
  await page.getByRole("button", { name: "Refresh resources" }).click();
  await expect(page.getByTestId("skeleton-fit-canvas")).toHaveCount(0);
  await expect(source).toHaveValue("captures");
  await expect(
    page.getByRole("combobox", { name: "Body", exact: true }),
  ).toHaveValue("");
  await select();
  await history.click();
  await expect(page.getByText(/Saved snapshot/)).toBeVisible();
  await source.selectOption("second");
  await expect(source).toHaveAttribute("title", longName);
  await expect(filename).toBeVisible();
  await expect(filename).toHaveText(longName);
  expect(
    await filename.evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  await expect(page.getByTestId("skeleton-fit-canvas")).toHaveCount(0);
  await expect(
    page.getByRole("combobox", { name: "Body", exact: true }),
  ).toHaveValue("");
  await expect(history).toHaveAttribute("aria-pressed", "false");
  await source.selectOption("captures");
  await expect(source).toHaveValue("captures");
  await expect(filename).toHaveText("captures.json");
  await select();
  await history.click();
  await expect(page.getByText(/Saved snapshot/)).toBeVisible();
  await expect(page.getByRole("slider")).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  const camera = page.getByRole("combobox", { name: "Camera view" });
  await camera.selectOption("side");
  await expect(camera).toHaveValue("side");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await history.click();
  await expect(page.getByRole("slider")).toBeVisible();
});
