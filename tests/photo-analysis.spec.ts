import { expect, test, type Page } from "@playwright/test";
import { analysisParsers } from "../src/lib/results/analysis";
import type {
  AnalysisManifest,
  AnalysisStageId,
  CloudPreview,
  ContoursPreview,
  HeightContours,
  PostureFit,
  PostureReport,
  SpinalReference,
} from "../src/types/analysis";
import type { Job, Resource } from "../src/types/resources";
import { floorReference } from "./fixtures/floor-reference";

const root = "/workspace/3D-PDSE/outputs/";
function resource(kind: Resource["kind"], name: string): Resource {
  return {
    id: name,
    kind,
    name,
    path: root + (kind === "photo" ? "photos" : kind) + "/" + name,
    valid: true,
    error: null,
    size: 1000,
    modified: 100,
  };
}
const photo = resource("photo", "back.v2");
const keypoints = {
  ...resource("json", "back.v2-keypoints-ab12cd34.json"),
  input_type: "rgbd_photo",
  source_file: photo.path,
};
const masks = {
  ...resource("masks", "back.v2-masks-ab12cd34"),
  input_type: "rgbd_photo",
  source_file: photo.path,
  keypoints_file: keypoints.path,
};
const runPath = root + "analyses/back.v2-analysis-ab12cd34";
const cloud: CloudPreview = {
  points_camera_mm: [
    [0, 100, 700],
    [100, 100, 700],
    [200, 200, 800],
  ],
  points_mm: [
    [0, 500, 500],
    [100, 500, 500],
    [200, 640, 520],
  ],
  back: [true, true, false],
  floor_calibration: floorReference,
  quality: {
    body_points: 100,
    back_points: 60,
    roi_points: 70,
    yaw_degrees: 2,
    height_range_mm: [900, 1400],
  },
};

const contours: ContoursPreview = {
  position_unit: "mm",
  floor_calibration: floorReference,
  points_camera_mm: cloud.points_camera_mm,
  height_lines: [
    {
      value_mm: 1000,
      points_camera_mm: cloud.points_camera_mm,
      points_shd_mm: [
        [-100, 1000, -80],
        [0, 1000, -70],
        [100, 1000, -80],
      ],
    },
  ],
  depth_lines: [
    {
      value_mm: -80,
      points_camera_mm: cloud.points_camera_mm,
      points_shd_mm: [
        [-80, 1000, -80],
        [-100, 1100, -80],
        [-80, 1200, -80],
      ],
    },
  ],
  quality: {
    vertices: 100,
    triangles: 150,
    valid_sections: 55,
    height_sections: 55,
    depth_levels: 7,
    depth_range_mm: [-100, -50],
  },
};
const sections: HeightContours = {
  interval_mm: 10,
  profiles: [1000, 1100, 1200].map((height) => ({
    height_mm: height,
    segments: [
      {
        samples_sd_mm: [
          [-100, -80],
          [0, -70],
          [100, -80],
        ],
        measured_spacing_mm: 5,
      },
    ],
  })),
};
const spinalReference: SpinalReference = {
  method: "multiscale-depth-curvature-dynamic-path.v1",
  accepted: true,
  rejection_reasons: [],
  limitations:
    "Unvalidated surface estimate. Clothing and occlusion affect this result.",
  segments: [
    [1000, 1100, 1200].map((height, index) => ({
      point_camera_mm: cloud.points_camera_mm[index],
      point_shd_mm: [30 + index * 5, height, -70],
      interpolated: false,
      evidence_strength: 2,
    })),
  ],
  candidate_rows: [1000, 1100, 1200].map((height, index) => ({
    height_mm: height,
    candidates: [
      {
        height_mm: height,
        lateral_mm: 30,
        depth_mm: -70,
        point_camera_mm: cloud.points_camera_mm[index],
        evidence_strength: 2,
        prominence_mm: 3,
        curvature_per_mm: -0.02,
      },
    ],
  })),
  quality: {
    supported_span_mm: 200,
    coverage: 0.8,
    observed_rows: 3,
    interpolated_rows: 0,
  },
};

