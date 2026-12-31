import { expect, test, type Page } from "@playwright/test";
import type { Job } from "../src/types/resources";
import type {
  RigCalibrationRequest,
  RigDevice,
  RigSequence,
} from "../src/types/rig";
import { floorReference } from "./fixtures/floor-reference";

const directory = "/workspace/3D-PDSE/outputs";
const id = "5".repeat(32);
const calibrationId = "3".repeat(32);
const primary = { index: 0, serial_number: "PRIMARY-10" };
const secondary = { index: 1, serial_number: "SECONDARY-20" };
const third = { index: 3, serial_number: "THIRD-30" };
const defaults = {
  master_index: primary.index,
  subordinate_index: secondary.index,
  master_serial: primary.serial_number,
  subordinate_serial: secondary.serial_number,
  offset_us: 160,
  tolerance_us: 1000,
  exposure_us: 8000,
  color: "1080p",
  depth: "NFOV_UNBINNED",
  fps: 15,
};

const rigIdentity = {
  serial_a: primary.serial_number,
  serial_b: secondary.serial_number,
  calibration_a: "a".repeat(64),
  calibration_b: "b".repeat(64),
};

const plane = floorReference.result.plane;
const gravityLevel = {
  status: "gravity",
  serial_a: rigIdentity.serial_a,
  calibration_a: rigIdentity.calibration_a,
  up: plane.n,
  tilt_degrees: (Math.acos(-plane.n[1]) * 180) / Math.PI,
};
const floorLevel = { ...gravityLevel, status: "floor", plane };

function savedSequence({ name, count }: RigSequence) {
  return {
    ...rigIdentity,
    schema_version: "pdse.rig-capture.v1",
    id,
    created: 120,
    name,
    count,
    complete: true,
    max_skew_us: 98,
    settings: {
      color: defaults.color,
      depth: defaults.depth,
      fps: defaults.fps,
    },
  };
}

function savedCalibration(
  { capture_id, square_mm }: RigCalibrationRequest,
  count: number,
  level?: unknown,
) {
  return {
    ...rigIdentity,
    capture_id,
    square_mm,
    level,
    schema_version: "pdse.rig-calibration.v1",
    id: calibrationId,
    created: 140,
    transform: "depth_b_to_depth_a",
    position_unit: "mm",
    translation_mm: [611.5, 0, 0],
    rotation: [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ],
    baseline_mm: 611.5,
    rms_px: 0.37,
    used_indices: Array.from({ length: count - 1 }, (_, i) => i + 1),
    rejected: [{ index: count, reason: "Insufficient shared corners" }],
  };
}

type SetupOptions = {
  devices?: RigDevice[];
  discoveryGate?: Promise<void>;
  sequences?: ReturnType<typeof savedSequence>[];
  results?: ReturnType<typeof savedCalibration>[];
};

