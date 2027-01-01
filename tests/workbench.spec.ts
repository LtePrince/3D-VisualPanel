import { expect, test, type Page } from "@playwright/test";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { floorReference } from "./fixtures/floor-reference";
import { calibrationId, primary, secondary } from "./fixtures/rig";
import type { Resource } from "../src/types/resources";
import type { Point3 } from "../src/types/results";
import {
  project as projectPoint,
  presetView,
} from "../src/lib/visualization/coordinates";

function photoDirectory(missing?: string) {
  const temporary = mkdtempSync(join(tmpdir(), "pdse-photo-upload-")),
    path = join(temporary, "selected-photo");
  mkdirSync(path);
  for (const name of [
    "color.jpg",
    "depth.raw",
    "infrared.raw",
    "metadata.json",
  ])
    if (name !== missing)
      writeFileSync(
        join(path, name),
        name === "metadata.json" ? "{}" : "original photo bytes",
      );
  return {
    path,
    cleanup: () => rmSync(temporary, { recursive: true, force: true }),
  };
}
const reference = JSON.parse(
  readFileSync("public/samples/femto-bolt-keypoints.json", "utf8"),
);
const project = {
  ...reference,
  frames: reference.frames.map(
    (f: { bodies: { joint_positions: number[][] }[] }) => ({
      ...f,
      status: f.bodies.length ? "partial" : "no_body",
      bodies: f.bodies.map((b) => ({
        ...b,
        joint_confidences: b.joint_positions.map((_, i) => (i === 0 ? 0 : 2)),
        joint_validity: b.joint_positions.map((_, i) => i !== 0),
      })),
    }),
  ),
};
const photoResult = {
  ...project,
  input_type: "rgbd_photo",
  frames: [
    project.frames.find((frame: { bodies: unknown[] }) => frame.bodies.length),
  ],
};
const emptyPhotoResult = {
  ...photoResult,
  frames: [
    { ...photoResult.frames[0], bodies: [], num_bodies: 0, status: "no_body" },
  ],
};
const jsonPath = "/workspace/3D-PDSE/outputs/json/",
  videoPath = "/workspace/3D-PDSE/outputs/videos/",
  photoPath = "/workspace/3D-PDSE/outputs/photos/";
function resource(id: string, name: string, kind = "json") {
  return {
    id,
    name,
    kind,
    path:
      (kind === "json" ? jsonPath : kind === "photo" ? photoPath : videoPath) +
      name,
    size: 20000,
    modified: 100,
    valid: true,
    error: null,
    ...(kind === "json"
      ? { frames: 266, joints: 32, input_type: "rgbd_recording" }
      : {}),
  };
}
async function mockPDSE(page: Page) {
  await page.addInitScript(() => {
    const streams = new Set<TestEventSource>();
    class TestEventSource extends EventTarget {
      static OPEN = 1;
      readyState = 0;
      onopen: ((event: Event) => void) | null = null;
      onerror: ((event: Event) => void) | null = null;
      constructor(public url: string) {
        super();
        streams.add(this);
        queueMicrotask(() => {
          if (this.readyState === 2) return;
          this.readyState = 1;
          this.onopen?.(new Event("open"));
        });
      }
      close() {
        this.readyState = 2;
        streams.delete(this);
      }
    }
    window.EventSource = TestEventSource as unknown as typeof EventSource;
    window.addEventListener("pdse:test:job-event", (event) => {
      const { type, data } = (event as CustomEvent).detail;
      streams.forEach((stream) => {
        if (type === "open") stream.onopen?.(new Event("open"));
        else
          stream.dispatchEvent(
            new MessageEvent(type, { data: JSON.stringify(data) }),
          );
      });
    });
    Object.defineProperty(window, "pdseTestStreams", {
      get: () => streams.size,
    });
  });
  const previewJpeg = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = 180;
    return canvas.toDataURL("image/jpeg").split(",")[1];
  });
  const state = {
    items: [
      resource("ref", "reference.json"),
      resource("project", "project-keypoints.json"),
      resource("video", "rgbd.mkv", "video"),
      resource("photo", "standing-photo", "photo"),
    ],
    deleted: [] as string[],
    jobRequests: [] as { route: string; body: Record<string, unknown> }[],
    jobs: [] as Record<string, unknown>[],
    uploadCount: 0,
    uploads: [] as { filename: string; data: Buffer }[],
    previewCount: 0,
    previewMissing: false,
    jobReads: 0,
    resourceReads: 0,
    jobReadGate: null as Promise<void> | null,
    results: {} as Record<string, unknown>,
    floorReferences: [] as (typeof floorReference)[],
  };
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url()),
      path = url.pathname,
      method = route.request().method();
    const send = (body: unknown, status = 200) =>
      route.fulfill({
        status,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-headers": "content-type",
          "access-control-allow-methods": "GET, POST, DELETE",
        },
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    if (method === "OPTIONS") return send({});
    if (path.endsWith("/calibrations"))
      return send({ items: state.floorReferences });
    if (path.endsWith("/resources")) {
      state.resourceReads++;
      return send({
        directory: "/workspace/3D-PDSE/outputs",
        items: state.items,
      });
    }
    if (path.endsWith("/resources/inspect")) {
      const selected = url.searchParams.get("path") || "";
      const existing = state.items.find((item) => item.path === selected);
      if (existing) return send(existing);
      const kind = selected.endsWith(".json")
        ? "json"
        : selected.endsWith(".mkv")
          ? "video"
          : "photo";
      return send({
        ...resource(
          "external",
          kind === "photo" ? "external-photo" : "external.json",
          kind,
        ),
        path: selected,
        ...(selected.includes("incomplete")
          ? {
              valid: false,
              error:
                "Incomplete RGBD photo; missing regular files: infrared.raw",
            }
          : {}),
      });
    }
    if (path.endsWith("/resources/upload")) {
      const name = url.searchParams.get("filename")!;
      state.uploads.push({
        filename: name,
        data: route.request().postDataBuffer()!,
      });
      const item = resource(
        `upload-${++state.uploadCount}`,
        name.endsWith(".zip") ? name.slice(0, -4) : name,
        name.endsWith(".json")
          ? "json"
          : name.endsWith(".zip")
            ? "photo"
            : "video",
      );
      state.items.push(item);
      return send(item, 201);
    }
    if (path.endsWith("/resources/file")) {
      const selected = url.searchParams.get("path") || "";
      if (method === "DELETE") {
        const body = route.request().postDataJSON();
        state.deleted.push(body.path);
        state.items = state.items.filter((item) => item.path !== body.path);
        return send({ deleted: body.path });
      }
      return send(
        state.results[selected] ??
          (selected.includes("project") || selected.includes("external")
            ? project
            : reference),
      );
    }
    if (
      path.endsWith("/jobs/inference") ||
      path.endsWith("/jobs/recording") ||
      path.endsWith("/jobs/photo")
    ) {
      const body = route.request().postDataJSON();
      state.jobRequests.push({ route: path, body });
      const kind = path.endsWith("recording")
        ? "recording"
        : path.endsWith("photo")
          ? "photo"
          : "inference";
      const job = {
        id: String(state.jobs.length + 1),
        kind,
        status: "running",
        directory: "/workspace/3D-PDSE/outputs",
        source_id: null,
        output_id: null,
        captures_read: 0,
        elapsed_seconds: 0,
        error: null,
        filename:
          kind === "recording"
            ? "captured.mkv"
            : kind === "photo"
              ? "captured-photo"
              : "generated-keypoints.json",
        created: 1,
        duration: kind === "recording" ? body.duration : null,
        delay: kind === "photo" ? body.delay : null,
        preview_until: null,
        photo_count: kind === "photo" ? body.count : null,
      };
      state.jobs.unshift(job);
      return send(job, 202);
    }
    if (path.endsWith("/jobs")) {
      state.jobReads++;
      const snapshot = JSON.parse(JSON.stringify(state.jobs));
      if (state.jobReadGate) await state.jobReadGate;
      return send(snapshot);
    }
    if (path.endsWith("/preview")) {
      state.previewCount++;
      if (state.previewMissing) return send({ detail: "No fresh frame" }, 404);
      return route.fulfill({
        contentType: "image/jpeg",
        headers: {
          "access-control-allow-origin": "*",
          "cache-control": "no-store",
        },
        body: Buffer.from(previewJpeg, "base64"),
      });
    }
    if (path.endsWith("/stop")) {
      const job = state.jobs.find((job) => path.includes(`/${job.id}/`))!;
      job.status = job.kind === "recording" ? "completed" : "cancelled";
      await send(job);
      await pushJobEvent(page, "jobs-finished", 1);
      return;
    }
    return send({ detail: "Unknown test endpoint" }, 404);
  });
  return state;
}
async function pushJobEvent(page: Page, type: string, data: unknown) {
  await page.evaluate(
    ({ type, data }) => {
      window.dispatchEvent(
        new CustomEvent("pdse:test:job-event", { detail: { type, data } }),
      );
    },
    { type, data },
  );
}