async function setup(page: Page) {
  const rgbJpeg = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = 180;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#3b4f65";
    context.fillRect(0, 0, 320, 180);
    context.fillStyle = "#a2b3c4";
    context.fillRect(120, 30, 80, 140);
    return canvas.toDataURL("image/jpeg").split(",")[1];
  });
  await page.addInitScript(() => {
    const streams = new Set<TestEventSource>();
    class TestEventSource extends EventTarget {
      static OPEN = 1;
      readyState = 0;
      onopen: ((event: Event) => void) | null = null;
      onerror = null;
      constructor(public url: string) {
        super();
        streams.add(this);
        queueMicrotask(() => {
          if (this.readyState !== 2) {
            this.readyState = 1;
            this.onopen?.(new Event("open"));
          }
        });
      }
      close() {
        this.readyState = 2;
        streams.delete(this);
      }
    }
    window.EventSource = TestEventSource as unknown as typeof EventSource;
    window.addEventListener("pdse:test:analysis", (event) => {
      const { type, data } = (event as CustomEvent).detail;
      for (const stream of streams)
        stream.dispatchEvent(
          new MessageEvent(type, { data: JSON.stringify(data) }),
        );
    });
  });
  const state: {
    manifest: AnalysisManifest | null;
    job: Job | null;
    posts: unknown[];
    artifacts: string[];
    listReads: number;
    items: Resource[];
    rgbPaths: string[];
    rgbMissing: boolean;
    cloud: unknown;
    reference: SpinalReference;
  } = {
    manifest: null,
    job: null,
    posts: [],
    artifacts: [],
    listReads: 0,
    items: [photo, masks, keypoints],
    rgbPaths: [],
    rgbMissing: false,
    cloud,
    reference: spinalReference,
  };
  function advance(
    status: "running" | "completed" | "cancelled" | "failed",
    stage: AnalysisStageId,
  ) {
    const revision = (state.manifest?.revision ?? 0) + 1;
    state.manifest = {
      schema_version: "pdse.back-analysis.v2",
      id: "1".repeat(32),
      path: runPath,
      created: 100,
      revision,
      status,
      stage,
      inputs: {
        source: photo.path,
        masks: masks.path,
        keypoints: keypoints.path,
      },
      frame_id: 90,
      timestamp_usec: 123456,
      body_id: 7,
      floor_calibration: {
        ...floorReference,
        selection: "embedded_in_keypoints",
      },
      warnings: [
        "Floor alignment assumes the photo camera pose matches the saved calibration.",
        "The visible back candidate may include clothing.",
      ],
      error:
        status === "failed"
          ? stage === "reference"
            ? "Insufficient depth/curvature evidence"
            : "Not enough connected back-surface points"
          : null,
      stages: Object.fromEntries(
        (["masks", "back_cloud", "contours", "reference"] as const).map(
          (id, index, ids) => {
            const current = ids.indexOf(stage);
            const stageStatus =
              index < current
                ? "completed"
                : index === current
                  ? status
                  : "pending";
            const artifacts = {
              masks: ["mask-preview.json"],
              back_cloud: ["cloud-preview.json", "cloud.json"],
              contours: [
                "contours-preview.json",
                "height-contours.json",
                "depth-contours.json",
                "surface.json",
              ],
              reference: ["reference-line.json"],
            }[id];
            return [
              id,
              {
                status: stageStatus,
                artifacts:
                  stageStatus === "completed" ||
                  (id === "reference" && stageStatus === "failed")
                    ? artifacts
                    : [],
              },
            ];
          },
        ),
      ) as AnalysisManifest["stages"],
    };
    state.job = {
      id: state.manifest.id,
      kind: "analysis",
      status,
      directory: root.slice(0, -1),
      source_id: photo.id,
      source_path: photo.path,
      output_id: null,
      captures_read: status === "completed" ? 1 : 0,
      elapsed_seconds: 1,
      error: state.manifest.error,
      filename: "back.v2-analysis-ab12cd34",
      created: 100,
      duration: null,
      analysis_path: runPath,
      analysis_inputs: state.manifest.inputs,
      analysis_revision: revision,
      analysis_stage: stage,
      analysis_stages: state.manifest.stages,
    };
  }
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const endpoint = url.pathname.replace("/api/v1", "");
    if (endpoint === "/resources")
      return route.fulfill({ json: { directory: root, items: state.items } });
    if (endpoint === "/jobs")
      return route.fulfill({ json: state.job ? [state.job] : [] });
    if (endpoint === "/analyses") {
      state.listReads++;
      return route.fulfill({
        json: { items: state.manifest ? [state.manifest] : [] },
      });
    }
    if (endpoint === "/jobs/analysis" && route.request().method() === "POST") {
      state.posts.push(route.request().postDataJSON());
      advance("running", "masks");
      return route.fulfill({ status: 202, json: state.job });
    }
    if (endpoint.endsWith("/stop")) {
      advance("cancelled", "back_cloud");
      return route.fulfill({ json: state.job });
    }
    if (endpoint === "/resources/photo/preview") {
      state.rgbPaths.push(url.searchParams.get("path")!);
      return state.rgbMissing
        ? route.fulfill({ status: 404, json: { detail: "RGB unavailable" } })
        : route.fulfill({
            contentType: "image/jpeg",
            headers: { "Cache-Control": "no-store" },
            body: Buffer.from(rgbJpeg, "base64"),
          });
    }
    if (endpoint === "/analyses/file") {
      const artifact = url.searchParams.get("artifact")!;
      state.artifacts.push(artifact);
      return route.fulfill({
        json:
          artifact === "mask-preview.json"
            ? {
                width: 2,
                height: 2,
                labels_base64: "AAD//w==",
                selected_label: 0,
                frame_id: 90,
                body_id: 7,
                target_pixels: 2,
              }
            : artifact === "contours-preview.json"
              ? contours
              : artifact === "height-contours.json"
                ? sections
                : artifact === "reference-line.json"
                  ? state.reference
                  : state.cloud,
      });
    }
    return route.fulfill({
      status: 404,
      json: { detail: "Unexpected mocked endpoint: " + endpoint },
    });
  });
  const push = async () =>
    page.evaluate(
      (job) =>
        window.dispatchEvent(
          new CustomEvent("pdse:test:analysis", {
            detail: { type: "job-update", data: job },
          }),
        ),
      state.job,
    );
  return { state, advance, push };
}