async function setup(
  page: Page,
  {
    devices = [primary, secondary],
    discoveryGate,
    sequences = [],
    results = [],
  }: SetupOptions = {},
) {
  const [rgb_a, rgb_b] = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 160;
    canvas.height = 90;
    const context = canvas.getContext("2d")!;
    return ["#124340", "#443511"].map((color) => {
      context.fillStyle = color;
      context.fillRect(0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/jpeg").split(",")[1];
    });
  });
  const jobs: Job[] = [];
  const previewTemplate: Job = {
    id,
    kind: "rig_preview",
    created: 100,
    status: "running",
    directory,
    error: null,
    elapsed_seconds: 0.5,
    captures_read: 0,
    calibration_id: null,
    duration: null,
    source_id: null,
    output_id: null,
    filename: id,
  };
  let job = previewTemplate;
  const calibration: Job = {
    ...previewTemplate,
    id: calibrationId,
    filename: calibrationId,
    created: 130,
    kind: "rig_calibration",
    source_id: id,
  };
  const state = {
    devices,
    scans: 0,
    deviceError: false,
    previewError: false,
    posts: [] as (typeof defaults)[],
    captures: [] as RigSequence[],
    calibrations: [] as RigCalibrationRequest[],
    level: undefined as unknown,
    historyReads: 0,
    stopped: 0,
    polls: 0,
    unexpected: new Set<string>(),
    frame: "waiting" as
      | "waiting"
      | "paired"
      | "unpaired"
      | "broken"
      | "mismatched"
      | "wrong-serial"
      | "cloud",
  };
  await page.addInitScript(() => {
    class Stream extends EventTarget {
      static OPEN = 1;
      readyState = 1;
      forward = (event: Event) =>
        this.dispatchEvent(
          new MessageEvent("job-update", {
            data: (event as CustomEvent).detail,
          }),
        );
      constructor() {
        super();
        window.addEventListener("rig-job", this.forward);
      }
      close() {
        window.removeEventListener("rig-job", this.forward);
      }
    }
    window.EventSource = Stream as unknown as typeof EventSource;
  });
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.slice("/api/v1".length);
    if (path === "/jobs") return route.fulfill({ json: jobs });
    if (path === "/resources")
      return route.fulfill({ json: { directory, items: [] } });
    if (path === "/rigs" && request.method() === "GET") {
      state.historyReads++;
      return route.fulfill({
        json: {
          directory,
          captures: sequences,
          calibrations: results,
          overlaps: [],
        },
      });
    }
    if (path === "/rigs/devices" && request.method() === "GET") {
      state.scans++;
      await discoveryGate;
      if (state.deviceError)
        return route.fulfill({
          status: 503,
          json: { detail: "Device discovery failed" },
        });
      return route.fulfill({ json: { devices: state.devices } });
    }
    if (path === "/jobs/rig-preview" && request.method() === "POST") {
      state.posts.push(request.postDataJSON());
      if (state.previewError)
        return route.fulfill({
          status: 503,
          json: { detail: "Failed to open the camera pair" },
        });
      const previewId = sequences.length ? "6".repeat(32) : id;
      job = {
        ...previewTemplate,
        id: previewId,
        filename: previewId,
        created: sequences.length ? 150 : 100,
      };
      jobs.unshift(job);
      return route.fulfill({ status: 202, json: job });
    }
    if (path === `/jobs/${id}/rig-capture` && request.method() === "POST") {
      const input: RigSequence = request.postDataJSON();
      state.captures.push(input);
      job.kind = "rig_capture";
      job.photo_count = input.count;
      job.delay = input.delay;
      return route.fulfill({ status: 202, json: job });
    }
    if (path === "/jobs/rig-calibration" && request.method() === "POST") {
      const input: RigCalibrationRequest = request.postDataJSON();
      state.calibrations.push(input);
      calibration.photo_count = sequences.find(
        (item) => item.id === input.capture_id,
      )?.count;
      jobs.unshift(calibration);
      return route.fulfill({ status: 202, json: calibration });
    }
    if (path === `/jobs/${job.id}/stop` && request.method() === "POST") {
      state.stopped++;
      job.status = "cancelled";
      return route.fulfill({ json: job });
    }
    if (path === `/jobs/${calibrationId}/stop` && request.method() === "POST") {
      calibration.status = "cancelled";
      return route.fulfill({ json: calibration });
    }
    if (
      path === `/jobs/${job.id}/rig-preview` &&
      request.method() === "GET" &&
      url.searchParams.get("include_rgb") === "true"
    ) {
      state.polls++;
      if (state.frame === "waiting") return route.fulfill({ status: 204 });
      const paired = state.frame !== "unpaired";
      const cloud = state.frame === "cloud";
      const selected = state.posts[state.posts.length - 1];
      return route.fulfill({
        json: {
          mode: cloud ? "cloud" : "rgb",
          serial_a:
            state.frame === "wrong-serial"
              ? third.serial_number
              : selected.master_serial,
          serial_b: selected.subordinate_serial,
          rgb_a,
          rgb_b: state.frame === "broken" ? "invalid" : rgb_b,
          synchronized: paired,
          skew_us: paired ? 72 : null,
          depth_skew_us: 72,
          color_skew_us: paired && state.frame !== "mismatched" ? -98 : 4012,
          offset_us: selected.offset_us,
          tolerance_us: selected.tolerance_us,
          updated: Date.now() / 1000,
          calibration_id: cloud ? calibrationId : null,
          level: cloud ? state.level : undefined,
          // All five points lie on the same tilted floor, 0.8y + 0.6z = 1500.
          points_a: cloud
            ? [
                [-600, 900, 1300],
                [-300, 300, 2100],
              ]
            : [],
          points_b: cloud
            ? [
                [300, 1200, 900],
                [600, 600, 1700],
                [900, 0, 2500],
              ]
            : [],
        },
      });
    }
    state.unexpected.add(request.method() + " " + url.pathname + url.search);
    return route.fulfill({ status: 404 });
  });
  await page.goto("/calibration");
  const mode = page.getByLabel("Calibration mode");
  await mode.selectOption("dual");
  const start = page.getByRole("button", { name: "Start camera", exact: true });
  const stop = page.getByRole("button", { name: "Stop camera", exact: true });
  const master = page.getByRole("combobox", {
    name: "A · Master",
    exact: true,
  });
  const subordinate = page.getByRole("combobox", {
    name: "B · Subordinate",
    exact: true,
  });
  const swap = page.getByRole("button", { name: "Swap roles" });
  const rescan = page.getByRole("button", { name: "Rescan cameras" });
  const images = page.getByRole("img", { name: /Live camera [AB]/ });
  const badge = (text: string) => page.getByText(text, { exact: true }).first();
  const publish = (update: Job) =>
    page.evaluate(
      (detail) => window.dispatchEvent(new CustomEvent("rig-job", { detail })),
      JSON.stringify(update),
    );
  const fail = () => {
    job.status = "failed";
    job.error = "Camera B timed out";
    return publish(job);
  };
  const complete = (kind: "rig_capture" | "rig_calibration") => {
    const current = kind === "rig_capture" ? job : calibration;
    expect(current.kind).toBe(kind);
    expect(current.status).toBe("running");
    current.status = "completed";
    current.output_id = current.id;
    current.captures_read = current.photo_count!;
    if (kind === "rig_capture")
      sequences.unshift(savedSequence(state.captures[0]));
    else
      results.unshift(
        savedCalibration(
          state.calibrations[0],
          current.captures_read,
          state.level,
        ),
      );
    return publish(current);
  };
  return {
    state,
    start,
    stop,
    mode,
    images,
    badge,
    fail,
    complete,
    finishBoardSolve: () => {
      calibration.captures_read = calibration.photo_count!;
      return publish(calibration);
    },
    replayCalibration: () => publish(calibration),
    failCalibration: () => {
      calibration.status = "failed";
      calibration.error = "Board corners were not found";
      return publish(calibration);
    },
    master,
    subordinate,
    swap,
    rescan,
  };
}