const floorKeypoints = {
  joint_names: ["PELVIS", "HEAD", "FOOT"],
  bone_list: [
    [0, 1],
    [0, 2],
  ],
  input_type: "rgbd_recording",
  frames: [
    {
      frame_id: 0,
      timestamp_usec: 1000,
      num_bodies: 1,
      bodies: [
        {
          body_id: 7,
          joint_positions: [
            [100, 100, 700],
            [300, -300, 400],
            [100, 900, 1300],
          ],
          joint_confidences: [3, 2, 0],
          joint_validity: [true, true, false],
        },
      ],
    },
    { frame_id: 1, timestamp_usec: 101000, num_bodies: 0, bodies: [] },
  ],
};

test("legacy keypoints use the latest floor for drawing, joint picking and inspector while export stays original", async ({
  page,
}, testInfo) => {
  const state = await mockPDSE(page);
  state.floorReferences = [
    {
      ...floorReference,
      id: "older",
      result: { ...floorReference.result, created: 100 },
    },
    floorReference,
  ];
  state.results[jsonPath + "reference.json"] = floorKeypoints;
  await page.goto("/keypoints-display");
  await expect(page.getByTestId("skeleton-floor-source")).toContainText(
    "Latest saved calibration",
  );
  await expect(page.locator(".coordinate-list strong")).toHaveText([
    "100.0",
    "500.0",
    "500.0",
  ]);
  await expect(page.getByTestId("skeleton-coordinate-frame")).toContainText(
    "+Y = -n (down) · Floor Y = 1500.0 mm",
  );
  await page.getByLabel("Camera view").selectOption("front");
  const canvas = page.getByRole("img", { name: /^3D body keypoints/ });
  const size = await canvas.evaluate((node) => ({
    width: node.clientWidth,
    height: parseFloat(getComputedStyle(node.parentElement!).minHeight),
  }));
  const foot: Point3 = [100, 1500, 500];
  const [x, y] = projectPoint(
    foot,
    presetView("front"),
    size.width,
    size.height,
  );
  await canvas.click({ position: { x, y } });
  await expect(page.getByLabel("Selected joint")).toHaveValue("2");
  await expect(page.locator(".coordinate-list strong")).toHaveText([
    "100.0",
    "1500.0",
    "500.0",
  ]);
  await expect(page.getByText("NONE · 0", { exact: true })).toBeVisible();
  await expect(page.getByText("INVALID", { exact: true })).toBeVisible();
  for (const view of ["side", "top", "orbit"])
    await page.getByLabel("Camera view").selectOption(view);
  await page.getByRole("button", { name: "Reset view", exact: true }).click();
  await expect(page.getByTestId("skeleton-coordinate-frame")).toContainText(
    "1500.0 mm",
  );
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export result JSON ↓" }).click();
  const download = await downloading;
  expect(JSON.parse(readFileSync((await download.path())!, "utf8"))).toEqual(
    floorKeypoints,
  );
  await page.getByRole("button", { name: "Next frame" }).click();
  await expect(page.locator(".coordinate-list strong")).toHaveText([
    "—",
    "—",
    "—",
  ]);
  await expect(page.getByTestId("skeleton-floor-source")).toContainText(
    "Latest saved calibration",
  );
  await page.getByRole("button", { name: "Previous frame" }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.screenshot({
    path: testInfo.outputPath("keypoints-calibrated-mobile.png"),
    fullPage: true,
  });
});

test("embedded floor calibration wins over newer references for videos, photos and local imports", async ({
  page,
}) => {
  const state = await mockPDSE(page);
  state.floorReferences = [floorReference];
  const embedded = {
    ...floorReference,
    id: "inference-floor",
    result: {
      ...floorReference.result,
      created: 50,
      plane: {
        ...floorReference.result.plane,
        n: [0, -1, 0],
        p: [0, 1300, 2000],
        d: 1300,
      },
    },
  };
  const data = { ...floorKeypoints, floor_calibration: embedded };
  state.results[jsonPath + "reference.json"] = data;
  const photo = resource("calibrated-photo", "calibrated-photo.json");
  state.items.push({ ...photo, input_type: "rgbd_photo" });
  state.results[photo.path] = {
    ...data,
    input_type: "rgbd_photo",
    frames: [data.frames[0]],
  };
  await page.goto("/keypoints-display");
  const coordinates = page.locator(".coordinate-list strong");
  const calibration = page
    .locator(".inspector-section")
    .filter({ has: page.getByTestId("skeleton-floor-source") });
  await expect(page.getByTestId("skeleton-floor-source")).toContainText(
    "Calibration saved in result",
  );
  await expect(calibration.locator("p, details")).toHaveCount(1);
  await expect(calibration).toContainText("camera-test");
  await expect(coordinates).toHaveText(["100.0", "100.0", "700.0"]);
  await expect(page.getByTestId("skeleton-coordinate-frame")).toContainText(
    "1300.0 mm",
  );
  state.floorReferences = [
    { ...floorReference, result: { ...floorReference.result, created: 300 } },
  ];
  await page.getByRole("button", { name: "Refresh resources" }).click();
  await expect(coordinates).toHaveText(["100.0", "100.0", "700.0"]);
  await page.getByRole("switch", { name: "Photo results" }).click();
  await expect(page.getByTestId("skeleton-floor-source")).toContainText(
    "Calibration saved in result",
  );
  await expect(calibration.locator("p, details")).toHaveCount(1);
  await expect(coordinates).toHaveText(["100.0", "100.0", "700.0"]);
  await expect(page.getByRole("slider")).toHaveCount(0);
  await page.getByLabel("Open keypoint JSON files").setInputFiles({
    name: "calibrated-local.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(data)),
  });
  await expect(
    page.getByRole("switch", { name: "Photo results" }),
  ).toHaveAttribute("aria-checked", "false");
  await expect(page.getByTestId("skeleton-coordinate-frame")).toContainText(
    "1300.0 mm",
  );
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export result JSON ↓" }).click();
  expect(
    JSON.parse(readFileSync((await (await downloading).path())!, "utf8")),
  ).toEqual(data);
  await page.route("**/api/v1/calibrations?**", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: '{"detail":"unavailable"}',
      headers: { "access-control-allow-origin": "*" },
    }),
  );
  await page.getByRole("button", { name: "Refresh resources" }).click();
  await expect(coordinates).toHaveText(["100.0", "100.0", "700.0"]);
  await expect(page.getByTestId("skeleton-floor-source")).toContainText(
    "Calibration saved in result",
  );
});

test("refresh reloads keypoints replaced at the same path", async ({
  page,
}) => {
  const state = await mockPDSE(page);
  await page.goto("/keypoints-display");
  const timeline = page.getByRole("slider", { name: "Frame timeline" });
  await expect(timeline).toHaveAttribute(
    "max",
    String(reference.frames.length - 1),
  );
  state.results[jsonPath + "reference.json"] = floorKeypoints;
  await page.getByRole("button", { name: "Refresh resources" }).click();
  await expect(timeline).toHaveAttribute("max", "1");
});

test("uncalibrated files keep camera coordinates until a saved reference becomes available", async ({
  page,
}) => {
  const state = await mockPDSE(page);
  state.results[jsonPath + "reference.json"] = floorKeypoints;
  await page.goto("/keypoints-display");
  await expect(page.getByTestId("skeleton-floor-source")).toHaveText(
    "No saved floor calibration.",
  );
  await expect(page.locator(".coordinate-list strong")).toHaveText([
    "100.0",
    "100.0",
    "700.0",
  ]);
  state.floorReferences = [floorReference];
  await page.getByRole("button", { name: "Refresh resources" }).click();
  await expect(page.locator(".coordinate-list strong")).toHaveText([
    "100.0",
    "500.0",
    "500.0",
  ]);
  state.floorReferences = [];
  await pushJobEvent(page, "jobs-finished", {});
  await expect(page.locator(".coordinate-list strong")).toHaveText([
    "100.0",
    "100.0",
    "700.0",
  ]);
  await expect(page.getByTestId("skeleton-coordinate-frame")).toContainText(
    "camera Y = 1200",
  );
});