async function expectCompletedWorkflow(page: Page) {
  const workflow = page.getByRole("region", { name: "Analysis workflow" });
  await expect(
    workflow.getByRole("status").filter({ hasText: /^completed$/ }),
  ).toBeVisible();
  await expect(workflow.getByRole("button", { name: /completed/ })).toHaveCount(
    4,
  );
  await expect(workflow).not.toContainText(
    /Use a back-facing RGBD photo|Floor reference:|Floor alignment assumes|visible back candidate|Photo analysis complete/,
  );
}

const savedFit: PostureFit = {
  id: "photo-90",
  input_type: "rgbd_photo",
  source_file: photo.path,
  keypoints_file: keypoints.path,
  keypoints_sha256: "a".repeat(64),
  modified: 200,
  frame_id: 90,
  body_id: 7,
  timestamp_usec: 123456,
  version: "1.1.1",
  gender: "male",
  constraint_count: 12,
  termination_reason: "iteration_limit",
  weighted_rmse_mm: 14,
};

function postureReport(fit: PostureFit): PostureReport {
  const { keypoints_sha256, frame_id, body_id, timestamp_usec } = fit;
  return {
    schema_version: "pdse.posture.v1",
    skeleton_id: fit.id,
    source: { keypoints_sha256, frame_id, body_id, timestamp_usec },
    skeleton_schema: "pdse.skeleton.v2",
    model_version: fit.version,
    floor_calibration_id: "floor",
    up_depth_camera: [0, -1, 0],
    fit_warnings: ["pose_iteration_limit"],
    metrics: {
      shoulders: {
        status: "available",
        joints: ["humerus_l", "humerus_r"],
        values: { left_minus_right_mm: 3.59, tilt_deg: 0.68 },
        reason: null,
      },
      hips: {
        status: "available",
        joints: ["femur_l", "femur_r"],
        values: { left_minus_right_mm: -5.69, tilt_deg: -1.99 },
        reason: null,
      },
      trunk: {
        status: "available",
        joints: ["femur_l", "femur_r", "humerus_l", "humerus_r"],
        values: { left_lean_deg: 0, forward_lean_deg: -8.01 },
        reason: null,
      },
      head: {
        status: "unavailable",
        joints: ["head"],
        joint: "head",
        values: null,
        reason: "unconstrained_joint",
      },
    },
  };
}