test("camera controls and paired RGB stay above board calibration and live clouds", async ({
  page,
}, testInfo) => {
  const {
    state,
    start,
    stop,
    images,
    badge,
    master,
    subordinate,
    rescan,
    swap,
  } = await setup(page);
  await expect(start).toBeEnabled();
  expect(state.scans).toBeGreaterThan(0);
  await expect(master).toHaveValue("0");
  await expect(subordinate).toHaveValue("1");
  const card = async (name: string) => {
    const heading = page.getByRole("heading", { name, exact: true });
    await expect(heading).toBeVisible();
    return (await heading.locator("xpath=ancestor::section[1]").boundingBox())!;
  };
  const camera = await card("Camera");
  const rgb = await card("RGB preview");
  const board = await card("Board capture");
  const calibrate = await card("Extrinsic calibration");
  const cloud = await card("Point cloud preview");
  expect(board.y).toBeGreaterThanOrEqual(camera.y + camera.height);
  expect(calibrate.y).toBeGreaterThanOrEqual(board.y + board.height);
  expect(cloud.y).toBeGreaterThanOrEqual(rgb.y + rgb.height);
  expect(cloud.x).toBeGreaterThanOrEqual(board.x + board.width);
  await expect(
    page.getByRole("heading", {
      name: /Synchronized capture|Saved extrinsics|Point cloud overlap/,
    }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", {
      name: /Refresh files|Check overlap/,
    }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("combobox", { name: /extrinsics|Depth camera/i }),
  ).toHaveCount(0);
  const button = (await start.boundingBox())!;
  for (const selector of [master, subordinate]) {
    const field = (await selector.boundingBox())!;
    expect(field.y + field.height).toBeLessThan(button.y);
    await expect(selector.locator('option[value="0"]')).toContainText(
      /0.*PRIMARY-10/,
    );
    await expect(selector.locator('option[value="1"]')).toContainText(
      /1.*SECONDARY-20/,
    );
    await expect(selector.locator('option[value="2"]')).toHaveCount(0);
  }
  await expect(master.locator('option[value="1"]')).toBeDisabled();
  await expect(subordinate.locator('option[value="0"]')).toBeDisabled();
  const scansBeforePreview = state.scans;
  await start.click();
  await expect(badge("STARTING")).toBeVisible();
  await expect.poll(() => state.polls).toBeGreaterThan(0);
  await expect(images).toHaveCount(0);
  for (const control of [master, subordinate, rescan, swap])
    await expect(control).toBeDisabled();
  expect(state.posts).toEqual([defaults]);

  state.frame = "paired";
  await expect(badge("PAIRED")).toBeVisible();
  await expect(images).toHaveCount(2);
  for (const image of await images.all()) {
    await expect(image).toHaveJSProperty("naturalWidth", 160);
  }
  expect((await images.first().boundingBox())!.x).toBeGreaterThan(
    button.x + button.width,
  );
  const main = page.getByRole("main");
  await expect(main).toContainText("PRIMARY-10");
  await expect(main).toContainText("SECONDARY-20");
  await expect(main).toContainText("72");
  await expect(main).toContainText(/[-−]98/);
  expect(state.scans).toBe(scansBeforePreview);
  await page.screenshot({
    path: testInfo.outputPath("preview-rgb.png"),
    fullPage: true,
  });
  await stop.click();
  await expect(start).toBeEnabled();
  expect(state.scans).toBe(scansBeforePreview + 1);
  await expect(images).toHaveCount(0);
  await expect(badge("PAIRED")).toHaveCount(0);
  expect(state.stopped).toBe(1);
  // Only the combined preview endpoint is needed, even while starting.
  expect([...state.unexpected]).toEqual([]);
});

test("swapping a two-camera rig sends the selected SDK indices and serial numbers together", async ({
  page,
}) => {
  const { state, master, subordinate, start, stop, swap } = await setup(page);
  await swap.click();
  await expect(master).toHaveValue("1");
  await expect(subordinate).toHaveValue("0");
  await expect(master.locator('option[value="0"]')).toBeDisabled();
  await expect(subordinate.locator('option[value="1"]')).toBeDisabled();
  await start.click();
  await expect(stop).toBeEnabled();
  expect(state.posts).toEqual([
    {
      ...defaults,
      master_index: secondary.index,
      master_serial: secondary.serial_number,
      subordinate_index: primary.index,
      subordinate_serial: primary.serial_number,
    },
  ]);
  await stop.click();
});