test("tasks query once on entry and completion; idle and progress do not poll", async ({
  page,
}) => {
  const state = await mockPDSE(page);
  await page.goto("/offline");
  await expect(
    page.getByRole("combobox", { name: "RGBD recording", exact: true }),
  ).toHaveValue(videoPath + "rgbd.mkv");
  await expect.poll(() => state.jobReads).toBe(1);
  expect(state.resourceReads).toBe(1);
  expect(
    await page.evaluate(
      () => (window as unknown as { pdseTestStreams: number }).pdseTestStreams,
    ),
  ).toBe(1);
  await page.waitForTimeout(1200);
  expect(state.jobReads).toBe(1);
  expect(state.resourceReads).toBe(1);
  await page.getByRole("button", { name: "Generate keypoints" }).click();
  await expect(
    page.getByRole("button", { name: "Cancel inference" }),
  ).toBeVisible();
  Object.assign(state.jobs[0], { captures_read: 30, elapsed_seconds: 2 });
  await pushJobEvent(page, "job-update", state.jobs[0]);
  await expect(page.getByText(/30 captures processed/)).toBeVisible();
  await page.waitForTimeout(1200);
  expect(state.jobReads).toBe(1);
  expect(state.resourceReads).toBe(1);
  state.jobs[0].status = "completed";
  await pushJobEvent(page, "jobs-finished", 1);
  await expect(page.getByText("COMPLETED", { exact: true })).toBeVisible();
  await expect.poll(() => state.resourceReads).toBe(2);
  expect(state.jobReads).toBe(2);
  await pushJobEvent(page, "job-update", {
    ...state.jobs[0],
    status: "running",
  });
  await expect(page.getByText("COMPLETED", { exact: true })).toBeVisible();
  await page.waitForTimeout(1200);
  expect(state.jobReads).toBe(2);
  expect(state.resourceReads).toBe(2);
  await pushJobEvent(page, "open", null);
  await expect.poll(() => state.jobReads).toBe(3);
  await expect.poll(() => state.resourceReads).toBe(3);
});

test("a completed background task refreshes resources on the display page", async ({
  page,
}) => {
  const state = await mockPDSE(page);
  await page.goto("/keypoints-display");
  await expect(page.getByRole("slider")).toBeVisible();
  expect(state.resourceReads).toBe(1);
  state.items.push(resource("new-result", "new-keypoints.json"));
  await pushJobEvent(page, "jobs-finished", 1);
  await expect(
    page.getByRole("button", { name: /^03 new-keypoints.json/ }),
  ).toBeVisible();
  expect(state.resourceReads).toBe(2);
  expect(state.jobReads).toBe(0);
  expect(
    await page.evaluate(
      () => (window as unknown as { pdseTestStreams: number }).pdseTestStreams,
    ),
  ).toBe(1);
});
test("a slow initial query cannot erase a task started after that query", async ({
  page,
}) => {
  const state = await mockPDSE(page);
  let release!: () => void;
  state.jobReadGate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.goto("/offline");
  await expect(
    page.getByRole("combobox", { name: "RGBD recording", exact: true }),
  ).toHaveValue(videoPath + "rgbd.mkv");
  await expect.poll(() => state.jobReads).toBe(1);
  await page.getByRole("button", { name: "Generate keypoints" }).click();
  await expect(
    page.getByRole("button", { name: "Cancel inference" }),
  ).toBeVisible();
  const received = page.waitForResponse(
    (response) => new URL(response.url()).pathname === "/api/v1/jobs",
  );
  state.jobReadGate = null;
  release();
  await received;
  await expect(
    page.getByRole("button", { name: "Cancel inference" }),
  ).toBeVisible();
  expect(state.jobReads).toBe(1);
});
test("default directory lists skeletons and playback remains synchronized", async ({
  page,
}, testInfo) => {
  await mockPDSE(page);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page).toHaveURL(/keypoints-display/);
  await expect(
    page.getByRole("heading", { name: "Keypoints display." }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /reference.json/ }).first(),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /project-keypoints.json/ }).first(),
  ).toBeVisible();
  const slider = page.getByRole("slider", { name: "Frame timeline" });
  await expect(slider).toBeVisible();
  await page.getByRole("button", { name: "Next frame" }).click();
  await expect(slider).toHaveValue("1");
  await page.getByRole("button", { name: "Play recording" }).click();
  await page.waitForTimeout(1100);
  await page.getByRole("button", { name: "Pause playback" }).click();
  expect(Number(await slider.inputValue())).toBeGreaterThan(1);
  await slider.fill("200");
  await expect(
    page.getByText("No body detected", { exact: true }),
  ).toBeVisible();
  await slider.fill("20");
  await page.getByLabel("Camera view").selectOption("side");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "PNG ↓" }).click();
  expect((await download).suggestedFilename()).toBe("pdse-skeleton.png");
  await page
    .getByRole("button", { name: /^02 project-keypoints.json/ })
    .click();
  await expect(slider).toHaveValue("20");
  await expect(page.getByText("NONE · 0", { exact: true })).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("keypoints-desktop.png"),
    fullPage: true,
  });
  await slider.fill("264");
  await page.getByLabel("Playback speed").selectOption("2");
  await page.getByRole("button", { name: "Play recording" }).click();
  await expect(slider).toHaveValue("0");
  await expect(
    page.getByRole("button", { name: "Play recording" }),
  ).toBeVisible();
  await expect(page.locator(".timeline-header")).toContainText("0.00");
  const heading = await page
    .getByRole("heading", { name: "Keypoints display." })
    .boundingBox();
  const subtitle = await page
    .getByText("Inspect skeleton results from your resource directory.")
    .boundingBox();
  expect(Math.abs(heading!.y - subtitle!.y)).toBeLessThan(10);
  expect(errors).toEqual([]);
});
test("keypoint file lists scroll without moving the export button in either mode", async ({
  page,
}) => {
  const state = await mockPDSE(page);
  const photo = {
    ...resource("standing", "standing.json"),
    input_type: "rgbd_photo",
  };
  state.items.push(photo);
  state.results[photo.path] = photoResult;
  await page.goto("/keypoints-display");
  const list = page.getByLabel("Loaded results");
  const button = page.getByRole("button", { name: "Export result JSON ↓" });
  for (const kind of ["rgbd_recording", "rgbd_photo"]) {
    if (kind === "rgbd_photo")
      await page.getByRole("switch", { name: "Photo results" }).click();
    await expect(button).toBeVisible();
    const height = await list.evaluate((el) => el.clientHeight);
    expect(height).toBeGreaterThan(kind === "rgbd_photo" ? 320 : 220);
    const gap = await button.evaluate((el) => {
      const panel = el.closest(".source-panel")!;
      return (
        panel.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom
      );
    });
    expect(gap).toBeCloseTo(16, 0);
    const before = await button.boundingBox();
    for (let i = 0; i < 12; i++) {
      const id = kind + i;
      state.items.push({ ...resource(id, id + ".json"), input_type: kind });
    }
    await page.getByRole("button", { name: "Refresh resources" }).click();
    await expect(list).toContainText(kind + "11.json");
    await expect(page.getByText("Loading resource directory…")).toHaveCount(0);
    expect(await list.evaluate((el) => el.clientHeight)).toBe(height);
    expect(await list.evaluate((el) => el.scrollHeight)).toBeGreaterThan(
      height,
    );
    await list.evaluate((el) => (el.scrollTop = el.scrollHeight));
    expect(await button.boundingBox()).toEqual(before);
  }
});