test("posture uses a selected saved fit without masks and clears stale measurements", async ({
  page,
}) => {
  const { state } = await setup(page);
  const other = resource("photo", "other");
  state.items = [photo, other];
  const video: PostureFit = {
    ...savedFit,
    id: "movie",
    input_type: "rgbd_recording",
    source_file: root + "videos/walk.mkv",
  };
  const second = { ...savedFit, id: "photo-92", frame_id: 92 };
  const fits = [video, savedFit, second];
  const requests: string[] = [];
  let releaseReport!: () => void;
  const pending = new Promise<void>((resolve) => {
    releaseReport = resolve;
  });
  await page.route("**/api/v1/skeletons?*", (route) =>
    route.fulfill({ json: { items: fits } }),
  );
  await page.route("**/api/v1/analyses/posture?*", async (route) => {
    const params = new URL(route.request().url()).searchParams;
    const id = params.get("skeleton_id")!;
    requests.push(id);
    await pending;
    const report = postureReport(fits.find((fit) => fit.id === id)!);
    if (id === video.id) report.source.frame_id++;
    return route.fulfill({ json: report });
  });
  await page.goto("/analysis");
  const method = page.getByLabel("Analysis method");
  await method.selectOption("posture");
  const fit = page.getByLabel("SKEL fit", { exact: true });
  await expect(fit.locator("option")).toHaveCount(2);
  await fit.selectOption(second.id);
  const analyze = page.getByRole("button", { name: "Analyze posture" });
  await expect(page.getByRole("button", { name: /1\. Masks/ })).toHaveCount(0);
  const report = page.getByRole("group", { name: "Posture measurements" });
  const placeholders = report.getByText("-", { exact: true });
  await expect(report.getByRole("heading")).toHaveText([
    "Shoulders",
    "Hips",
    "Trunk",
    "Head",
  ]);
  await expect(placeholders).toHaveCount(7);
  expect(requests).toEqual([]);
  await analyze.click();
  await expect(page.getByRole("button", { name: "Analyzing…" })).toBeDisabled();
  await expect(placeholders).toHaveCount(7);
  releaseReport();
  await expect(report).toContainText("+3.59 mm");
  await expect(report).toContainText("-1.99°");
  await expect(report).toContainText("0.00°");
  await expect(placeholders).toHaveCount(1);
  await expect(report).toContainText("No reliable joint constraint");
  await expect(
    page.getByRole("status").filter({ hasText: "completed · 3 / 4 groups" }),
  ).toBeVisible();
  expect(requests).toEqual([second.id]);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await fit.selectOption(savedFit.id);
  await expect(placeholders).toHaveCount(7);
  await expect(report).not.toContainText("No reliable joint constraint");
  await page.getByLabel("RGBD photo").selectOption(other.path);
  await expect(placeholders).toHaveCount(7);
  await expect(analyze).toBeDisabled();
  await page.getByLabel("Input type").selectOption("video");
  await expect(fit).toHaveValue(video.id);
  await analyze.click();
  await expect(
    page.getByRole("region", { name: "Analysis workflow" }).getByRole("alert"),
  ).toContainText("does not match");
  await expect(placeholders).toHaveCount(7);
  await method.selectOption("back");
  await expect(report).toHaveCount(0);
  await page.getByLabel("Input type").selectOption("photo");
  await expect(page.getByLabel("RGBD photo")).toHaveValue(other.path);
  await expect(page.getByLabel("Keypoints JSON")).toBeDisabled();
  expect(state.posts).toEqual([]);
});