test("a rescan follows the chosen devices by serial number when SDK indices change", async ({
  page,
}) => {
  const { state, master, subordinate, rescan, start, stop } = await setup(
    page,
    {
      devices: [primary, secondary, third],
    },
  );
  await master.selectOption("3");
  await expect(subordinate.locator('option[value="3"]')).toBeDisabled();
  await subordinate.selectOption("0");
  await expect(master.locator('option[value="0"]')).toBeDisabled();
  await expect(master.locator('option[value="2"]')).toHaveCount(0);
  state.devices = [
    { ...secondary, index: 0 },
    { ...third, index: 1 },
    { ...primary, index: 3 },
  ];
  await rescan.click();
  await expect(master).toHaveValue("1");
  await expect(master.locator("option:checked")).toContainText(
    third.serial_number,
  );
  await expect(subordinate).toHaveValue("3");
  await expect(subordinate.locator("option:checked")).toContainText(
    primary.serial_number,
  );
  await start.click();
  await expect(stop).toBeEnabled();
  expect(state.posts).toEqual([
    {
      ...defaults,
      master_index: 1,
      subordinate_index: 3,
      master_serial: third.serial_number,
      subordinate_serial: primary.serial_number,
    },
  ]);
  await stop.click();
});

test("discovery blocks startup while pending or missing a second device, then recovers on rescan", async ({
  page,
}) => {
  let finish!: () => void;
  const gate = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const { state, master, subordinate, start, rescan } = await setup(page, {
    devices: [],
    discoveryGate: gate,
  });
  await expect.poll(() => state.scans).toBeGreaterThan(0);
  await expect(start).toBeDisabled();
  finish();
  await expect(rescan).toBeEnabled();
  await expect(start).toBeDisabled();
  for (const selector of [master, subordinate])
    await expect(
      selector.locator('option[value="0"], option[value="1"]'),
    ).toHaveCount(0);
  state.devices = [third];
  await rescan.click();
  await expect(master.locator('option[value="3"]')).toContainText(
    third.serial_number,
  );
  await expect(start).toBeDisabled();
  state.devices = [primary, secondary];
  await rescan.click();
  await expect(start).toBeEnabled();
  await expect(master).toHaveValue("0");
  await expect(subordinate).toHaveValue("1");
  expect(state.posts).toEqual([]);
});

test("discovery failure or ambiguous devices invalidate stale choices until a successful retry", async ({
  page,
}) => {
  const { state, rescan, start } = await setup(page);
  const alert = page.getByRole("main").getByRole("alert");
  await expect(start).toBeEnabled();
  state.deviceError = true;
  await rescan.click();
  await expect(alert).toBeVisible();
  await expect(start).toBeDisabled();
  state.deviceError = false;
  for (const duplicate of [
    { ...secondary, index: primary.index },
    { ...secondary, serial_number: primary.serial_number },
  ]) {
    state.devices = [primary, secondary];
    await rescan.click();
    await expect(start).toBeEnabled();
    await expect(alert).toHaveCount(0);
    state.devices = [primary, duplicate];
    await rescan.click();
    await expect(alert).toBeVisible();
    await expect(start).toBeDisabled();
  }
  state.devices = [primary, secondary];
  await rescan.click();
  await expect(start).toBeEnabled();
  expect(state.posts).toEqual([]);
});

test("unsynchronized RGB remains visible and pairing recovers without reopening the cameras", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { state, start, mode, images, badge } = await setup(page);
  state.frame = "unpaired";
  await start.click();
  await expect(badge("UNPAIRED")).toBeVisible();
  await expect(images).toHaveCount(2);
  await expect(page.getByRole("main")).toContainText(/4,?012/);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath("preview-mobile.png"),
    fullPage: true,
  });
  state.frame = "paired";
  await expect(badge("PAIRED")).toBeVisible();
  await expect(badge("UNPAIRED")).toHaveCount(0);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  expect(state.posts).toHaveLength(1);
  await mode.selectOption("floor");
  await expect.poll(() => state.stopped).toBe(1);
});

test("stale or inconsistent pairs clear both views and a failed job releases the controls", async ({
  page,
}) => {
  const { state, start, images, badge, fail } = await setup(page);
  state.frame = "paired";
  await start.click();
  await expect(images).toHaveCount(2);
  for (const frame of [
    "waiting",
    "broken",
    "mismatched",
    "wrong-serial",
  ] as const) {
    state.frame = frame;
    await expect(images).toHaveCount(0);
    await expect(badge("PAIRED")).toHaveCount(0);
    state.frame = "paired";
    await expect(images).toHaveCount(2);
  }
  await fail();
  await expect(page.getByRole("main")).toContainText("Camera B timed out");
  await expect(images).toHaveCount(0);
  await expect(start).toBeEnabled();
});

