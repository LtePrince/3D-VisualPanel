# 3D-VisualPanel

A dark React/Next.js workbench for 3D-PDSE keypoint playback, single-frame SKEL inspection, back and posture analysis, RGBD acquisition, offline inference, and resource management.

## Pages

| Route | Function |
| --- | --- |
| `/keypoints-display` | Inspect single-camera and fused dual-camera keypoints, joint confidence and calibration |
| `/skeleton-display` | Fit one SKEL pose, compare saved wireframes and check the matching RGB photo or paused frame |
| `/analysis` | Inspect the back surface from an RGBD photo or measure standing posture from a saved SKEL fit |
| `/calibration` | Calibrate a horizontal floor or [preview and calibrate two wired Femto Bolts](#dual-camera-preview-and-pairing) |
| `/recording` | Record video or take interval photos from one camera or a synchronized pair with live RGB preview |
| `/offline` | Run CPU/CUDA inference on an RGBD photo, MKV or paired camera session |
| `/resources` | Separate JSON, video, photo and masks views; upload, download, hide/restore, reference paths, or delete actual data |
| `/settings` | Save resource directory, inference defaults, and viewer preferences |

`/` redirects to `/keypoints-display`. Playback supports orbit/pan/zoom, camera presets, joint/body selection, confidence, frame stepping, seek, speed, JSON export, and PNG capture. It stops and returns to frame/time zero at the end.

Videos and photos share a fixed projection and millimeter scale. Each drawing surface fills the available height down to its bottom legend; their lower boundaries may differ. Extra height extends the visible area without changing scene scale or position. Opening files never recenters the skeleton or fits a new bounding box. Actual position differences and movement remain visible. Camera orbit, pan and zoom persist across files and modes. **Reset view** restores Orbit for all keypoint results. The camera optical center remains `[0,0,0]`.

**Keypoints display** shows the recording summary on the left and current capture details on the right. Photo metadata appears once under **Current photo** on the right.

Both single- and dual-camera previews use the `floor_calibration` embedded in the keypoint JSON. Dual-camera previews keep camera A at the origin. The view targets a fixed height of 900 mm above the measured floor so feet remain in frame. Without an embedded floor reference the preview uses the original depth coordinates of A. Only single-camera previews can fall back to the latest accepted reference in the configured resource directory. With floor alignment, drawing, picking and inspected positions use the same right-handed rotation as the point-cloud preview, with **+Y = -n (down)** and the camera origin retained. The 250 mm grid is centered at the rotated `p` and lies at `Y = d` mm for a unit normal. **Coordinate system** shows the calibration source, camera serial number and calibration time. **Refresh** also reloads saved references. A file's embedded reference takes priority even when a newer calibration exists or the service is unavailable. Without any reference, the viewer retains camera coordinates and the explicitly labeled, uncalibrated `Y=1200 mm` grid. JSON export preserves source joint positions and embedded metadata.

The **Videos / Photos** switch reads `input_type` for single-camera JSON and `rig.media_kind` for dual-camera JSON. A single photo has no timeline. A sequence of photo pairs includes a slider and step controls. Frames with no detected bodies remain inspectable. Local imports and backend references select their matching mode automatically. A one-frame recording remains a video; official sample JSON without input-type metadata defaults to video. Use **Refresh** to reload the resource list, saved floor references and the current backend JSON. Browser-local files stay in memory. Manage files in **Resources**.

## Single-frame SKEL fitting

Open **Skeleton display** directly below **Keypoints display**. Use **Keypoints display** to import JSON, manage references, inspect raw joints and export the source JSON. Use **Resources** to upload or manage files on PDSE.

1. In **KEYPOINT JSON**, choose **Videos** or **Photos** and select a visible `pdse.keypoints.v1` file. For a recording, pause at the desired frame. The timeline counts from one. Fitting uses the capture ID stored in the JSON.
2. Under **SKEL FIT**, choose **Body**, **Version**, **Gender** and **Strategy**. A multi-person frame requires an explicit selection. The template comes from the weights installed on PDSE. New fits require CUDA.
3. Select **Fit skeleton**. The panel shows elapsed time and offers **Cancel fit** while the worker runs. PDSE shares one active job slot across acquisition, inference, calibration, surface analysis and fitting.
4. The completed fit opens if the selection still matches. Use **SKELETON FILES** on the right to reopen complete, accessible fits, newest first. Reopening a fit requires neither weights nor the source JSON. A fit from another source opens with its own observation. Click the selected fit again to return to the current keypoints.
5. Use **DISPLAY LAYERS** to compare the observations and the fit. Your choices carry over when you open or close a fit. SKEL joints, wireframes and residuals appear once their data is available. Choose **Front**, **Side**, **Back**, **Top** or **Orbit** to inspect the same acquisition.

Both camera modes use the same single-frame solver. For a **DUAL** result, the panel selects the fused keypoints using camera A’s recorded frame and body IDs. The preview uses the embedded floor reference when available. Both strategies reuse this observation without repeating fusion.

- **Keypoints** (default) fits the saved joints without loading depth.
- **Local point cloud** starts from the keypoint fit and refines the pose against nearby depth points with body shape fixed. PDSE requires a usable point cloud. If it rejects the pose adjustment, it keeps the keypoint fit. **SKELETON FILES** marks these runs **Local cloud**.
- **Direct depth fitting** remains disabled.

**Point cloud A** (blue) and **Point cloud B** (pink, dual only) start off. Choose a body and pause playback to inspect its points before or after fitting. These layers load on demand. Toggling them has no effect on the fit strategy. Missing source data can prevent a cloud preview while the saved fit remains available.

The viewer prefers WebGL2 and automatically switches to CPU rendering if WebGL2 is unavailable, a mesh upload fails or the browser loses the WebGL context. **CPU** appears in the upper left of the viewport. Both wireframes, camera controls, joint selection and PNG export remain available. Dense meshes may respond more slowly. New fits still require CUDA on the PDSE server.

Use **Refresh** to retry model discovery and reload the saved fits and current backend input. If another file replaces the JSON at the same path, check the frame and select the person again.

The **RGB** window shows the original photo or paused recording frame. Enlarge or collapse it independently of the 3D view. Missing media or a mismatch in capture ID, timestamp or camera calibration shows **RGB unavailable**. The 3D view stays usable.

**FIT QUALITY** at the bottom left shows the final position RMSE once a fit loads. Click the button to open the report. The title and close button stay visible while you scroll. Click **×** or press **Esc** to return to the same view. Loading a new or saved fit leaves the report closed. Selecting a mapped joint on the canvas highlights the pair and shows the final error.

For **Local point cloud refinement**, the dialog shows whether the adjustment was accepted, the contributing cameras, weighted joint RMSE before and after refinement, and surface RMSE and correspondence counts for all regions and each region. **After** describes the saved pose, including when the original pose was retained.

The report compares position errors before and after fitting in millimeters. A negative change means a smaller error. The X, Y and Z residuals are fitted minus target in depth-camera coordinates. Pelvis position stays separate from the position metrics. Check the stop reason and warnings before comparing fits. Errors measure agreement with SDK estimates and cannot establish anatomical accuracy.

SDK `HEAD` and SKEL `head` can represent different locations. When PDSE corrects the target, the head error and residual line use that target. **Joint errors** shows the offset from SDK `HEAD`, the distance between the original markers after fitting, and the landmarks used. Both markers stay at their recorded positions.

For `pdse.skeleton.v2`, PDSE uses available segment lengths to estimate ten body shape coefficients, then holds them fixed during pose fitting. The report shows the coefficients, measured and modeled segment lengths, any template fallback reason, shoulder width and midpoint errors, and angular errors in degrees. A positive shoulder width error means the fitted shoulders are farther apart than the observed shoulders. Inspect stage iterations and losses, then check initial and final angles in radians for all 46 pose parameters, including which were frozen and why. The viewer also opens fixed-template `pdse.skeleton.v1` fits and displays the diagnostics saved with them.

**Export fit JSON** becomes available when a fit loads and downloads its saved manifest. **PNG** captures the 3D view. PDSE keeps both OBJ files alongside the manifest in `skeletons/<id>/` under the selected resource directory.

## Analysis

Choose **Photo** or **Video**, a source, and an **Analysis method**. The page starts in **Photo → Back analysis** and remembers each input type's source. **Refresh files** updates the list without starting analysis. After updating an older backend, restart `pdse serve` to enable posture analysis. No Docker rebuild is needed.

### Standing posture analysis

1. Choose **Posture analysis** to see single-camera and **DUAL** sources. Choose **Photo** for a synchronized photo pair or a sequence of pairs. Choose **Video** for a recording. A complete saved fit keeps its source selectable when the capture is offline. Hidden resources stay hidden.
2. Choose a standing frame in **SKEL fit**. Each entry shows the frame, body, strategy (**Keypoints** or **Local point cloud**), template, version and fit ID suffix. The newest matching fit appears first. If none matches, save a fit in **Skeleton display** and refresh.
3. Click **Analyze posture**. PDSE reads the saved fit without running inference or fitting again. The report covers one person in one frame.

**Shoulders** and **Hips** show left-minus-right height (mm) and tilt (°). **Trunk** shows lateral and forward lean (°). **Head** shows forward offset from the shoulder midpoint (mm). Positive values mean left higher, leftward or forward from the person's perspective. All groups require the fit's embedded floor calibration. Head offset also requires a corrected head constraint. Each unavailable group shows a reason. Expand **Fit warnings** when present to check the original fit. See [measurement details](../3D-PDSE/README.md#standing-posture-measurements).

### Photo back-surface analysis

For **Back analysis**, choose a complete single-camera RGBD photo of one person facing away from the camera. The read-only **Keypoints JSON** field shows the file paired with the newest valid, visible masks group. Without masks, the newest matching JSON may still appear. Run photo inference if either file is missing. **Analyze photo** reuses both results, verifies their frame, timestamp and camera calibration, then extracts and aligns the back surface. **Analyze video** remains disabled for this method.

The four workflow panels start collapsed. Opening an unprocessed stage shows **Not loaded**. Stage entry opens the current panel and collapses the others; manual folding remains available. **Masks** displays compact original-RGB and depth-aligned person-mask previews side by side. **Calibrated back point cloud** shows green candidate points and gray remaining person points, **Back only**, **Show floor**, camera controls, n/p/d and quality, and a full-cloud JSON download. The preview shares the `+Y=-n` rotation and retains the camera origin. **Surface contours** displays backend height/depth polylines, a selectable horizontal depth profile, and torso-coordinate plots. **Estimated spinal surface line** displays supported path segments, optional curvature/depth candidates, observed/interpolated counts, coverage, and download. Rejected evidence keeps diagnostics with no substitute center line. Preview sampling does not change full backend geometry or exported artifacts.

PDSE saves the floor reference embedded in keypoints or, if absent, the latest accepted reference at analysis time. The source camera pose must match. Clothing and occlusion affect the visible surface, and the estimated line cannot establish vertebral anatomy. PDSE saves results and input references under `outputs/analyses`. Completed stages remain readable after failure, cancellation or a backend restart. Saved four-stage v2 runs reopen collapsed. Old two-stage records are unsupported. Progress uses shared job events and **Cancel analysis** uses the existing task controls. For initial setup see the [backend instructions](../3D-PDSE/README.md#photo-back-surface-analysis).

## Run

Use Node.js LTS (22.13+ or 24+) and npm:

```bash
npm ci
npm run dev
```

The browser sends PDSE requests to this Next.js application's `/api/v1/*` routes. Next.js forwards them to `PDSE_BACKEND_URL`, defaulting to `http://localhost:8000`. Set this server-side environment variable before starting Next.js when PDSE runs elsewhere, for example `PDSE_BACKEND_URL=http://192.168.1.20:8000 npm run dev`. Use an HTTP(S) origin without an API path, credentials, query, or fragment. Set the same value for production build and start. Browser preferences cannot override the upstream.

API calls, uploads, downloads, RGB previews, job SSE and calibration SSE share this proxy. Request and response bodies stream without whole-file buffering. When accessing the server through an SSH tunnel, forward only the Next.js port: `ssh -N -L 3000:127.0.0.1:3000 user@server`. The Next.js server must be able to reach PDSE; the browser needs no separate backend tunnel or backend CORS configuration.

Open <http://localhost:3000>. Run PDSE's optional HTTP service inside the existing SDK container in a separate terminal:

```bash
cd /workspace/3D-PDSE
apt-get update
apt-get install -y python3-pip
python3 -m pip install --upgrade 'pip>=21.3,<25.1'
python3 -m pip install -e '.[api]'
cmake -S . -B build -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build build -j2
PYTHONPATH=src python3 -m pdse serve --host 0.0.0.0 --port 8000
```

Publish Docker port `127.0.0.1:8000:8000` on the Next.js host for the default connection. Settings stores the resource directory, defaulting to `outputs`; the PDSE connection is configured on the server. That directory is relative to the PDSE repository root, not the frontend. Absolute paths must be visible inside the backend container. The service creates `outputs/json`, `outputs/videos`, `outputs/photos`, `outputs/masks`, `outputs/calibrations` and `outputs/analyses` but does not move existing files. Move existing output files manually using the commands in the PDSE README.

For SDK installation, Docker configuration, allowed filesystem roots, CORS origins, and endpoint details, see [3D-PDSE README](../3D-PDSE/README.md). A normal color-only MKV is not an RGBD input; recording/inference require the actual SDK/container hardware configuration.

The recording form and preview sit side by side on desktop and stack on narrow screens. Choose **Single** or **Dual** in the first field. **Video / Photo** changes the schedule. Check **Destination** at the bottom right before starting.

**Dual camera**. Stop the calibration preview first. In **RGBD recording**, choose **Dual** and check A/master and B/subordinate against the wiring. Initial selection prefers the latest calibrated pair among connected cameras. Use **Swap roles** or **Rescan cameras** if needed. Both streams default to 1080p, `NFOV_UNBINNED` and 15 FPS. Adjust shared exposure and B delay under **Camera and sync settings**. The live view shows both RGB frames and corrected timing together.

- **Video** records two MKVs under `outputs/videos/<name>_dual_<color>_<depth>_<fps>fps-<short-id>/`. Startup counts toward the duration. **Stop & save recording** closes both files and checks playback. Use `pairs.jsonl` to match frames across streams after frame drops.
- **Photo** captures synchronized RGBD pairs under `outputs/photos/<name>_dual_<color>_<depth>-<short-id>/`. **Photo count** counts pairs. **Stop photos** keeps complete pairs.
- **Jobs** reports the pair count, output path and matching calibration ID. PDSE checks both serials and factory calibrations in A/B order, including the color and depth modes. If no calibration matches, the raw session is still saved. Keep the mounts fixed and recalibrate after moving either camera.
- **Resources** lists each dual session once under **RGBD videos** or **RGBD photos**. The **DUAL** row shows synchronized pair counts and camera details. You can hide or restore it, download a ZIP or confirm **Delete session** for the whole group. Single-camera back analysis and the board selector keep their own lists.
- Navigation leaves recording running. Return to **RGBD recording** to resume preview or stop. With the existing dual-camera backend dependencies installed, restart PDSE to load the new routes.

**Single camera**. Start recording to view live RGB at up to 5 Hz. Preview and MKV writing share one camera capture process; the saved RGBD streams use the selected capture rate. Missing/stale frames clear the preview, and stopping a job stops preview requests. Rebuild the PDSE native adapter (ABI 3) and restart the service to enable this capture path.

**Photo mode** switches only the left-hand acquisition form, preserving the two-column layout and current color/depth selections. Set a photo name, **Capture interval** (0–300 seconds), **Photo count** (1–1000, default 1), color resolution and depth mode. After camera warmup the backend waits one interval before the first capture, then repeats at that interval using the same open camera. Each photo has a separate `outputs/photos/<name>_<color>_<depth>-<session-id>_0001/` directory, with numbering increasing for subsequent photos. Every folder contains `color.jpg`, `depth.raw`, `infrared.raw` and `metadata.json`. Jobs display captured/requested counts. **Stop photos** stops further acquisition and preserves complete photos. The last saved photo remains visible for 10 seconds after completion or stopping, then clears without deleting files. It is fetched once rather than polled. This extension needs only a backend restart when native ABI 3 is already built.

The inference page has one upload row. **Input type** changes its native chooser: **Photo** selects one local photo folder, **Video** selects an MKV file. There is no manual path field on this page. The input-type and RGBD recording selectors occupy equal-width columns. The selected folder is transferred as one group, validated by PDSE, and saved in a new `outputs/photos/<name>/` directory. Required files are checked before upload; the backend also verifies image data and calibration before publication. Single-camera photo inference submits one frame. **Refresh files** refreshes resources. Resources exposes **Upload file** for JSON, videos, photos and masks; choosing **RGBD photos** enables the same photo-folder flow. ZIP is an internal transfer format; users choose their folder directly. Download exports a complete photo group as ZIP; hiding stays in browser state and explicit deletion removes the group.

### Dual-camera inference

1. Open **RGBD inference**, choose **Video** or **Photo**, then select the **DUAL** session. A linked calibration is required for fusion. Use **Capture limit** to limit the number of synchronized pairs in a long video to stay within the 50 MB JSON limit. A value of zero processes the full recording. Photos include all saved pairs.
2. Click **Generate keypoints** once. PDSE runs K4ABT on both cameras, associates bodies, and saves one keypoint JSON plus separate A and B mask groups. Unmatched A observations stay visible. The JSON also preserves both original views.
3. Open **Keypoints display** and choose the result. The standard viewer shows fused joints relative to camera A, with floor alignment and a measured grid when the result includes `floor_calibration`. The inspector shows the original A frame ID. For a photo sequence, select a pair in the file list. **Skeleton display** accepts the same fused JSON for single-frame SKEL fitting and shows the matching RGB image from camera A.

In Resources, **Masks** uses the same list actions and a folder chooser. Select one complete `source-masks-id` folder containing `index.json` and its indexed `frames/*.raw.zlib` files. The transfer limit is 512 MiB of data and 65,535 files; the backend verifies layout, decoded sizes, checksums and body-index mappings before publishing a new uniquely named masks group. Source and keypoint references inside the index are preserved. Download exports the whole group as ZIP. **Delete masks** confirms removal of that group's index and frames; it leaves the source and keypoint JSON intact. Hidden and external masks references remain browser-local. Restart the backend after updating this Python resource code; no native rebuild is needed.

Tasks and resources are queried once on entry and once when a task finishes. A shared SSE connection supplies live progress and completion events, with one resynchronization after reconnection. Start/stop controls use their POST responses directly; there is no fixed job polling interval. Resource lists also refresh after uploads/deletion or explicit user actions. Edits made directly in the filesystem require Refresh or page re-entry. Restart the backend to expose `/api/v1/jobs/events` after updating this code. Live RGB preview requests remain separate and run only during active acquisition.

## Camera calibration

**Calibration** appears immediately before **RGBD recording** in navigation. Navigation labels stay on one line. All pages use the compact Keypoints-style heading: a small eyebrow above an 18px title and 12px description on the same baseline, wrapping when needed. Build PDSE's `pdse_k4a` and `pdse_geometry` targets in the existing container, then restart its backend in the normal Microsoft SDK environment. See the [backend calibration instructions](../3D-PDSE/README.md#imu-assisted-floor-calibration). There are no new npm dependencies. The container uses no display window for this workflow.

### Floor reference

Select **Start camera** to see current acceleration (m/s²), angular velocity (rad/s), timestamps, and camera tilt relative to gravity. The 3D view supports orbit, Shift-drag pan, wheel zoom, front/side/top presets and reset. Its initial zoom is reduced, and the first valid cloud, presets and **Reset view** fit the complete displayed scene while retaining the camera coordinate reference. Live updates preserve manual view adjustments. It displays a bounded cloud of up to 4,000 depth points, camera axes and the backend gravity direction. On desktop, the viewport aligns with the combined camera/IMU cards; calibration controls and saved results share the next row. Tilt compares camera default down (+Y) with gravity; it does not compare the optical axis.

Fix the camera with a broad floor patch visible, then select **Calibrate floor (10 s)** and keep it stationary. Live data continues while PDSE fits the samples. An accepted result shows calibrated tilt, unit up normal `n`, point `p` in mm, `d` in mm, fit RMS, and accepted-frame count. The equation is `n dot x + d = 0`, with `d = -n dot p`. PDSE saves an immutable JSON file in the configured resource directory's `calibrations/` folder; **Download JSON** exports the last accepted attempt in the session. While that pose remains valid, the preview aligns **+Y with -n (down)** and rotates points, the grid and axes together. The display frame is right-handed, keeps the camera origin, and takes its horizontal heading from the camera; it does not provide a compass heading. For a unit normal the displayed floor lies at `Y = d` mm. Reset and presets keep this alignment. Original point data, n/p/d, tilt measurements and downloads retain depth-camera coordinates. If orientation no longer matches, the preview returns to camera coordinates and hides the saved grid. Failed windows show reasons without replacing the last accepted result.

Stop the camera before recording. Leaving this page requests camera closure; a session expires after ten minutes. Disconnected or stale streams clear current values and points. Recalibrate after any camera movement, including translation. Live tilt assumes a stationary camera. Single-camera inference snapshots the latest accepted reference into new keypoint JSON; original model positions remain in depth-camera coordinates. Single-camera results without an embedded reference use the latest saved reference for preview, so their camera pose must match that calibration. Fit residuals do not establish absolute accuracy. Accepted files persist and remain discoverable after a backend restart, while session history is backend memory.

### Dual-camera preview and pairing

Open **Calibration → Dual camera** with two wired Femto Bolts connected to the same host. See the [PDSE setup and USB troubleshooting guide](../3D-PDSE/README.md#dual-camera-capture-and-calibration) for the native bridge and sync hub.

The page scans for cameras on entry and after preview stops. If you reconnect a camera while idle, select **Rescan cameras**. The page keeps each connected camera in its assigned role by serial number even if the SDK changes its index.

1. Check the A (master) and B (subordinate) dropdowns above **Start camera** against the sync wiring. Each option shows the SDK index and serial number. The first two distinct devices are preselected. Each dropdown disables the other role’s device. Use **Swap roles** to reverse the pair. Starting a preview requires two distinct devices.
   The top right of **RGB preview** shows the fixed settings even before startup. Both cameras use 1080p color, `NFOV_UNBINNED` depth, 15 FPS and a ±1000 µs skew tolerance. **Camera and sync settings** lets you adjust only **Exposure** (default 8,000 µs) and **B delay** (default 160 µs).
2. Select **Start camera**. **STARTING** can last several seconds while the cameras open. **UNPAIRED** means both views are available but the frames have not passed the timing checks. **PAIRED** means they passed. **WAITING** indicates that the page needs a fresh snapshot.
3. Under **Corrected skew**, read the **Depth** and **RGB** values in µs. Each is B’s timestamp minus A’s timestamp minus the configured B delay. A positive value means B’s corrected timestamp is later than A’s. If frames remain unpaired, check the roles, sync cables and B delay.
4. **Point cloud preview** stays below **RGB preview**. Live points appear automatically once PDSE has matching extrinsics and valid synchronized depth data from both cameras. Both RGB feeds remain visible during point-cloud inspection.
5. Keep the preview running for board capture or select **Stop camera** to release the devices. Leaving the view stops a preview opened here. A preview alone expires after ten minutes and saves no sequence.

#### Leveling during extrinsic calibration

**Calibrate sequence** also measures level when the selected master A matches the board sequence’s master serial number. Keep A fixed with a broad patch of floor visible for about 10 seconds while PDSE samples its IMU and depth data. If the mounts have stayed fixed, you can reuse a saved board sequence.

PDSE saves a valid `level` only in the new extrinsic calibration result. The board sequence and single-camera floor history stay unchanged. **Start camera** uses the latest matching extrinsics and any level saved with them. Opening the cameras takes no new level measurement.

- `floor` levels both clouds with +Y down and draws the measured floor grid.
- `gravity` uses the IMU to correct tilt without a floor height or grid.
- If leveling is unavailable, the preview indicates that the clouds remain in camera A coordinates. Extrinsic calibration can still succeed.

Leveling affects only the display. Both point sets remain in camera A coordinates. The initial view and **Reset view** use **Front**.

#### Board capture and extrinsic calibration

1. In **Board capture**, download **ChArUco PDF**. Print the 7 × 5 board at actual size on A4 landscape, mount it flat and measure the printed square size. Keep both cameras fixed throughout capture and calibration.
2. Set **Sequence name** (default `dual`), **Pair count** (5–40, default 12) and **Interval / s** (default 2). Once the selected cameras show **PAIRED**, select **Capture RGBD pairs**. Vary the board’s angle, distance and position between shots. Hold it still in both views for each pair.
3. Capture uses the same open cameras. The saved board sequence retains both factory calibration IDs and is independent of any extrinsics used for preview. Leaving this view lets the sequence finish. **Stop camera** ends it early and keeps completed pairs. Calibration needs at least five usable pairs.
4. Once idle, choose the saved **Board sequence** in **Extrinsic calibration**. Enter the actual **Measured square / mm** (default 35) and select **Calibrate sequence**. You can follow progress or cancel. On success, check the reprojection RMS in pixels, baseline in mm, and used and rejected pair counts. Download the saved calibration via **Extrinsics JSON**.
5. After a calibration submitted on this page succeeds, VisualPanel rescans the cameras. Preview starts automatically with the previous settings if the selected serial numbers match the board sequence in A/B order. The cameras stay off if the pair differs, calibration fails or is cancelled, or you leave the page. Browsing history alone never starts preview. Use **Start camera** for manual startup.
6. Live preview loads the newest valid calibration matching both serial numbers and factory calibration IDs in A/B order. In **Point cloud preview**, use **Live clouds** to choose **A and B**, **A only** or **B only**. The legend identifies **A · Master** and **B · Subordinate**. Orbit the view, select a preset or use **Reset view**. Recalibrate after moving either camera.

Use **RGBD recording → Dual** for subject capture. Quantitative point-cloud overlap checks are available through the [PDSE API](../3D-PDSE/docs/impletement/architecture.md#dual-camera-workflow).

## File ownership and browser state

- Resource enumeration, reading, uploads, camera recording, inference, and actual deletion run in PDSE.
- **Remove from list** persists hidden resource IDs only in this browser. **Restore** makes them visible again.
- External JSON, MKV, photo-folder and masks-folder references store backend-visible paths only in this browser. Adding a reference inspects the input without copying it or registering it on the backend.
- **Delete file** shows the exact path and requires confirmation. The backend deletes that file, subject to allowed-root and active-job checks; references can refer to files outside `outputs`, so confirm the displayed path carefully.
- Backend operations create no hidden/reference database. Browser metadata is scoped to service URL and resource directory. Job history is server memory only.
- Local JSON files can also be opened without uploading. These in-memory imports must be manually reopened after navigation/reload. Directory resources are discovered again automatically.

## Verification

```bash
npm run lint
npm run typecheck
npm run build
npx playwright install chromium
npm test
```

The suite includes pure parser/geometry tests and browser tests with mocked API/SSE responses. It covers resource discovery, time alignment, references/hiding, exact delete requests, photo/MKV/masks transfer, acquisition/inference controls, floor calibration, dual-camera preview, pairing status and cancellation, all four photo-analysis stages, settings, and narrow layouts. SKEL tests cover request identity, history, cancellation, OBJ indices, depth-camera and calibrated projections, point selection and playback changes. Backend tests separately exercise temporary files and simulated SDK processes.

The full suite also requires `python3` and a sibling `../3D-PDSE/src` checkout: `tests/masks.spec.ts` invokes the backend's standard-library mask validator against the browser-generated ZIP. No running backend or SDK is needed for that transfer-contract test. This is a test dependency; the deployed frontend communicates with PDSE through HTTP rather than importing its Python source.

`npm test` uses `playwright.config.ts` and defaults to `http://127.0.0.1:3010`. Outside CI, Playwright reuses a frontend at the configured URL or starts a development server if none is available. Set `PDSE_BROWSER_PATH` to use an installed Chromium executable. `npm run format` formats source and tests.

To run calibration tests against a local frontend on port 3000, set `PDSE_TEST_URL` when running the tests.

```bash
PDSE_TEST_URL=http://localhost:3000 npm test -- tests/calibration.spec.ts
```

`tests/calibration-parser.spec.ts` tests the parser directly. Browser fixtures simulate API/SSE responses, including stream loss and navigation cleanup.

`tests/proxy.spec.ts` checks the proxy handlers directly with mocked upstream fetches and Web Streams. It covers same-origin URLs, binary uploads/downloads, SSE delivery before EOF, stream/request cancellation, backend errors, download metadata, redirects, and browser-origin validation.

## Test reference

Browser tests use `public/samples/femto-bolt-keypoints.json` as a reference fixture. The viewer provides local JSON import without a dedicated sample-loading action. It derives from the validated 266-capture Femto Bolt CPU recording (158 captures with bodies, 108 without). Positions are rounded to two decimal places and unused orientations omitted. Unavailable confidence is displayed as unknown; full user imports retain their original values for export.

## Design

- [Features](docs/design/features.md)
- [Features (Chinese)](docs/design/features_zh.md)
- [Visual design](docs/design/visual.md)
- [Architecture](docs/impletement/architecture.md)

Inference, skeleton estimation, and analysis remain PDSE responsibilities. This frontend preserves identifiers, timestamps, quality, joint definitions, and camera-coordinate metadata.

## License

This project is licensed under the [MIT License](LICENSE). Third-party dependencies remain subject to their respective licenses.