test("posture selects dual photo and video fits by strategy, while back analysis excludes both", async ({
  page,
}) => {
  const { state } = await setup(page);
  const dual = (kind: "photo" | "video", name: string): Resource => ({
    ...resource(kind, name),
    kind,
    camera_mode: "dual",
    path: root + kind + "s/" + name,
    frames: 3,
  });
  const photos = dual("photo", "standing_dual_1080p_NFOV_UNBINNED-12345678");
  const video = dual("video", "walk_dual_1080p_NFOV_UNBINNED_15fps-87654321");
  state.items.push(photos, video, resource("video", "walk.mkv"));
  // A sequence of photo pairs also uses the recording timeline.
  const base: PostureFit = {
    ...savedFit,
    input_type: "rgbd_recording",
    source_file: photos.path,
  };
  const fits: PostureFit[] = [
    { ...base, id: "pose-skeleton-01", fit_strategy: "keypoints" },
    { ...base, id: "pose-skeleton-02", fit_strategy: "local_point_cloud" },
    { ...base, source_file: video.path, id: "walk-skeleton-03" },
  ];
  const requests: string[] = [];
  await page.route("**/api/v1/skeletons?*", (route) =>
    route.fulfill({ json: { items: fits } }),
  );
  await page.route("**/api/v1/analyses/posture?*", (route) => {
    const request = route.request();
    expect(request.method()).toBe("GET");
    const id = new URL(request.url()).searchParams.get("skeleton_id")!;
    requests.push(id);
    return route.fulfill({
      json: postureReport(fits.find((fit) => fit.id === id)!),
    });
  });
  await page.goto("/analysis");
  const method = page.getByLabel("Analysis method");
  const kind = page.getByLabel("Input type");
  const fit = page.getByLabel("SKEL fit", { exact: true });
  await method.selectOption("posture");
  for (const [media, target] of [
    [photos, fits[1]],
    [video, fits[2]],
  ] as const) {
    await kind.selectOption(media.kind);
    const source = page.getByLabel("RGBD " + media.kind);
    await source.selectOption({ label: "DUAL · " + media.name });
    await expect(source).toHaveValue(media.path);
    await expect(fit.locator("option")).toHaveText(
      media === photos
        ? [/· Keypoints ·.* · 01$/, /· Local point cloud ·.* · 02$/]
        : [/· Keypoints ·.* · 03$/],
    );
    await fit.selectOption(target.id);
    await page.getByRole("button", { name: "Analyze posture" }).click();
    await expect(page.getByText("completed · 3 / 4 groups")).toBeVisible();
  }
  expect(requests).toEqual([fits[1].id, fits[2].id]);
  await method.selectOption("back");
  await expect(page.getByLabel("RGBD video").locator("option")).toHaveText([
    "walk.mkv",
  ]);
  await kind.selectOption("photo");
  await expect(page.getByLabel("RGBD photo").locator("option")).toHaveText([
    photo.name,
  ]);
});

test("analysis previews reject invalid nested render data", () => {
  expect(() =>
    analysisParsers["mask-preview.json"]({
      width: 2,
      height: 2,
      frame_id: 90,
      body_id: 7,
      selected_label: 0,
      target_pixels: 2,
      labels_base64: "AAA=",
    }),
  ).toThrow("mask-preview.json");
  expect(() =>
    analysisParsers["cloud-preview.json"]({ ...cloud, back: [] }),
  ).toThrow("cloud-preview.json");
  expect(() =>
    analysisParsers["contours-preview.json"]({
      ...contours,
      depth_lines: [null],
    }),
  ).toThrow("contours-preview.json");
  expect(() =>
    analysisParsers["height-contours.json"]({
      profiles: [{ height_mm: 100, segments: [{ samples_sd_mm: [[1]] }] }],
    }),
  ).toThrow("height-contours.json");
  expect(() =>
    analysisParsers["reference-line.json"]({
      ...spinalReference,
      segments: [[{}]],
    }),
  ).toThrow("reference-line.json");
});