test("calibrating a captured board restarts preview once with the rescanned pair and current settings", async ({
  page,
}, testInfo) => {
  const {
    state,
    start,
    stop,
    mode,
    images,
    badge,
    complete,
    finishBoardSolve,
    replayCalibration,
  } = await setup(page);
  const name = page.getByLabel("Sequence name");
  const count = page.getByLabel("Pair count");
  const delay = page.getByLabel("Interval / s");
  const capture = page.getByRole("button", { name: "Capture RGBD pairs" });
  const sequence = page.getByLabel("Board sequence");
  const square = page.getByLabel("Measured square / mm");
  const calibrate = page.getByRole("button", { name: "Calibrate sequence" });
  await expect.poll(() => state.historyReads).toBeGreaterThan(0);
  await expect(name).toHaveValue("dual");
  await expect(count).toHaveValue("12");
  await expect(count).toHaveAttribute("min", "5");
  await expect(count).toHaveAttribute("max", "40");
  await expect(delay).toHaveValue("2");
  await expect(square).toHaveValue("35");
  await expect(capture).toBeDisabled();
  await expect(calibrate).toBeDisabled();
  await expect(page.getByRole("link", { name: /ChArUco PDF/ })).toHaveAttribute(
    "href",
    /\/rigs\/board\.pdf/,
  );

  await page.getByText("Camera and sync settings").click();
  await page.getByLabel("B delay").fill("300");
  await page.getByLabel("Exposure").fill("8100");
  await page.getByText("Camera and sync settings").click();
  state.frame = "unpaired";
  await start.click();
  await expect(badge("UNPAIRED")).toBeVisible();
  await expect(capture).toBeDisabled();
  state.frame = "paired";
  await expect(capture).toBeEnabled();
  await name.fill("board-lab");
  await count.fill("8");
  await delay.fill("3");
  const initialReads = state.historyReads;
  await capture.click();
  await expect(name).toBeDisabled();
  await expect
    .poll(() => state.captures)
    .toEqual([{ name: "board-lab", count: 8, delay: 3 }]);
  const earlierPolls = state.polls;
  await expect.poll(() => state.polls).toBeGreaterThan(earlierPolls);
  expect(state.posts).toHaveLength(1);
  expect(state.stopped).toBe(0);
  await expect(images).toHaveCount(2);
  await expect(calibrate).toBeDisabled();

  await complete("rig_capture");
  await expect(sequence).toHaveValue(id);
  expect(state.historyReads).toBeGreaterThan(initialReads);
  await expect(sequence.locator("option:checked")).toContainText("board-lab");
  await expect(images).toHaveCount(0);
  await expect(calibrate).toBeEnabled();
  await square.fill("34.5");
  const captureReads = state.historyReads;
  await calibrate.click();
  await expect(start).toBeDisabled();
  await expect
    .poll(() => state.calibrations)
    .toEqual([{ capture_id: id, square_mm: 34.5, master_index: 0 }]);
  await expect(
    page.getByRole("button", { name: "Cancel calibration" }),
  ).toBeVisible();
  await expect(
    page.getByText(/Keep both cameras still.*10 seconds/),
  ).toBeVisible();
  await finishBoardSolve();
  await expect(page.getByText("Leveling…", { exact: true })).toBeVisible();
  const scansBeforeCompletion = state.scans;
  state.devices = [
    { ...secondary, index: 0 },
    { ...primary, index: 1 },
  ];
  state.frame = "cloud";
  state.level = floorLevel;
  await complete("rig_calibration");
  await expect(page.getByText(/Recorded A tilt 36\.9°/)).toBeVisible();
  await expect(page.getByText(/0\.37 px/)).toBeVisible();
  await expect(page.getByText(/611\.5 mm/)).toBeVisible();
  await page.getByText("Rejected pairs", { exact: true }).click();
  await expect(page.getByText(/Insufficient shared corners/)).toBeVisible();
  await page.getByText("Rejected pairs", { exact: true }).click();
  await expect(
    page.getByRole("link", { name: /Extrinsics JSON/ }),
  ).toHaveAttribute("href", new RegExp(`/rigs/calibrations/${calibrationId}`));
  expect(state.historyReads).toBeGreaterThan(captureReads);
  await expect(badge("PAIRED")).toBeVisible();
  await expect(images).toHaveCount(2);
  await expect(page.getByTestId("point-cloud-coordinate-frame")).toContainText(
    "5 display points · mm · +Y down · Floor grid",
  );
  expect(state.scans).toBeGreaterThan(scansBeforeCompletion);
  const settings = { ...defaults, offset_us: 300, exposure_us: 8100 };
  expect(state.posts).toEqual([
    settings,
    { ...settings, master_index: 1, subordinate_index: 0 },
  ]);
  await page.screenshot({
    path: testInfo.outputPath("rig-calibration.png"),
    fullPage: true,
  });
  await stop.click();
  await expect(start).toBeEnabled();
  await replayCalibration();
  await expect(images).toHaveCount(0);
  await mode.selectOption("floor");
  // Even an exact match loaded from history must leave the cameras idle.
  state.devices = [primary, secondary];
  await mode.selectOption("dual");
  await expect(page.getByText(/0\.37 px/)).toBeVisible();
  await expect(start).toBeEnabled();
  expect(state.posts).toHaveLength(2);
  expect(state.stopped).toBe(1);
  expect([...state.unexpected]).toEqual([]);
});

test("switching modes leaves a promoted capture running and reloads its saved sequence", async ({
  page,
}) => {
  const { state, mode, start, complete } = await setup(page);
  state.frame = "paired";
  await start.click();
  await page.getByRole("button", { name: "Capture RGBD pairs" }).click();
  await expect(page.getByLabel("Sequence name")).toBeDisabled();
  await expect
    .poll(() => state.captures)
    .toEqual([{ name: "dual", count: 12, delay: 2 }]);
  await mode.selectOption("floor");
  await expect(page.getByLabel("Board sequence")).toHaveCount(0);
  await complete("rig_capture");
  state.devices = [];
  await mode.selectOption("dual");
  await expect(page.getByLabel("Board sequence")).toHaveValue(id);
  await expect(
    page.getByRole("button", { name: "Calibrate sequence" }),
  ).toBeEnabled();
  await expect(start).toBeDisabled();
  expect(state.stopped).toBe(0);
});