test("display separates video and photo JSON, refreshes from the heading and inspects static results", async ({
  page,
}, testInfo) => {
  const state = await mockPDSE(page);
  const photo = {
      ...resource("photo-json", "standing-keypoints.json"),
      frames: 1,
      input_type: "rgbd_photo",
    },
    empty = {
      ...resource("empty-photo-json", "empty-keypoints.json"),
      frames: 1,
      input_type: "rgbd_photo",
    },
    shortVideo = {
      ...resource("short-video-json", "one-frame-video.json"),
      frames: 1,
    };
  state.items.push(photo, empty, shortVideo);
  state.results[photo.path] = photoResult;
  state.results[empty.path] = emptyPhotoResult;
  state.results[shortVideo.path] = {
    ...reference,
    input_type: "rgbd_recording",
    frames: [reference.frames[0]],
  };
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/keypoints-display");
  const toggle = page.getByRole("switch", { name: "Photo results" }),
    list = page.getByLabel("Loaded results"),
    timeline = page.getByRole("slider", { name: "Frame timeline" });
  await expect(timeline).toBeVisible();
  await expect(page.locator(".source-panel")).toContainText(
    "RECORDING SUMMARY",
  );
  await expect(page.locator(".inspector")).toContainText("CURRENT CAPTURE");
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await expect(list).toContainText("one-frame-video.json");
  await expect(list).not.toContainText("standing-keypoints.json");
  await expect(
    page.getByRole("link", {
      name: /Manage resources|Manage sources|Hidden items & file deletion/,
    }),
  ).toHaveCount(0);
  const reads = state.resourceReads;
  await page
    .locator(".workspace-heading")
    .getByRole("button", { name: "Refresh resources" })
    .click();
  await expect.poll(() => state.resourceReads).toBe(reads + 1);
  await timeline.fill("20");
  await page.getByRole("button", { name: "Play recording" }).click();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText("CURRENT PHOTO", { exact: true })).toBeVisible();
  await expect(page.getByText("STATIC PHOTO", { exact: false })).toBeVisible();
  const sourceHeader = await page
      .locator(".source-panel .panel-heading")
      .boundingBox(),
    sceneHeader = await page.locator(".scene-toolbar").boundingBox();
  expect(Math.abs(sourceHeader!.height - sceneHeader!.height)).toBeLessThan(2);
  await expect(list).toContainText("standing-keypoints.json");
  await expect(list).not.toContainText("one-frame-video.json");
  await expect(timeline).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /Play recording|Next frame/ }),
  ).toHaveCount(0);
  await expect(page.getByText("Duration", { exact: true })).toHaveCount(0);
  await expect(page.getByText("PHOTO SUMMARY", { exact: true })).toHaveCount(0);
  await expect(page.locator(".source-panel .summary-list")).toHaveCount(0);
  await expect(page.locator(".inspector .metadata-list dt")).toHaveText([
    "Status",
    "Frame ID",
    "Timestamp / µs",
    "Bodies",
  ]);
  await expect(page.locator(".inspector .metadata-list dd")).toHaveText([
    "partial",
    String(photoResult.frames[0].frame_id),
    String(photoResult.frames[0].timestamp_usec),
    String(photoResult.frames[0].bodies.length),
  ]);
  await expect(page.getByText("NONE · 0", { exact: true })).toBeVisible();
  await expect(page.locator(".coordinate-list strong").first()).toHaveText(
    photoResult.frames[0].bodies[0].joint_positions[0][0].toFixed(1),
  );
  await page.getByLabel("Camera view").selectOption("side");
  const downloaded = page.waitForEvent("download");
  await page.getByRole("button", { name: "PNG ↓" }).click();
  expect((await downloaded).suggestedFilename()).toBe("pdse-skeleton.png");
  await page.screenshot({
    path: testInfo.outputPath("photo-display-desktop.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: /^02 empty-keypoints.json/ }).click();
  await expect(
    page.getByText("No body detected", { exact: true }),
  ).toBeVisible();
  await expect(page.locator(".coordinate-list strong")).toHaveText([
    "—",
    "—",
    "—",
  ]);
  await expect(
    page.getByText("UNKNOWN", { exact: true }).first(),
  ).toBeVisible();
  await toggle.click();
  await expect(timeline).toHaveValue("0");
  await expect(
    page.getByRole("button", { name: "Play recording" }),
  ).toBeVisible();
  await toggle.click();
  await expect(
    page.getByRole("button", { name: /^02 empty-keypoints.json/ }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await expect(toggle).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("photo-display-mobile.png"),
    fullPage: true,
  });
  expect(errors).toEqual([]);
});
test("video and photo use identical camera framing and preserve view through file switches", async ({
  page,
}, testInfo) => {
  const state = await mockPDSE(page);
  const initial = photoResult.frames[0];
  const displaced = {
    ...initial,
    frame_id: initial.frame_id + 1,
    timestamp_usec: initial.timestamp_usec + 1000000,
    bodies: initial.bodies.map((body: { joint_positions: number[][] }) => ({
      ...body,
      joint_positions: body.joint_positions.map(([x, y, z]: number[]) => [
        x + 250,
        y,
        z,
      ]),
    })),
  };
  state.results[jsonPath + "reference.json"] = {
    ...photoResult,
    input_type: "rgbd_recording",
    frames: [initial, displaced],
  };
  const photo = {
      ...resource("matching-photo", "matching-photo.json"),
      frames: 1,
      input_type: "rgbd_photo",
    },
    distant = resource("distant-video", "distant-video.json");
  state.items.push(photo, distant);
  state.results[photo.path] = photoResult;
  state.results[distant.path] = {
    ...photoResult,
    input_type: "rgbd_recording",
    frames: [
      {
        ...initial,
        bodies: initial.bodies.map((body: { joint_positions: number[][] }) => ({
          ...body,
          joint_positions: body.joint_positions.map(([x, y, z]: number[]) => [
            x + 10000,
            y,
            z + 10000,
          ]),
        })),
      },
    ],
  };
  await page.goto("/keypoints-display");
  const canvas = page.getByRole("img", { name: /^3D body keypoints/ }),
    timeline = page.getByRole("slider", { name: "Frame timeline" });
  await expect(timeline).toBeVisible();
  const controlsBox = await page
      .getByRole("region", { name: "Playback controls" })
      .boundingBox(),
    viewerBox = await page.locator(".viewer-column").boundingBox();
  expect(
    Math.abs(
      controlsBox!.y + controlsBox!.height - viewerBox!.y - viewerBox!.height,
    ),
  ).toBeLessThan(1);
  const legendBox = await page.locator(".scene-legend").boundingBox();
  expect(
    Math.abs(legendBox!.y + legendBox!.height - controlsBox!.y),
  ).toBeLessThan(1);
  const videoCanvasBox = await canvas.boundingBox();
  expect(
    Math.abs(videoCanvasBox!.y + videoCanvasBox!.height - legendBox!.y),
  ).toBeLessThan(1);
  await expect(
    page.getByRole("button", { name: "Load reference example" }),
  ).toHaveCount(0);
  await expect(
    page.getByText("Grid: 250 mm · camera Y = 1200 mm", { exact: true }),
  ).toBeVisible();
  // Compare skeleton geometry without grid strokes crossing the canvas boundary:
  // clipping those strokes changes antialiasing as the video/photo surface grows.
  await page
    .getByRole("checkbox", { name: "Reference grid", exact: true })
    .uncheck();
  const snapshot = async () => {
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    // Compare the fixed scene area, excluding the orientation widget that
    // follows the independently expanding bottom-right canvas boundary.
    return canvas.evaluate((node) => {
      const source = node as HTMLCanvasElement,
        crop = document.createElement("canvas"),
        ratio = window.devicePixelRatio || 1;
      crop.width = source.width - 140 * ratio;
      crop.height = Math.round(
        parseFloat(getComputedStyle(source.parentElement!).minHeight) * ratio,
      );
      crop.getContext("2d")!.drawImage(source, 0, 0);
      return crop.toDataURL();
    });
  };
  const original = await snapshot(),
    size = await canvas.boundingBox();
  const expectScene = async (expected: string) => {
    await expect
      .poll(async () => {
        const actual = await snapshot();
        return page.evaluate(
          async ([a, b]) => {
            const pixels = async (source: string) => {
              const image = new Image();
              image.src = source;
              await image.decode();
              const surface = document.createElement("canvas");
              surface.width = image.width;
              surface.height = image.height;
              const context = surface.getContext("2d")!;
              context.drawImage(image, 0, 0);
              return context.getImageData(0, 0, image.width, image.height);
            };
            const [left, right] = await Promise.all([pixels(a), pixels(b)]);
            if (left.width !== right.width || left.height !== right.height)
              return 255;
            let maximum = 0;
            for (let i = 0; i < left.data.length; i++)
              maximum = Math.max(
                maximum,
                Math.abs(left.data[i] - right.data[i]),
              );
            return maximum;
          },
          [actual, expected],
        );
        // Canvas clipping can slightly change grid antialiasing when the surface grows.
      })
      .toBeLessThanOrEqual(5);
  };
  await page.getByRole("button", { name: /^03 distant-video.json/ }).click();
  await expect(
    page.getByRole("button", { name: /^03 distant-video.json/ }),
  ).toHaveAttribute("aria-pressed", "true");
  expect((await snapshot()) === original).toBe(false);
  await page.getByRole("button", { name: /^01 reference.json/ }).click();
  await expectScene(original);
  await page.getByRole("button", { name: "Next frame" }).click();
  await expect(timeline).toHaveValue("1");
  await expect(page.locator(".coordinate-list strong").first()).toHaveText(
    (initial.bodies[0].joint_positions[0][0] + 250).toFixed(1),
  );
  expect((await snapshot()) === original).toBe(false);
  await timeline.fill("0");
  await page.getByLabel("Camera view").selectOption("side");
  await canvas.hover();
  await page.mouse.wheel(0, -150);
  const adjusted = await snapshot();
  await page.getByRole("switch", { name: "Photo results" }).click();
  await expect(page.getByText("CURRENT PHOTO", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Camera view")).toHaveValue("side");
  const photoSize = await canvas.boundingBox();
  expect(photoSize!.width).toBe(size!.width);
  const photoLegend = await page.locator(".scene-legend").boundingBox(),
    photoColumn = await page.locator(".viewer-column").boundingBox();
  expect(
    Math.abs(photoSize!.y + photoSize!.height - photoLegend!.y),
  ).toBeLessThan(1);
  expect(
    Math.abs(
      photoLegend!.y +
        photoLegend!.height -
        photoColumn!.y -
        photoColumn!.height,
    ),
  ).toBeLessThan(1);
  await expectScene(adjusted);
  await page.getByRole("button", { name: "Reset view" }).click();
  await expect(page.getByLabel("Camera view")).toHaveValue("orbit");
  await expectScene(original);
  await page.screenshot({
    path: testInfo.outputPath("fixed-camera-photo.png"),
    fullPage: true,
  });
  await page.getByRole("switch", { name: "Photo results" }).click();
  await expect(timeline).toBeVisible();
  await expectScene(original);
  await page.screenshot({
    path: testInfo.outputPath("fixed-camera-video.png"),
    fullPage: true,
  });
});
test("a late reference is added without replacing the newer selection", async ({
  page,
}) => {
  await mockPDSE(page);
  await page.goto("/keypoints-display");
  await expect(page.getByRole("slider")).toBeVisible();
  const gate = Promise.withResolvers<void>();
  await page.route(
    "**/resources/inspect?*",
    async (route) => {
      await gate.promise;
      await route.fallback();
    },
    { times: 1 },
  );
  const inspecting = page.waitForRequest("**/resources/inspect?*");
  await page.getByText("Add JSON", { exact: true }).click();
  await page.getByLabel("Backend file path").fill("/workspace/external.json");
  await page.getByRole("button", { name: "Add reference" }).click();
  await inspecting;
  const chosen = page.getByRole("button", { name: /^02 project-keypoints/ });
  await chosen.click();
  await expect(chosen).toHaveAttribute("aria-pressed", "true");
  gate.resolve();
  await expect(page.getByText("external.json", { exact: true })).toBeVisible();
  await expect(page.getByText("Opening result…")).toHaveCount(0);
  await expect(chosen).toHaveAttribute("aria-pressed", "true");
});

test("an invalid local import supersedes a pending file read and clears its loading state", async ({
  page,
}) => {
  await mockPDSE(page);
  await page.goto("/keypoints-display");
  await expect(page.getByRole("slider")).toBeVisible();
  const gate = Promise.withResolvers<void>();
  await page.route(
    "**/resources/file?*",
    async (route) => {
      await gate.promise;
      await route.fallback();
    },
    { times: 1 },
  );
  const reading = page.waitForRequest("**/resources/file?*");
  await page.getByRole("button", { name: /^02 project-keypoints/ }).click();
  const pending = await reading;
  await expect(page.getByText("Opening result…")).toBeVisible();
  await page.getByLabel("Open keypoint JSON files").setInputFiles({
    name: "invalid.json",
    mimeType: "application/json",
    buffer: Buffer.from("{}"),
  });
  await expect(page.locator(".error-banner")).toContainText("invalid.json");
  gate.resolve();
  expect(await pending.response()).toBeNull();
  await expect(page.getByText("Opening result…")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /^01 reference.json/ }),
  ).toHaveAttribute("aria-pressed", "true");
});

test("a manual refresh supersedes a delayed job-event resource snapshot", async ({
  page,
}) => {
  const state = await mockPDSE(page);
  await page.goto("/resources");
  await expect(
    page.getByRole("heading", { name: "reference.json" }),
  ).toBeVisible();
  const gate = Promise.withResolvers<void>();
  const snapshot = {
    directory: "/workspace/3D-PDSE/outputs",
    items: [...state.items],
  };
  await page.route(
    "**/api/v1/resources?*",
    async (route) => {
      await gate.promise;
      await route.fulfill({ json: snapshot });
    },
    { times: 1 },
  );
  const pending = page.waitForRequest("**/api/v1/resources?*");
  await pushJobEvent(page, "jobs-finished", 1);
  const older = await pending;
  state.items.push(resource("new", "just-uploaded.json"));
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  const added = page.getByRole("heading", { name: "just-uploaded.json" });
  await expect(added).toBeVisible();
  gate.resolve();
  expect(await older.response()).toBeNull();
  await expect(added).toBeVisible();
});

test("local imports and backend references select photo mode from JSON metadata", async ({
  page,
}) => {
  const state = await mockPDSE(page);
  await page.goto("/keypoints-display");
  await expect(page.getByRole("slider")).toBeVisible();
  await page.getByText("Add JSON", { exact: true }).click();
  await page.getByLabel("Open keypoint JSON files").setInputFiles({
    name: "local-photo.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(photoResult)),
  });
  await expect(
    page.getByRole("switch", { name: "Photo results" }),
  ).toHaveAttribute("aria-checked", "true");
  await expect(
    page.getByRole("button", { name: /^L local-photo.json/ }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("slider")).toHaveCount(0);
  const external = {
    ...resource("external-photo-json", "external-photo.json"),
    path: "/workspace/reference/external-photo.json",
    input_type: "rgbd_photo",
    frames: 1,
  };
  state.items.push(external);
  state.results[external.path] = emptyPhotoResult;
  await page.getByLabel("Backend file path").fill(external.path);
  await page
    .getByRole("button", { name: "Add reference", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: /01 external-photo.json/ }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByText("No body detected", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("Open keypoint JSON files").setInputFiles({
    name: "invalid-photo.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({ ...project, input_type: "rgbd_photo" }),
    ),
  });
  await expect(page.locator(".error-banner")).toContainText(
    "exactly one frame",
  );
  await expect(
    page.getByText("No body detected", { exact: true }),
  ).toBeVisible();
});
test("references and hiding persist only in browser; file deletion sends an explicit request", async ({
  page,
}) => {
  const state = await mockPDSE(page);
  await page.goto("/keypoints-display");
  await expect(page.getByRole("slider")).toBeVisible();
  await page
    .getByRole("button", {
      name: "Remove project-keypoints.json from list",
      exact: true,
    })
    .click();
  await page.reload();
  await expect(
    page.getByRole("button", { name: /^02 project-keypoints.json/ }),
  ).toHaveCount(0);
  expect(state.deleted).toEqual([]);
  await page.getByText("Add JSON", { exact: true }).click();
  await page
    .getByLabel("Backend file path")
    .fill("/workspace/reference/external.json");
  await page
    .getByRole("button", { name: "Add reference", exact: true })
    .click();
  await expect(page.getByText("NONE · 0", { exact: true })).toBeVisible();
  expect(
    await page.evaluate(() =>
      Object.entries(localStorage).some(
        ([key, value]) =>
          key.startsWith("pdse.library.v1") && value.includes("external.json"),
      ),
    ),
  ).toBe(true);
  await page.goto("/resources");
  await page.getByLabel("Show removed items").check();
  const card = page.locator(".resource-card").filter({
    has: page.getByRole("heading", {
      name: "project-keypoints.json",
      exact: true,
    }),
  });
  await card.getByRole("button", { name: "Delete file", exact: true }).click();
  expect(state.deleted).toEqual([]);
  await page
    .getByRole("button", { name: "Confirm file deletion", exact: true })
    .click();
  await expect(card).toHaveCount(0);
  expect(state.deleted).toEqual([jsonPath + "project-keypoints.json"]);
});
test("local JSON import, malformed input and settings defaults", async ({
  page,
}) => {
  await mockPDSE(page);
  await page.goto("/keypoints-display");
  await expect(page.getByRole("slider")).toBeVisible();
  await page.getByText("Add JSON", { exact: true }).click();
  await page.getByLabel("Open keypoint JSON files").setInputFiles({
    name: "local.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)),
  });
  await expect(
    page.getByRole("button", { name: /L local.json/ }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Open keypoint JSON files").setInputFiles({
    name: "bad.json",
    mimeType: "application/json",
    buffer: Buffer.from("{}"),
  });
  await expect(page.locator(".error-banner")).toContainText(
    "Invalid joint_names",
  );
  await page.goto("/settings");
  await expect(page.getByLabel("Capture limit", { exact: true })).toHaveValue(
    "",
  );
  await expect(
    page.getByLabel("Capture limit", { exact: true }),
  ).toHaveAttribute("placeholder", "0 means the full recording.");
  await page
    .getByLabel("Default resource directory", { exact: false })
    .fill("outputs/custom");
  await page.getByLabel("Show reference grid", { exact: true }).uncheck();
  await page.getByRole("button", { name: "Save preferences" }).click();
  await expect(page.getByRole("status")).toContainText("saved");
  await page.reload();
  await expect(
    page.getByLabel("Default resource directory", { exact: false }),
  ).toHaveValue("outputs/custom");
  await expect(
    page.getByLabel("Show reference grid", { exact: true }),
  ).not.toBeChecked();
});
test("RGBD upload, inference cancellation, recording and stop/save call backend", async ({
  page,
}) => {
  const state = await mockPDSE(page);
  await page.goto("/offline");
  await page.getByLabel("Upload RGBD MKV").setInputFiles({
    name: "uploaded.mkv",
    mimeType: "video/x-matroska",
    buffer: Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0]),
  });
  await expect(
    page.getByRole("combobox", { name: "RGBD recording", exact: true }),
  ).toHaveValue(videoPath + "uploaded.mkv");
  await page.getByLabel("Capture limit", { exact: true }).fill("5");
  await page.getByRole("button", { name: "Generate keypoints" }).click();
  await expect(
    page.getByRole("button", { name: "Cancel inference" }),
  ).toBeVisible();
  expect(state.jobRequests[0].body).toMatchObject({
    path: videoPath + "uploaded.mkv",
    device: "cuda",
    max_frames: 5,
  });
  await page.getByRole("button", { name: "Cancel inference" }).click();
  await expect(page.getByText("CANCELLED", { exact: true })).toBeVisible();
  await page.goto("/recording");
  await page.getByRole("button", { name: "Start recording" }).click();
  await expect(
    page.getByRole("button", { name: "Stop & save recording" }),
  ).toBeVisible();
  expect(state.jobRequests[1].body).toMatchObject({
    duration: 20,
    depth: "NFOV_UNBINNED",
    fps: 15,
  });
  await page.getByRole("button", { name: "Stop & save recording" }).click();
  await expect(page.getByText("COMPLETED", { exact: true })).toBeVisible();
});
test("photo switch preserves layout and submits interval and count, then holds the final preview for ten seconds", async ({
  page,
}, testInfo) => {
  const state = await mockPDSE(page);
  await page.clock.install();
  await page.goto("/recording");
  const preview = page.getByRole("region", { name: "Camera preview" });
  const before = await preview.boundingBox();
  await page.getByRole("switch", { name: "Photo mode" }).click();
  await expect(page.getByRole("switch", { name: "Photo mode" })).toBeChecked();
  await expect(
    page.getByRole("spinbutton", { name: "Capture interval / seconds" }),
  ).toHaveValue("0");
  await expect(page.getByRole("combobox", { name: /^Frame rate/ })).toHaveCount(
    0,
  );
  await page
    .getByRole("spinbutton", { name: "Capture interval / seconds" })
    .fill("3");
  await expect(
    page.getByRole("spinbutton", { name: "Photo count" }),
  ).toHaveValue("1");
  await page.getByRole("spinbutton", { name: "Photo count" }).fill("3");
  await page
    .getByRole("combobox", { name: /^Color resolution/ })
    .selectOption("1080p");
  await page
    .getByRole("combobox", { name: /^Depth mode/ })
    .selectOption("WFOV_UNBINNED");
  const after = await preview.boundingBox();
  expect(after!.x).toBeCloseTo(before!.x, 0);
  expect(after!.width).toBeCloseTo(before!.width, 0);
  await page.getByRole("button", { name: "Take photo", exact: true }).click();
  await expect(page.getByRole("button", { name: "Stop photos" })).toBeVisible();
  expect(state.jobRequests[0]).toMatchObject({
    route: "/api/v1/jobs/photo",
    body: { delay: 3, count: 3, color: "1080p", depth: "WFOV_UNBINNED" },
  });
  Object.assign(state.jobs[0], {
    status: "completed",
    captures_read: 3,
    preview_until: await page.evaluate(() => Date.now() / 1000 + 10),
  });
  for (let index = 1; index <= 3; index++)
    state.items.push(
      resource(
        `captured-${index}`,
        `captured-photo_${String(index).padStart(4, "0")}`,
        "photo",
      ),
    );
  await pushJobEvent(page, "jobs-finished", 1);
  await expect(
    page.getByRole("img", { name: "Captured RGBD photo preview" }),
  ).toBeVisible();
  await expect(page.getByText(/3\/3 photos captured/)).toBeVisible();
  const requests = state.previewCount;
  await page.clock.fastForward(5000);
  await expect(
    page.getByRole("img", { name: "Captured RGBD photo preview" }),
  ).toBeVisible();
  expect(state.previewCount).toBe(requests);
  await page.screenshot({
    path: testInfo.outputPath("photo-recording.png"),
    fullPage: true,
  });
  await page.clock.fastForward(5100);
  await expect(
    page.getByRole("img", { name: "Captured RGBD photo preview" }),
  ).toHaveCount(0);
  await expect(page.getByText("Photo preview finished.")).toBeVisible();
  expect(state.previewCount).toBe(requests);
  await page.getByRole("switch", { name: "Photo mode" }).click();
  await expect(
    page.getByRole("combobox", { name: /^Color resolution/ }),
  ).toHaveValue("1080p");
  await expect(
    page.getByRole("button", { name: "Start recording", exact: true }),
  ).toBeEnabled();
});

test("offline uses one file row, uploads complete photo folders and keeps both columns equal", async ({
  page,
}, testInfo) => {
  const state = await mockPDSE(page);
  await page.goto("/offline");
  await expect(
    page.getByRole("button", { name: "Refresh files" }),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: /^Input type/ })
    .selectOption("photo");
  await expect(
    page.getByRole("combobox", { name: "RGBD recording", exact: true }),
  ).toHaveValue(photoPath + "standing-photo");
  await expect(
    page.getByLabel("Capture limit", { exact: true }),
  ).toBeDisabled();
  await expect(page.getByRole("button", { name: "Add path" })).toHaveCount(0);
  await expect(page.locator('input[type="file"]')).toHaveCount(1);
  const typeColumn = await page
    .getByRole("combobox", { name: /^Input type/ })
    .boundingBox();
  const fileColumn = await page
    .getByRole("combobox", { name: "RGBD recording", exact: true })
    .boundingBox();
  expect(typeColumn!.width).toBeCloseTo(fileColumn!.width, 0);
  const invalid = photoDirectory("infrared.raw"),
    valid = photoDirectory();
  try {
    await page
      .getByLabel("Upload RGBD photo folder")
      .setInputFiles(invalid.path);
    await expect(page.locator(".error-banner")).toContainText("infrared.raw");
    expect(state.uploadCount).toBe(0);
    await page.getByLabel("Upload RGBD photo folder").setInputFiles(valid.path);
    await expect(
      page.getByRole("combobox", { name: "RGBD recording", exact: true }),
    ).toHaveValue(photoPath + "selected-photo");
  } finally {
    invalid.cleanup();
    valid.cleanup();
  }
  expect(state.uploads[0].filename).toBe("selected-photo.zip");
  expect(state.uploads[0].data.readUInt32LE(0)).toBe(0x04034b50);
  // Independently inspect this artifact with a standard ZIP reader during verification.
  writeFileSync(
    testInfo.outputPath("browser-photo.zip"),
    state.uploads[0].data,
  );
  await expect(
    page.getByRole("combobox", { name: "RGBD recording", exact: true }),
  ).toHaveValue(photoPath + "selected-photo");
  await page.screenshot({
    path: testInfo.outputPath("photo-inference.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "Generate keypoints" }).click();
  await expect(
    page.getByRole("button", { name: "Cancel inference" }),
  ).toBeVisible();
  expect(state.jobRequests[0].body).toMatchObject({
    path: photoPath + "selected-photo",
    max_frames: 1,
    device: "cuda",
  });
  await page.getByRole("button", { name: "Cancel inference" }).click();
  await page
    .getByRole("combobox", { name: /^Input type/ })
    .selectOption("video");
  await expect(
    page.getByRole("combobox", { name: "RGBD recording", exact: true }),
  ).toHaveValue(videoPath + "rgbd.mkv");
  await expect(page.getByLabel("Capture limit", { exact: true })).toBeEnabled();
  await expect(page.getByLabel("Upload RGBD MKV")).not.toHaveAttribute(
    "webkitdirectory",
  );
});

test("a cancelled resource upload can be retried with the same file", async ({
  page,
}) => {
  const state = await mockPDSE(page);
  await page.goto("/resources");
  await expect(
    page.getByRole("heading", { name: "reference.json" }),
  ).toBeVisible();
  const file = {
    name: "retry.json",
    mimeType: "application/json",
    buffer: Buffer.from("{}"),
  };
  const input = page.getByLabel("Upload file");
  const gate = Promise.withResolvers<void>();
  await page.route(
    "**/resources/upload?*",
    async (route) => {
      await gate.promise;
      await route.abort();
    },
    { times: 1 },
  );
  const started = page.waitForRequest("**/resources/upload?*");
  await input.setInputFiles(file);
  await started;
  await page.getByRole("button", { name: "Cancel upload" }).click();
  const alert = page.getByRole("main").getByRole("alert");
  await expect(alert).toContainText("Upload cancelled");
  gate.resolve();
  await input.setInputFiles(file);
  await expect(page.getByRole("heading", { name: file.name })).toBeVisible();
  await expect(alert).toHaveCount(0);
  expect(state.uploadCount).toBe(1);
});

test("photo resources expose Upload file and upload the selected folder as one resource", async ({
  page,
}) => {
  const state = await mockPDSE(page);
  await page.goto("/resources");
  await expect(
    page.getByRole("heading", { name: "reference.json", exact: true }),
  ).toBeVisible();
  await page.getByLabel("File type").selectOption("photo");
  await expect(page.getByLabel("Upload file")).toHaveAttribute(
    "webkitdirectory",
    "",
  );
  const directory = photoDirectory();
  try {
    await page.getByLabel("Upload file").setInputFiles(directory.path);
    await expect(
      page.getByRole("heading", { name: "selected-photo", exact: true }),
    ).toBeVisible();
  } finally {
    directory.cleanup();
  }
  expect(state.uploads).toHaveLength(1);
  expect(state.uploads[0].filename).toBe("selected-photo.zip");
  expect(state.items.find((item) => item.name === "selected-photo")?.kind).toBe(
    "photo",
  );
});

test("photo resources hide locally and delete the exact group after confirmation", async ({
  page,
}) => {
  const state = await mockPDSE(page);
  await page.goto("/resources");
  await expect(
    page.getByRole("heading", { name: "reference.json", exact: true }),
  ).toBeVisible();
  await page.getByLabel("File type").selectOption("photo");
  const card = page.locator(".resource-card").filter({
    has: page.getByRole("heading", { name: "standing-photo", exact: true }),
  });
  await expect(card).toBeVisible();
  await expect(card).toContainText("RGBD PHOTO");
  await card.getByRole("button", { name: "Remove from list" }).click();
  await expect(card).toHaveCount(0);
  expect(state.deleted).toEqual([]);
  await page.getByLabel("Show removed items").check();
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Delete photo" }).click();
  await expect(page.getByRole("dialog")).toContainText(
    "RGB, depth, IR and metadata",
  );
  expect(state.deleted).toEqual([]);
  await page.getByRole("button", { name: "Confirm file deletion" }).click();
  await expect(card).toHaveCount(0);
  expect(state.deleted).toEqual([photoPath + "standing-photo"]);
  expect(state.items.some((item) => item.kind === "video")).toBe(true);
});

function dualSession(
  kind: "video" | "photo",
  digit = kind === "video" ? "7" : "8",
) {
  const video = kind === "video";
  const key = digit.repeat(32);
  const filename = `standing_dual_1080p_NFOV_UNBINNED${video ? "_15fps" : ""}-${key.slice(0, 8)}`;
  return {
    ...resource(key.slice(0, 24), filename, kind),
    kind,
    camera_mode: "dual",
    session_id: key,
    serial_a: primary.serial_number,
    serial_b: secondary.serial_number,
    frames: video ? 150 : 3,
    complete: video,
    calibration_id: video ? calibrationId : null,
  } satisfies Resource;
}

for (const kind of ["video", "photo"] as const) {
  test(`dual ${kind} is one resource with a session ZIP, local restore and confirmed group deletion`, async ({
    page,
  }) => {
    const state = await mockPDSE(page);
    const session = dualSession(kind);
    state.items.unshift(session);
    await page.goto("/resources");
    await page.getByLabel("File type").selectOption(kind);
    const cards = page.getByRole("article");
    const card = cards.filter({
      has: page.getByRole("heading", { name: session.name, exact: true }),
    });
    await expect(cards).toHaveCount(2);
    await expect(card).toBeVisible();
    await expect(card).toContainText("DUAL");
    await expect(card).toContainText(session.path);
    await expect(card).toContainText(`${session.frames} pairs`);
    await expect(card).toContainText(session.serial_a);
    await expect(card).toContainText(session.serial_b);
    await expect(card).toContainText(
      session.calibration_id ?? "No matching calibration",
    );
    await expect(card.getByText("PARTIAL")).toHaveCount(
      session.complete ? 0 : 1,
    );

    await page.route(
      "**/api/v1/resources/file?*",
      (route) =>
        route.fulfill({
          contentType: "application/zip",
          headers: {
            "Content-Disposition": "attachment; filename=recording.zip",
          },
          body: Buffer.from("504b0506" + "00".repeat(18), "hex"), // Empty ZIP.
        }),
      { times: 1 },
    );
    const pending = page.waitForEvent("download");
    await card.getByRole("link", { name: "Download ZIP" }).click();
    const download = await pending;
    expect(new URL(download.url()).searchParams.get("path")).toBe(session.path);
    expect(download.suggestedFilename()).toBe("recording.zip");

    await card.getByRole("button", { name: "Remove from list" }).click();
    await expect(card).toHaveCount(0);
    const show = page.getByLabel("Show removed items");
    await show.check();
    await card.getByRole("button", { name: "Restore to list" }).click();
    await show.uncheck();
    await expect(card).toBeVisible();
    const remove = card.getByRole("button", {
      name: "Delete session",
      exact: true,
    });
    const dialog = page.getByRole("dialog");
    await remove.click();
    await expect(dialog).toContainText(session.path);
    await expect(dialog).toContainText(
      kind === "video" ? "both MKV files" : "all photo pairs",
    );
    await dialog.getByRole("button", { name: "Keep session" }).click();
    await expect(dialog).toHaveCount(0);
    expect(state.deleted).toEqual([]);
    await remove.click();
    await dialog
      .getByRole("button", { name: "Confirm session deletion" })
      .click();
    await expect(card).toHaveCount(0);
    await expect(cards).toHaveCount(1);
    expect(state.deleted).toEqual([session.path]);
  });
}

test("dual mask resources retain per-camera download and deletion controls", async ({
  page,
}) => {
  const state = await mockPDSE(page);
  for (const camera of ["a", "b"]) {
    const masks = {
      ...resource(camera, `test-masks-${camera}`, "masks"),
      camera_mode: "dual",
      camera,
    };
    state.items.push(masks);
  }
  await page.goto("/resources");
  await page.getByLabel("File type").selectOption("masks");
  for (const camera of ["A", "B"]) {
    const masks = page
      .getByRole("article")
      .filter({ hasText: `DUAL · ${camera}` });
    await expect(
      masks.getByRole("button", { name: "Delete masks" }),
    ).toBeVisible();
    await expect(
      masks.getByRole("link", { name: "Download", exact: true }),
    ).toBeVisible();
  }
});

test("dual sessions stay out of the single-camera surface analysis picker", async ({
  page,
}) => {
  const state = await mockPDSE(page);
  state.items.unshift(dualSession("video"), dualSession("photo"));
  await page.goto("/analysis");
  for (const kind of ["video", "photo"] as const) {
    await page.getByLabel("Input type").selectOption(kind);
    const label = `RGBD ${kind}`;
    const picker = page.getByRole("combobox", { name: label, exact: true });
    const single =
      kind === "video" ? videoPath + "rgbd.mkv" : photoPath + "standing-photo";
    await expect(picker).toHaveValue(single);
    await expect(picker.locator('option:not([value=""])')).toHaveCount(1);
  }
});

for (const kind of ["video", "photo"] as const) {
  test(`dual ${kind} inference submits one grouped path and uses pair counts`, async ({
    page,
  }) => {
    const state = await mockPDSE(page);
    const session = { ...dualSession(kind), calibration_id: calibrationId };
    const uncalibrated = {
      ...dualSession(kind, "9"),
      calibration_id: null,
    };
    state.items.unshift(session, uncalibrated);
    await page.goto("/offline");
    await page.getByLabel("Input type").selectOption(kind);
    const picker = page.getByRole("combobox", {
      name: "RGBD recording",
      exact: true,
    });
    await expect(picker).toHaveValue(session.path);
    await expect(picker.locator('option:not([value=""])')).toHaveCount(3);
    await expect(picker.locator("option:checked")).toHaveText(
      `DUAL · ${session.name}`,
    );
    const submit = page.getByRole("button", { name: "Generate keypoints" });
    await picker.selectOption(uncalibrated.path);
    await expect(submit).toBeDisabled();
    await expect(page.getByText(/No matching calibration/)).toBeVisible();
    await picker.selectOption(session.path);
    await expect(page.locator("form.settings-section > *")).toHaveCount(4);
    const limit = page.getByLabel("Capture limit");
    if (kind === "video") await limit.fill("7");
    else await expect(limit).toBeDisabled();
    await submit.click();
    await expect(
      page.getByRole("button", { name: "Cancel inference" }),
    ).toBeVisible();
    expect(state.jobRequests).toHaveLength(1);
    expect(state.jobRequests[0]).toMatchObject({
      route: "/api/v1/jobs/inference",
      body: { path: session.path, max_frames: kind === "video" ? 7 : 0 },
    });
    Object.assign(state.jobs[0], {
      status: "completed",
      camera_mode: "dual",
      captures_read: 2,
    });
    await pushJobEvent(page, "jobs-finished", 1);
    await expect(page.getByText(/2 pairs processed/)).toBeVisible();
  });

  test(`dual ${kind} results level the single viewer using camera A's embedded floor`, async ({
    page,
  }, testInfo) => {
    const state = await mockPDSE(page);
    const session = { ...dualSession(kind), calibration_id: calibrationId };
    const item = {
      ...resource("merged", "merged.json"),
      camera_mode: "dual",
      rig: {
        session_id: session.session_id,
        calibration_id: calibrationId,
        media_kind: kind,
        reference_camera: "a",
      },
      frames: 2,
    };
    state.items.unshift(session, item);
    const paired = {
      ...project,
      ...item,
      source_file: session.path,
      floor_calibration: { ...floorReference, id: calibrationId },
      calibration: { id: "a".repeat(64) },
      frames: [51, 54].map((frame_id, i) => ({
        ...photoResult.frames[0],
        frame_id,
        timestamp_usec: 5000 + i * 100000,
        pair_index: i + 1,
      })),
    };
    state.results[item.path] = paired;
    state.floorReferences.push({
      ...floorReference,
      result: {
        ...floorReference.result,
        plane: {
          ...floorReference.result.plane,
          n: [0, -1, 0],
          p: [0, 1300, 0],
          d: 1300,
        },
      },
    });
    await page.goto("/keypoints-display");
    if (kind === "photo")
      await page.getByRole("switch", { name: "Photo results" }).click();
    await expect(
      page.getByRole("button", {
        name:
          kind === "photo"
            ? /merged.json.*DUAL · Pair 1 · Frame 51/
            : /merged.json.*DUAL · 2 pairs/,
      }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByLabel("Camera view")).toHaveValue("orbit");
    await expect(page.locator(".viewer-column canvas")).toHaveCount(1);
    await expect(
      page.getByRole("region", { name: "RGB reference" }),
    ).toHaveCount(0);
    const floorSource = page.getByTestId("skeleton-floor-source");
    const grid = page.getByTestId("skeleton-coordinate-frame");
    const coordinates = page.locator(".coordinate-list strong");
    const [x, y, z] = photoResult.frames[0].bodies[0].joint_positions[0];
    await expect(floorSource).toContainText("Calibration saved in result");
    await expect(grid).toContainText("Floor Y = 1500.0 mm");
    await expect(coordinates).toHaveText(
      [x, 0.8 * y + 0.6 * z, -0.6 * y + 0.8 * z].map((v) => v.toFixed(1)),
    );
    await expect(
      page.getByRole("button", { name: "Play recording" }),
    ).toHaveCount(kind === "video" ? 1 : 0);
    await expect(page.locator(".metadata-list > div")).toHaveCount(4);
    if (kind === "photo") {
      await expect(page.locator(".timeline")).toHaveCount(0);
      await page
        .getByRole("button", { name: /merged.json.*Pair 2 · Frame 54/ })
        .click();
    } else {
      await page.getByRole("button", { name: "Next frame" }).click();
    }
    await expect(page.locator(".metadata-list")).toContainText("Frame ID54");
    await page.getByLabel("Camera view").selectOption("side");
    if (kind === "video") {
      for (const name of ["reference.json", "merged.json"]) {
        const button = page.locator(".source-item").filter({ hasText: name });
        await button.click();
        await expect(button).toHaveAttribute("aria-pressed", "true");
        await expect(page.getByLabel("Camera view")).toHaveValue("side");
      }
    }
    await page.getByRole("button", { name: "Reset view" }).click();
    await expect(page.getByLabel("Camera view")).toHaveValue("orbit");
    expect(state.previewCount).toBe(0);
    await page.screenshot({
      path: testInfo.outputPath("dual-keypoints.png"),
      fullPage: true,
    });
    // A foot lying on the measured plane must be visible and pickable at the grid.
    await page.getByLabel("Open keypoint JSON files").setInputFiles({
      name: "dual-floor-contact.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify({
          ...paired,
          ...floorKeypoints,
          frames: [{ ...floorKeypoints.frames[0], pair_index: 1 }],
        }),
      ),
    });
    await expect(page.locator(".source-item.selected strong")).toHaveText(
      "dual-floor-contact.json",
    );
    await page.getByLabel("Camera view").selectOption("front");
    const canvas = page.locator(".viewer-column canvas");
    const size = await canvas.evaluate((node) => ({
      width: node.clientWidth,
      height: parseFloat(getComputedStyle(node.parentElement!).minHeight),
    }));
    const [footX, footY] = projectPoint(
      [100, 1500, 500],
      { ...presetView("front"), targetY: 600 },
      size.width,
      size.height,
    );
    expect(footY).toBeLessThan(size.height);
    await canvas.click({ position: { x: footX, y: footY } });
    await expect(coordinates).toHaveText(["100.0", "1500.0", "500.0"]);
    await page.getByLabel("Selected joint").selectOption("0");
    // An unrelated single-camera floor must never be used for the rig.
    await page.getByLabel("Open keypoint JSON files").setInputFiles({
      name: "dual-without-floor.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify({ ...paired, floor_calibration: null }),
      ),
    });
    await expect(floorSource).toContainText("Camera A depth coordinates.");
    await expect(grid).toContainText("camera Y = 1200 mm");
    await expect(coordinates).toHaveText([x, y, z].map((v) => v.toFixed(1)));
    await page.goto("/resources");
    const card = page.getByRole("article").filter({ hasText: "merged.json" });
    await expect(
      card.getByRole("link", { name: "Download", exact: true }),
    ).toBeVisible();
    await expect(
      card.getByRole("button", { name: "Delete file" }),
    ).toBeVisible();
  });
}