test("malformed cloud data stays in its stage and can be retried", async ({
  page,
}) => {
  const { advance, state } = await setup(page);
  advance("completed", "reference");
  state.cloud = {};
  await page.goto("/analysis");
  await expectCompletedWorkflow(page);
  await page
    .getByRole("button", { name: /Calibrated back point cloud/ })
    .click();
  const error = page
    .getByRole("alert")
    .filter({ hasText: "cloud-preview.json" });
  await expect(error).toBeVisible();
  state.cloud = cloud;
  await page.getByRole("button", { name: "Retry loading" }).click();
  await expect(page.getByText("60 / 100", { exact: true })).toBeVisible();
  await expect(error).toHaveCount(0);
});

test("an incomplete saved manifest can be reloaded", async ({ page }) => {
  const { advance, state } = await setup(page);
  advance("completed", "reference");
  Reflect.deleteProperty(state.manifest!, "warnings");
  await page.goto("/analysis");
  await expect(page.getByText("Invalid analysis manifest.")).toBeVisible();
  state.manifest!.warnings = [];
  await page.getByRole("button", { name: "Reload saved workflow" }).click();
  await expectCompletedWorkflow(page);
});

test("photo workflow shows staged results, keeps manual folds, and restores saved data without polling", async ({
  page,
}) => {
  const mock = await setup(page);
  await page.goto("/analysis");
  await expect(page.getByLabel("Input type")).toHaveValue("photo");
  const method = page.getByLabel("Analysis method");
  await expect(method).toHaveValue("back");
  await expect(method.locator("option")).toHaveText([
    "Back analysis",
    "Posture analysis",
  ]);
  await expect(page.getByRole("combobox", { name: "Masks" })).toHaveCount(0);
  await expect(page.getByLabel("Keypoints JSON")).toHaveCSS(
    "color",
    "rgb(148, 164, 178)",
  );
  await expect(page.getByLabel("Keypoints JSON")).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Analyze photo", exact: true }),
  ).toBeEnabled();
  const maskStage = page.getByRole("button", { name: /1\. Masks/ });
  const cloudStage = page.getByRole("button", {
    name: /2\. Calibrated back point cloud/,
  });
  await expect(maskStage).toHaveAttribute("aria-expanded", "false");
  await expect(cloudStage).toHaveAttribute("aria-expanded", "false");
  await maskStage.click();
  await expect(
    page.getByText("Not loaded. Start photo analysis to generate this result."),
  ).toBeVisible();
  expect(mock.state.artifacts).toEqual([]);
  expect(mock.state.rgbPaths).toEqual([]);
  await page
    .getByRole("button", { name: "Analyze photo", exact: true })
    .click();
  await expect(maskStage).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByLabel("Input type")).toBeDisabled();
  await expect(method).toBeDisabled();
  mock.advance("running", "back_cloud");
  await mock.push();
  await expect(cloudStage).toHaveAttribute("aria-expanded", "true");
  await expect(maskStage).toHaveAttribute("aria-expanded", "false");
  await maskStage.click();
  await expect(
    page.getByRole("img", { name: /Depth-aligned person mask/ }),
  ).toBeVisible();
  const rgb = page.getByRole("img", { name: "Original RGB photo" });
  const mask = page.getByRole("img", { name: /Depth-aligned person mask/ });
  await expect(rgb).toBeVisible();
  await expect(rgb).toHaveJSProperty("naturalWidth", 320);
  expect(mock.state.rgbPaths).toEqual([photo.path]);
  const rgbBox = (await rgb.boundingBox())!;
  const maskBox = (await mask.boundingBox())!;
  expect(rgbBox.height).toBeLessThanOrEqual(220);
  expect(rgbBox.width).toBeLessThanOrEqual(320);
  expect(maskBox.y).toBe(rgbBox.y);
  expect(maskBox.x).toBeGreaterThan(rgbBox.x + rgbBox.width);
  mock.advance("running", "contours");
  await mock.push();
  const contourStage = page.getByRole("button", {
    name: /3\. Surface contours/,
  });
  const referenceStage = page.getByRole("button", {
    name: /4\. Estimated spinal surface line/,
  });
  await expect(contourStage).toHaveAttribute("aria-expanded", "true");
  expect(mock.state.artifacts).not.toContain("contours-preview.json");
  await expect(cloudStage).toHaveAttribute("aria-expanded", "false");
  await cloudStage.click();
  await expect(
    page.getByRole("img", { name: /CALIBRATED BACK 3D point cloud/ }),
  ).toBeVisible();
  await expect(maskStage).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByText("60 / 100", { exact: true })).toBeVisible();
  await expect(
    page.getByText("900.0 – 1400.0 mm", { exact: true }),
  ).toBeVisible();
  const cloudPanel = page.getByRole("region", {
    name: "Calibrated back cloud result",
  });
  await cloudPanel.getByLabel("Back only").check();
  await expect(
    cloudPanel.getByTestId("point-cloud-coordinate-frame"),
  ).toContainText("2 display points");
  await expect(
    cloudPanel.getByTestId("point-cloud-coordinate-frame"),
  ).toContainText("+Y = -n");
  await expect(cloudPanel.getByLabel("Show floor")).toBeChecked();
  await expect(
    cloudPanel.getByTestId("point-cloud-coordinate-frame"),
  ).toContainText("Saved floor grid");
  await cloudPanel.getByLabel("Show floor").uncheck();
  await expect(
    cloudPanel.getByTestId("point-cloud-coordinate-frame"),
  ).not.toContainText("Saved floor grid");
  await cloudPanel.getByLabel("Show floor").check();
  mock.advance("running", "reference");
  await mock.push();
  await expect(referenceStage).toHaveAttribute("aria-expanded", "true");
  await expect(contourStage).toHaveAttribute("aria-expanded", "false");
  await contourStage.click();
  const contourPanel = page.getByRole("region", {
    name: "Surface contours result",
  });
  await expect(
    contourPanel.getByRole("img", {
      name: "Horizontal depth profile",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    contourPanel.getByTestId("point-cloud-coordinate-frame"),
  ).toContainText("2 polylines");
  await contourPanel.getByLabel("Depth contours", { exact: true }).uncheck();
  await expect(
    contourPanel.getByTestId("point-cloud-coordinate-frame"),
  ).toContainText("1 polylines");
  await contourPanel.getByLabel("Profile height / mm").selectOption("1200");
  await expect(referenceStage).toHaveAttribute("aria-expanded", "true");
  await expect(contourStage).toHaveAttribute("aria-expanded", "true");
  mock.advance("completed", "reference");
  await mock.push();
  const referencePanel = page.getByRole("region", {
    name: "Spinal surface line result",
  });
  await expect(
    referencePanel.getByText("ESTIMATED", { exact: true }),
  ).toBeVisible();
  await expect(
    referencePanel.getByRole("img", {
      name: "Spinal surface path",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    referencePanel.getByText("80.0%", { exact: true }),
  ).toBeVisible();
  await referencePanel.getByLabel("Show candidates").check();
  await expect(
    referencePanel.getByTestId("point-cloud-coordinate-frame"),
  ).toContainText("6 display points");
  await expect(page.locator("main")).not.toContainText(/heatmap/i);
  expect(mock.state.posts).toEqual([
    {
      path: photo.path,
      masks_path: masks.path,
      keypoints_path: keypoints.path,
    },
  ]);
  await page.screenshot({
    path: "/tmp/pdse-photo-analysis-desktop.png",
    fullPage: true,
  });
  await page.reload();
  await expectCompletedWorkflow(page);
  await expect(cloudStage).toHaveAttribute("aria-expanded", "false");
  await cloudStage.click();
  await expect(
    page.getByRole("img", { name: /CALIBRATED BACK 3D point cloud/ }),
  ).toBeVisible();
  const before = mock.state.listReads;
  await page.waitForTimeout(300);
  expect(mock.state.listReads).toBe(before);
});

test("photo workflow cancellation preserves masks and unavailable inputs never submit a job", async ({
  page,
}) => {
  const mock = await setup(page);
  await page.goto("/analysis");
  await page
    .getByRole("button", { name: "Analyze photo", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Cancel analysis" }),
  ).toBeVisible();
  mock.advance("running", "back_cloud");
  await mock.push();
  await page.getByRole("button", { name: "Cancel analysis" }).click();
  await expect(
    page.getByText("This stage was cancelled.", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: /1\. Masks/ }).click();
  await expect(
    page.getByRole("img", { name: /Depth-aligned person mask/ }),
  ).toBeVisible();
  mock.state.items = [photo, keypoints];
  await page.getByRole("button", { name: "Refresh files" }).click();
  await expect(
    page.getByRole("button", { name: "Analyze photo", exact: true }),
  ).toBeDisabled();
  await expect(page.getByText(/No matching masks/)).toBeVisible();
  expect(mock.state.posts).toHaveLength(1);
  const heading = page.getByRole("heading", {
    name: "Analysis workflow",
    exact: true,
  });
  const photoOffset =
    (await page
      .getByRole("button", { name: "Analyze photo", exact: true })
      .boundingBox())!.y - (await heading.boundingBox())!.y;
  await page.getByLabel("Input type").selectOption("video");
  const videoButton = page.getByRole("button", {
    name: "Analyze video",
    exact: true,
  });
  await expect(videoButton).toBeDisabled();
  const videoOffset =
    (await videoButton.boundingBox())!.y - (await heading.boundingBox())!.y;
  expect(videoOffset).toBe(photoOffset);
});

test("photo workflow exposes rejection reasons and stays within a narrow viewport", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const mock = await setup(page);
  await page.goto("/analysis");
  await page
    .getByRole("button", { name: "Analyze photo", exact: true })
    .click();
  mock.advance("failed", "back_cloud");
  await mock.push();
  await expect(
    page.getByText("Not enough connected back-surface points", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /2\. Calibrated back point cloud/ }),
  ).toHaveAttribute("aria-expanded", "true");
  await expect(
    page.getByRole("button", { name: "Analyze photo", exact: true }),
  ).toBeEnabled();
  mock.state.rgbMissing = true;
  await page.getByRole("button", { name: /1\. Masks/ }).click();
  await expect(
    page.getByText("RGB preview unavailable.", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("img", { name: /Depth-aligned person mask/ }),
  ).toBeVisible();
  mock.state.rgbMissing = false;
  await page.getByRole("button", { name: "Retry RGB preview" }).click();
  const rgb = page.getByRole("img", { name: "Original RGB photo" });
  await expect(rgb).toHaveJSProperty("naturalWidth", 320);
  const mask = page.getByRole("img", { name: /Depth-aligned person mask/ });
  expect((await mask.boundingBox())!.y).toBeGreaterThan(
    (await rgb.boundingBox())!.y + (await rgb.boundingBox())!.height,
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBeTruthy();
});

test("rejected spinal evidence keeps contours available and never renders a replacement centre line", async ({
  page,
}) => {
  const mock = await setup(page);
  mock.state.reference = {
    ...spinalReference,
    accepted: false,
    segments: [],
    rejection_reasons: ["Insufficient depth/curvature evidence"],
    quality: {
      supported_span_mm: 0,
      coverage: 0,
      observed_rows: 0,
      interpolated_rows: 0,
    },
  };
  await page.goto("/analysis");
  await page
    .getByRole("button", { name: "Analyze photo", exact: true })
    .click();
  mock.advance("failed", "reference");
  await mock.push();
  const referencePanel = page.getByRole("region", {
    name: "Spinal surface line result",
  });
  await expect(
    referencePanel.getByText("INSUFFICIENT EVIDENCE", { exact: true }),
  ).toBeVisible();
  await expect(
    referencePanel.getByRole("img", {
      name: "Spinal surface path",
      exact: true,
    }),
  ).toHaveCount(0);
  await expect(
    referencePanel.getByText("Spinal surface path: no supported data.", {
      exact: true,
    }),
  ).toBeVisible();
  await referencePanel.getByLabel("Show candidates").check();
  await expect(
    referencePanel.getByRole("img", {
      name: "Spinal surface path",
      exact: true,
    }),
  ).toBeVisible();
  await page.getByRole("button", { name: /3\. Surface contours/ }).click();
  await expect(
    page.getByRole("region", { name: "Surface contours result" }),
  ).toBeVisible();
  expect(mock.state.artifacts).toContain("reference-line.json");
  expect(mock.state.artifacts).toContain("height-contours.json");
});