test("legacy sequences match calibration results by capture_id even with null or stale calibration_id", async ({
  page,
}) => {
  const first = {
    ...savedSequence({ name: "first", count: 12, delay: 2 }),
    calibration_id: null,
  };
  const second = {
    ...first,
    id: "8".repeat(32),
    name: "second",
    calibration_id: calibrationId,
  };
  const original = savedCalibration(
    { capture_id: first.id, square_mm: 35 },
    first.count,
  );
  const updated = { ...original, id: "9".repeat(32), capture_id: second.id };
  await setup(page, {
    sequences: [first, second],
    results: [original, updated],
  });
  const sequence = page.getByLabel("Board sequence");
  const download = page.getByRole("link", { name: /Extrinsics JSON/ });
  for (const result of [original, updated]) {
    await sequence.selectOption(result.capture_id);
    await expect(download).toHaveAttribute(
      "href",
      new RegExp(`/rigs/calibrations/${result.id}`),
    );
  }
});

test("saved sequence validation, calibration rejection and cancellation keep the board available", async ({
  page,
}) => {
  const partial = {
    ...savedSequence({ name: "short", count: 3, delay: 2 }),
    id: "8".repeat(32),
    complete: false,
  };
  const valid = savedSequence({ name: "board", count: 12, delay: 2 });
  const { state, start, finishBoardSolve } = await setup(page, {
    sequences: [partial, valid],
  });
  const sequence = page.getByLabel("Board sequence");
  const calibrate = page.getByRole("button", { name: "Calibrate sequence" });
  await expect(sequence).toHaveValue(id);
  await sequence.selectOption(partial.id);
  await expect(calibrate).toBeDisabled();
  await sequence.selectOption(valid.id);
  const square = page.getByLabel("Measured square / mm");
  await square.fill("201");
  await calibrate.click();
  expect(state.calibrations).toHaveLength(0);
  await square.fill("35");
  await page.route(
    "**/api/v1/jobs/rig-calibration?*",
    (route) =>
      route.fulfill({
        status: 400,
        json: { detail: "Insufficient distinct board poses" },
      }),
    { times: 1 },
  );
  await calibrate.click();
  await expect(
    page.getByText("Insufficient distinct board poses"),
  ).toBeVisible();
  await calibrate.click();
  await expect(
    page.getByRole("button", { name: "Cancel calibration" }),
  ).toBeVisible();
  await finishBoardSolve();
  await expect(page.getByText("Leveling…", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Cancel calibration" }).click();
  await expect(page.getByText("cancelled", { exact: true })).toBeVisible();
  await expect(calibrate).toBeEnabled();
  await expect(sequence).toHaveValue(valid.id);
  await expect(start).toBeEnabled();
  expect(state.posts).toHaveLength(0);
  expect(state.stopped).toBe(0);
  expect([...state.unexpected]).toEqual([]);
});

test("calibration waits for discovery and only needs the recorded master to level", async ({
  page,
}) => {
  let scanned!: () => void;
  const discoveryGate = new Promise<void>((resolve) => {
    scanned = resolve;
  });
  const { state, complete, start } = await setup(page, {
    discoveryGate,
    devices: [{ ...primary, index: 2 }],
    sequences: [savedSequence({ name: "board", count: 12, delay: 2 })],
  });
  const calibrate = page.getByRole("button", { name: "Calibrate sequence" });
  await expect(page.getByLabel("Board sequence")).toHaveValue(id);
  await expect(calibrate).toBeDisabled();
  scanned();
  await calibrate.click();
  await expect(
    page.getByText(/Keep both cameras still.*10 seconds/),
  ).toBeVisible();
  expect(state.calibrations).toEqual([
    { capture_id: id, square_mm: 35, master_index: 2 },
  ]);
  state.level = gravityLevel;
  await complete("rig_calibration");
  await expect(
    page.getByText(/Recorded A tilt 36\.9° · IMU only/),
  ).toBeVisible();
  await expect(calibrate).toBeEnabled();
  await expect(start).toBeDisabled();
  expect(state.posts).toHaveLength(0);
});

test("a different master keeps board calibration offline and omits master_index", async ({
  page,
}) => {
  const { state, swap, complete, finishBoardSolve } = await setup(page, {
    sequences: [savedSequence({ name: "board", count: 12, delay: 2 })],
  });
  await swap.click();
  await expect(page.getByText(/Extrinsics only/)).toBeVisible();
  await page.getByRole("button", { name: "Calibrate sequence" }).click();
  await expect(
    page.getByRole("button", { name: "Cancel calibration" }),
  ).toBeVisible();
  expect(state.calibrations).toEqual([{ capture_id: id, square_mm: 35 }]);
  await finishBoardSolve();
  await expect(page.getByText("12 / 12 pairs")).toBeVisible();
  await expect(page.getByText("Leveling…", { exact: true })).toHaveCount(0);
  await complete("rig_calibration");
  await expect(
    page.getByText(/No level saved. Use Calibrate sequence/),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Calibrate sequence" }),
  ).toBeEnabled();
  expect(state.posts).toHaveLength(0);
});

async function calibrateSavedBoard(page: Page) {
  const rig = await setup(page, {
    sequences: [savedSequence({ name: "board", count: 12, delay: 2 })],
  });
  await expect(rig.start).toBeEnabled();
  await page.getByRole("button", { name: "Calibrate sequence" }).click();
  await expect(
    page.getByRole("button", { name: "Cancel calibration" }),
  ).toBeVisible();
  return rig;
}

test("a failed calibration leaves the cameras idle", async ({ page }) => {
  const { failCalibration, start, state } = await calibrateSavedBoard(page);
  await failCalibration();
  await expect(page.getByText("Board corners were not found")).toBeVisible();
  await expect(start).toBeEnabled();
  expect(state.posts).toHaveLength(0);
});

test("replacing one camera during calibration prevents automatic startup even if it reconnects later", async ({
  page,
}) => {
  const { state, complete, subordinate, rescan, start } =
    await calibrateSavedBoard(page);
  state.devices = [primary, third];
  await complete("rig_calibration");
  await expect(page.getByText(/0\.37 px/)).toBeVisible();
  await expect(
    page.getByText(/This sequence uses a different camera pair or order/),
  ).toBeVisible();
  await expect(subordinate).toHaveValue("3");
  state.devices = [primary, secondary];
  await rescan.click();
  await expect(subordinate).toHaveValue("1");
  await expect(start).toBeEnabled();
  expect(state.posts).toHaveLength(0);
});

test("an automatic preview request failure does not retry on later events or rescans", async ({
  page,
}) => {
  const { state, complete, replayCalibration, rescan, start } =
    await calibrateSavedBoard(page);
  state.previewError = true;
  await complete("rig_calibration");
  await expect(page.getByText("Failed to open the camera pair")).toBeVisible();
  await expect(start).toBeEnabled();
  await replayCalibration();
  const scans = state.scans;
  await rescan.click();
  await expect.poll(() => state.scans).toBeGreaterThan(scans);
  await expect(start).toBeEnabled();
  expect(state.posts).toEqual([defaults]);
});

test("one front view levels both clouds and never invents a floor from IMU data", async ({
  page,
}, testInfo) => {
  const { state, start, stop, images } = await setup(page);
  const coordinates = page.getByTestId("point-cloud-coordinate-frame");
  const view = page.getByLabel("Point cloud view");
  const panel = coordinates.locator("xpath=ancestor::section[1]");
  state.frame = "cloud";
  state.level = floorLevel;
  await start.click();
  await expect(view).toHaveValue("front");
  await expect(coordinates).toContainText("+Y down · Floor grid");
  await expect(
    panel.getByText(/Floor aligned · Camera A tilt 36\.9°/),
  ).toBeVisible();
  expect(state.calibrations).toHaveLength(0);

  // Inspect one frame's projected points independently of screen size or zoom.
  const displayedRows = () =>
    panel.locator("canvas").evaluate(
      (canvas) =>
        new Promise<number[]>((resolve) => {
          const context = (canvas as HTMLCanvasElement).getContext("2d")!;
          const draw = context.fillRect;
          const rows: number[] = [];
          context.fillRect = function (x, y, w, h) {
            draw.call(this, x, y, w, h);
            if (w !== 2 || h !== 2) return;
            rows.push(y);
            if (rows.length === 5) {
              context.fillRect = draw;
              resolve(rows);
            }
          };
        }),
    );
  const floor = await displayedRows();
  expect(Math.max(...floor) - Math.min(...floor)).toBeLessThan(0.01);
  await view.selectOption("orbit");
  await panel.getByRole("button", { name: "Reset view" }).click();
  await expect(view).toHaveValue("front");

  state.level = gravityLevel;
  await expect(coordinates).toContainText("+Y down · IMU aligned");
  await expect(panel.getByText(/IMU only · Camera A tilt/)).toBeVisible();
  await expect(coordinates).not.toContainText("Floor grid");
  const gravity = await displayedRows();
  expect(Math.max(...gravity) - Math.min(...gravity)).toBeLessThan(0.01);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.screenshot({
    path: testInfo.outputPath("mobile-level.png"),
    fullPage: true,
  });

  state.level = { ...floorLevel, plane: { ...plane, d_unit: "m" } };
  await expect(coordinates).toContainText(
    "5 display points · mm · Camera coordinates",
  );
  await expect(
    panel.getByText(/No level saved. Use Calibrate sequence/),
  ).toBeVisible();
  const raw = await displayedRows();
  expect(Math.max(...raw) - Math.min(...raw)).toBeGreaterThan(1);
  state.level = floorLevel;
  await expect(coordinates).toContainText("Floor grid");
  state.level = { ...gravityLevel, serial_a: third.serial_number };
  await expect(coordinates).toContainText(
    "5 display points · mm · Camera coordinates",
  );
  await expect(images).toHaveCount(2);
  await stop.click();
});

test("paired RGB and the calibrated cloud are visible together, and stale points clear", async ({
  page,
}, testInfo) => {
  const { state, start, stop, images, badge } = await setup(page);
  const count = page.getByTestId("point-cloud-coordinate-frame");
  const clouds = page.getByLabel("Live clouds");
  await expect(count).toBeVisible();
  await expect(count).toContainText("0 display points");
  await expect(clouds).toBeDisabled();
  state.frame = "cloud";
  await start.click();
  await expect(badge("PAIRED")).toBeVisible();
  await expect(count).toContainText("5 display points");
  const panel = count.locator("xpath=ancestor::section[1]");
  await expect(panel.getByText("A · Master", { exact: true })).toBeVisible();
  await expect(
    panel.getByText("B · Subordinate", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Corrected skew")).toBeVisible();
  await expect(page.getByText(/72 µs/)).toBeVisible();
  await expect(page.getByText(/[-−]98 µs/)).toBeVisible();
  await expect(images).toHaveCount(2);
  for (const image of await images.all()) await expect(image).toBeVisible();
  await expect(clouds.locator("option")).toHaveCount(3);
  await page.screenshot({
    path: testInfo.outputPath("preview-cloud.png"),
    fullPage: true,
  });
  await clouds.selectOption("b");
  await expect(count).toContainText("3 display points");
  await clouds.selectOption("a");
  await expect(count).toContainText("2 display points");
  await expect(images).toHaveCount(2);
  await clouds.selectOption("both");
  await expect(count).toContainText("5 display points");
  state.frame = "unpaired";
  await expect(badge("UNPAIRED")).toBeVisible();
  await expect(images).toHaveCount(2);
  await expect(count).toContainText("0 display points");
  await expect(clouds).toBeDisabled();
  state.frame = "cloud";
  await expect(count).toContainText("5 display points");
  await stop.click();
  await expect(start).toBeEnabled();
  await expect(count).toContainText("0 display points");
  await expect(clouds).toBeDisabled();
  await expect(images).toHaveCount(0);
  expect([...state.unexpected]).toEqual([]);
});

test("RGB preview shows fixed settings and only exposure and B delay are editable", async ({
  page,
}, testInfo) => {
  const { state, start, stop, images } = await setup(page);
  await expect(start).toBeEnabled();
  const heading = page.getByRole("heading", { name: "RGB preview" });
  const settings = heading
    .locator("..")
    .getByText("1080p · NFOV_UNBINNED · 15 FPS · Skew tolerance ±1000 µs", {
      exact: true,
    });
  await expect(settings).toBeVisible();
  const title = (await heading.boundingBox())!;
  const summary = (await settings.boundingBox())!;
  expect(summary.x).toBeGreaterThan(title.x + title.width);
  expect(summary.y).toBeLessThan(title.y + title.height);
  await page.getByText("Camera and sync settings").click();
  const controls = page
    .locator("details")
    .filter({ hasText: "Camera and sync settings" });
  await expect(controls.locator("select")).toHaveCount(0);
  await expect(controls.locator("input")).toHaveCount(2);
  await expect(controls.getByLabel("Exposure / µs")).toHaveValue("8000");
  await expect(controls.getByLabel("B delay / µs")).toHaveValue("160");
  await page.getByLabel("B delay").fill("159");
  await start.click();
  expect(state.posts).toHaveLength(0);
  await page.getByLabel("B delay").fill("300");
  await page.getByLabel("Exposure").fill("8050");
  await start.click();
  expect(state.posts).toHaveLength(0);
  await page.getByLabel("Exposure").fill("8100");
  state.frame = "paired";
  await start.click();
  await expect(stop).toBeEnabled();
  const preview = heading.locator("xpath=ancestor::section[1]");
  await expect(images).toHaveCount(2);
  const imageRects = () =>
    images.evaluateAll((nodes) =>
      nodes.map((node) => {
        const { x, y, bottom } = node.getBoundingClientRect();
        return { x, y, bottom };
      }),
    );
  const expanded = await imageRects();
  const bottom = Math.max(...expanded.map((rect) => rect.bottom));
  for (const text of ["Corrected skew", /72 µs/, /[-−]98 µs/, /^PAIRED$/]) {
    const item = preview.getByText(text);
    await expect(item).toBeVisible();
    expect((await item.boundingBox())!.y).toBeGreaterThanOrEqual(bottom);
  }
  await expect(settings).toBeVisible();
  await expect(page.getByText(/±1000 µs/)).toHaveCount(1);
  await page.screenshot({ path: testInfo.outputPath("fixed-settings.png") });
  await controls.locator("summary").click();
  await expect(controls.getByLabel("Exposure / µs")).toBeHidden();
  const collapsed = await imageRects();
  for (const [index, rect] of expanded.entries()) {
    expect(collapsed[index].x).toBeCloseTo(rect.x, 0);
    expect(collapsed[index].y).toBeCloseTo(rect.y, 0);
  }
  await controls.locator("summary").click();
  expect(state.posts).toEqual([
    {
      ...defaults,
      offset_us: 300,
      exposure_us: 8100,
    },
  ]);
  await stop.click();
  await expect(start).toBeEnabled();
  expect(state.stopped).toBe(1);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(settings).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.screenshot({
    path: testInfo.outputPath("narrow-settings.png"),
    fullPage: true,
  });
});