test("wide depth modes submit supported rates and unbinned resets 30 FPS to 15", async ({
  page,
}) => {
  const state = await mockPDSE(page);
  await page.goto("/recording");
  const depth = page.getByRole("combobox", { name: /^Depth mode/ });
  const fps = page.getByRole("combobox", { name: /^Frame rate/ });
  await expect(depth.locator("option")).toHaveCount(4);
  await fps.selectOption("30");
  await depth.selectOption("WFOV_UNBINNED");
  await expect(fps).toHaveValue("15");
  await expect(fps.locator('option[value="30"]')).toHaveCount(0);
  await page.getByRole("button", { name: "Start recording" }).click();
  await expect(
    page.getByRole("button", { name: "Stop & save recording" }),
  ).toBeVisible();
  expect(state.jobRequests[0].body).toMatchObject({
    depth: "WFOV_UNBINNED",
    fps: 15,
  });
  await page.getByRole("button", { name: "Stop & save recording" }).click();
  await expect(
    page.getByRole("button", { name: "Start recording" }),
  ).toBeEnabled();
  await depth.selectOption("WFOV_2X2BINNED");
  await fps.selectOption("30");
  await page.getByRole("button", { name: "Start recording" }).click();
  await expect(
    page.getByRole("button", { name: "Stop & save recording" }),
  ).toBeVisible();
  expect(state.jobRequests[1].body).toMatchObject({
    depth: "WFOV_2X2BINNED",
    fps: 30,
  });
});
test("recording preview refreshes, clears unavailable frames and stops with the job", async ({
  page,
}, testInfo) => {
  const state = await mockPDSE(page);
  await page.goto("/recording");
  await expect(
    page.getByText("Start recording to view live RGB."),
  ).toBeVisible();
  expect(state.previewCount).toBe(0);
  // Allow the initial jobs snapshot to arrive before clicking the hydrated form.
  await expect.poll(() => state.jobReads).toBe(1);
  await page.getByRole("button", { name: "Start recording" }).click();
  const image = page.getByRole("img", { name: "Live RGB camera preview" });
  await expect(image).toBeVisible();
  await expect
    .poll(() =>
      image.evaluate((element) => (element as HTMLImageElement).naturalWidth),
    )
    .toBe(320);
  await expect.poll(() => state.previewCount).toBeGreaterThan(1);
  const form = await page.locator(".recording-form").boundingBox();
  const preview = await page
    .getByRole("region", { name: "Camera preview" })
    .boundingBox();
  expect(form!.width).toBeGreaterThan(preview!.width);
  expect(preview!.x).toBeGreaterThan(form!.x + form!.width);
  await page.screenshot({
    path: testInfo.outputPath("recording-desktop.png"),
    fullPage: true,
  });
  state.previewMissing = true;
  await expect(image).toHaveCount(0);
  await expect(page.getByText("Waiting for a live RGB frame…")).toBeVisible();
  state.previewMissing = false;
  await expect(image).toBeVisible();
  await page.getByRole("button", { name: "Stop & save recording" }).click();
  await expect(
    page.getByText("Start recording to view live RGB."),
  ).toBeVisible();
  await expect(image).toHaveCount(0);
  const count = state.previewCount;
  await page.waitForTimeout(500);
  expect(state.previewCount).toBe(count);
});
test("narrow screens retain library, playback and operations without page overflow", async ({
  page,
}, testInfo) => {
  await mockPDSE(page);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of [
    "/keypoints-display",
    "/skeleton-display",
    "/settings",
    "/resources",
    "/offline",
    "/recording",
  ]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    if (path.includes("display"))
      await expect(page.getByRole("slider")).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  await page.screenshot({
    path: testInfo.outputPath("recording-mobile.png"),
    fullPage: true,
  });
});
