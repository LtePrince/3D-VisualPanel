# 3D-VisualPanel Functional Design

## 1. Purpose and Goals

3D-VisualPanel is the visualization frontend for 3D-PDSE. It supports RGBD acquisition, keypoint inspection, single-frame SKEL fitting, floor calibration, dual-camera preview and extrinsic calibration, back-surface analysis and standing posture measurements.

This document defines current features and future interaction goals. Synchronized camera/keypoint overlays, real-time human analysis, and trajectory/metric dashboards remain planned. The [Chinese version](features_zh.md) is maintained alongside this document.

### Current Implementation Scope

- Connect through the Next.js server's PDSE proxy and configure the resource directory, defaulting to backend `outputs`. The backend address is deployment configuration, not a browser preference. Discover JSON, RGBD video, complete photo folders, masks, saved floor references, and persisted photo-analysis runs through their backend endpoints.
- Keypoints display lists keypoint JSON files, supports references to backend-accessible paths and opens local files directly.
- Play, seek and step through keypoints. Inspect joint coordinates, confidence and validity across results.
- Skeleton display asks PDSE to estimate SKEL shape and pose from a photo or a paused recording frame. Saved fits can be reopened for comparison.
- Record RGBD MKV or capture interval photo sequences through PDSE, sharing an RGB preview with acquisition. A photo is a complete RGB/depth/IR/metadata folder.
- Upload or select RGBD videos/photos, invoke CPU/CUDA offline inference, inspect processed captures and separate mask output, and cancel inference.
- Start/stop a calibration session, display IMU/depth points, request a stationary floor estimate, and inspect/download accepted backend results.
- Check dual-camera synchronization, capture ChArUco pairs, estimate camera extrinsics and inspect both live point clouds alongside the RGB feeds.
- Analyze one inferred RGBD photo through Masks, Calibrated back point cloud, Surface contours, and Estimated spinal surface line stages, including rejection diagnostics and saved-run reopening.
- Inspect shoulder, hip, trunk and head measurements from a saved SKEL fit of a photo or video frame.
- Manage JSON, video, photo, and masks resources through download, browser-local removal/restoration/references, and confirmed backend deletion. Accepted calibrations, saved SKEL fits and surface analyses appear in their own views.
- Keep hidden entries and references in browser storage. PDSE stores no corresponding registry and performs actual resource I/O and deletion.

Pure RGB inference, continuous RGB/depth playback, calibrated 2D overlays, real-time human analysis, video surface analysis and fusion, multi-frame body shape estimation, posture classification and trajectory metrics remain planned.

## 2. User Workflow

The sidebar lists **Calibration**, **RGBD recording**, **RGBD inference**, **Keypoints display**, **Skeleton display**, **Analysis**, **Resources** and **Settings** in that order. `/` redirects to `/keypoints-display`.

Choose a resource directory and calibrate the fixed camera if needed. Capture or upload RGBD data, run offline inference and inspect the keypoints and masks. Fit a standing frame for posture measurements or analyze the back surface of a single rear-view photo. Opening a local keypoint JSON requires no backend. Selecting an input does not start a task.

The following end-to-end workflow remains a goal for future RGB and real-time extensions:

1. Connect to the 3D-PDSE service and inspect available devices, input types, and analysis capabilities.
2. Select the RGB or RGBD path, open a live camera, or submit offline images, videos, or RGBD recordings.
3. Check images, device status, and required data conditions; select analysis features and start a task or session.
4. View original images, 2D keypoints, 3D skeletons, posture states, and relevant metrics synchronously.
5. End acquisition or analysis, replay specific frames and time intervals, and inspect or export results.

The keypoint, skeleton and analysis views each use one input at a time. Both keypoint and skeleton views support choosing a person in a multi-person frame. Back-surface analysis requires one unambiguous tracked person.

## 3. Input and Session Management

### 3.1 Current Acquisition and Inference

- Choose **Single** or **Dual** before entering a capture name. Choose **Video** or **Photo** to set the schedule. Preserve separate stream settings for each camera mode and validate depth/FPS combinations. Show **Destination** at the bottom right.
- In dual mode, prefer the newest calibrated pair of connected devices for the initial role assignment. Support manual selection and swapping with distinct serial numbers. Display paired RGB, corrected skew and synchronized counts. A video saves two MKVs plus a pair index. Interval photography saves complete A/B photo groups. **Jobs** shows the output path and matching calibration ID when available. Photo pairs stay separate from board sequences.
- **Resources** groups each dual session into one **DUAL** entry under RGBD videos or RGBD photos. Users can hide, restore, download or delete the entire group. Back analysis accepts single-camera inputs only.
- Preview RGB during acquisition. After a single-camera photo sequence, show its last saved RGB image until the backend preview deadline. Missing/stale frames clear the preview.
- Select Photo/Video on RGBD inference. Upload one complete photo folder or MKV, or select an existing resource. Single-camera photo inference processes one frame. A calibrated **DUAL** session runs both K4ABT trackers and associates people automatically. **Capture limit** counts synchronized video pairs. Dual photos include every saved pair. PDSE publishes one fused JSON and separate A and B mask groups.
- Show task progress through shared job SSE, with snapshots on entry, reconnect, completion, and explicit actions rather than fixed job polling. Recording, photography, inference, calibration, SKEL fitting and surface analysis share one active job slot on PDSE.

### 3.2 Current Floor Calibration

Start/stop one backend camera session and show acceleration, angular velocity, source timestamps, camera default-down (+Y) tilt relative to gravity, and sampled depth points. A ten-second static request returns backend quality/rejection feedback and, if accepted, an up-facing normal `n`, point `p` in mm, `d` in mm, calibrated tilt, and a JSON download.

Leaving the page requests camera closure. Stream loss clears live readings and points; orientation mismatch hides the accepted floor grid. PDSE saves accepted references independently of browser preferences. The frontend displays coefficients and rotates preview coordinates; it does not fit planes or modify original skeleton data. Recalibrate after any camera movement, including translation, which the live tilt check cannot detect.

### 3.3 Dual-Camera Preview, Pairing and Calibration

Opening **Calibration → Dual camera** or stopping preview scans for connected cameras. Use **Rescan cameras** after changing USB connections while idle. The dropdowns above **Start camera** show each camera’s SDK index and serial number. The first two distinct cameras are assigned to A (master) and B (subordinate). Later scans preserve roles by serial number even when indices change.

Each dropdown disables the other role’s camera. Use **Swap roles** to match the sync wiring. **Start camera** stays disabled until two distinct cameras are selected. Connect both wired Femto Bolts to the same host.

The top right of **RGB preview** shows the fixed settings even before startup. Both cameras use 1080p color, `NFOV_UNBINNED` depth and 15 FPS. The skew tolerance is ±1000 µs. **Camera and sync settings** lets you adjust only the shared **Exposure** and **B delay**.

**STARTING** covers the wait for both cameras. Once both RGB views arrive, the page displays them together. **UNPAIRED** and **PAIRED** report whether the frames passed the timing checks. **WAITING** indicates a fresh snapshot is needed. Under **Corrected skew**, **Depth** and **RGB** show signed time differences in µs, calculated as B minus A minus the configured B delay.

In **Board capture**, download **ChArUco PDF**, print at actual size and measure one square. Set **Sequence name** (default `dual`), **Pair count** (5–40, default 12) and **Interval / s** (default 2). **Capture RGBD pairs** requires a live synchronized preview from the selected cameras. It starts a sequence on the same open cameras. Keep the cameras fixed and vary the board pose between shots.

A preview alone lasts up to ten minutes, saves no sequence and stops when leaving this view. Once capture starts, it continues after navigation. **Stop camera** releases both devices and keeps any completed pairs.

While idle, choose a saved **Board sequence** with 5–40 pairs in **Extrinsic calibration**. Enter the actual **Measured square / mm** (default 35) and select **Calibrate sequence**. Follow progress or select **Cancel calibration**. On success, review the reprojection RMS, baseline and counts of used and rejected pairs. Expand **Rejected pairs** for individual reasons when available. **Extrinsics JSON** downloads the saved camera extrinsics.

After a calibration submitted on this page succeeds, VisualPanel rescans the cameras. Preview starts automatically with the previous settings if the selected serial numbers match the board sequence in A/B order. The cameras stay off if the pair differs, calibration fails or is cancelled, or you leave the page. Browsing history alone never starts preview. Use **Start camera** for manual startup.

Board sequences retain the two factory calibration IDs independently of previous extrinsics. Each saved calibration identifies its source sequence through `capture_id`. For live preview, PDSE automatically selects the newest valid extrinsics matching both serial numbers and factory calibration IDs in A/B order. Recalibrate after moving either camera.

When master A’s serial number matches the saved sequence, **Calibrate sequence** includes its `master_index`. PDSE collects about 10 seconds of IMU and depth data from A. Keep A stationary with the floor visible. An unchanged setup can reuse an existing sequence. Omitting `master_index` runs the offline extrinsic solve only. A failed level measurement still allows a valid extrinsic result.

Only the new extrinsic result stores a valid `level`. The board sequence and single-camera floor history remain unchanged. Preview startup reads the latest matching result without measuring again. Both clouds share a display rotation with +Y down. `floor` adds a measured grid and `gravity` corrects tilt only. Without a valid level, the viewer indicates that the clouds remain in camera A coordinates. **Front** is the initial and reset view.

**Point cloud preview** stays below **RGB preview** and automatically replaces its placeholder with live points once matching extrinsics and valid synchronized depth data from both cameras are available. Use **Live clouds** to display **A and B**, **A only** or **B only**. The legend identifies **A · Master** and **B · Subordinate**. Orbit, view presets and **Reset view** affect only the point cloud. Both RGB feeds remain visible. Quantitative overlap checks are available through the PDSE API.

### 3.4 Planned Session Extensions

- Show backend connectivity, available features, and unsupported capabilities, avoiding controls that suggest unavailable operations can be executed.
- Support selection of RGB and RGBD input paths, distinguishing live acquisition, offline images, and offline videos or recordings.
- Show available cameras and connection states; provide operations to open cameras, start analysis, stop analysis, and end sessions.
- For RGBD inputs, show whether color and depth are available and correspond, and whether calibration information meets the analysis requirements.
- Submit offline tasks, display progress and completion states, support cancellation, and explain failures.
- Clearly distinguish previewing, acquiring, analyzing, and replaying states.

## 4. Synchronized Images and Detection Results

### 4.1 Image Display

The acquisition page previews RGB and the last captured photo. Analysis shows the original photo beside its depth-aligned mask. **Skeleton display** offers a collapsible, resizable RGB preview of a photo or paused frame. A saved fit requests its own original capture. If the source is missing or the frame ID, timestamp or camera calibration differs, the preview shows **RGB unavailable**. Failed requests can be retried.

- Show live or offline color images with optional person boundaries, keypoint names and positions, and skeleton connections.
- Provide visibility controls for keypoints, connections, labels, and quality markers.
- Support depth previews for RGBD scenes. Clearly distinguish visual depth previews from actual depth measurements.
- Show the input source, image time, and necessary frame information for locating observations.

### 4.2 Synchronization Rules

Current playback follows keypoint capture timestamps. Photo analysis checks original frame identity and backend input association, while live calibration has its own timestamped stream. The following rules also govern future live pose and media synchronization; those workflows are not implemented merely because live acquisition/calibration exists.

- Associate images, keypoints, skeletons, and metrics using backend-provided task/session identities, frame identities, and acquisition timestamps.
- Overlaid results must correspond to the displayed frame. If results have not arrived, show a waiting or no-result state.
- The 3D view, metric panels, and trajectory cursors follow the selected frame or time position.
- When analysis is slower than acquisition, show analysis latency or dropped-frame states explicitly. Historical results must not appear to describe the current image.
- Paused inspection or offline seeking can freeze the corresponding image and analysis results. Clearly indicate whether acquisition continues.
- After disconnection, stopping, or data interruption, do not display a retained skeleton as though it were still updating live.

## 5. 2D and 3D Skeleton Visualization

Current Keypoints display provides timestamp-based video-result playback and static photo-result inspection, body/joint selection, confidence/validity, orbit/pan/zoom, front/side/top presets, JSON export, and viewport PNG export. Missing-body frames clear the skeleton. Recording metadata and capture details occupy separate columns. Photo metadata appears once in the right-hand **Current photo** section.

Dual results use the same file list, viewport and controls. For a photo sequence, select a synchronized pair in the file list. The inspector shows the original A frame ID. Fused joints are stored in camera A’s depth coordinates. The preview keeps camera A at the origin and uses the original axes when the file has no floor reference.

For both modes, align the preview to the `floor_calibration` embedded in the loaded JSON. Only single-camera results without an embedded reference use the latest accepted calibration with a pose-match warning. Drawing, picking and Inspector coordinates use the same floor-aligned rotation with +Y opposite `n`, the camera origin retained, and the grid centered at rotated `p` at Y=`d` for a unit normal. Without a reference, retain depth-camera coordinates and the explicitly uncalibrated Y=1200 mm grid. Export preserves the original model positions and embedded reference.

**Skeleton display** (`/skeleton-display`) requests a single-frame SKEL fit from PDSE using a saved `pdse.keypoints.v1` file with confidence and validity for all 32 K4ABT joints. A new fit requires CUDA on PDSE. Select a photo or pause a recording. Choose a person if the frame contains several, then select an available model version and gender template.

- **SKEL FIT → Strategy** defaults to **Keypoints** for both camera modes. Dual inputs use the fused joints and camera A’s recorded frame and body IDs. **Local point cloud** starts from that fit, keeps body shape fixed and adjusts pose using nearby depth points. It requires usable depth data. **Direct depth fitting** remains disabled.
- **Fit skeleton** starts the fit. **Cancel fit** remains available after seeking. Changing the source, frame or person clears the displayed fit. A completed job opens automatically only if the selection still matches.
- **Refresh** reloads the current backend JSON, floor references, available models and saved fits. If the file content changes at the same path, the previous body and fit selections clear. They persist when the content is unchanged. A failed reread removes the stale preview. The panel distinguishes a failed model request from an empty model list. Use **Refresh** to retry.
- **Skeleton files** lists saved fits in the resource directory. Open them while playback is paused, even if model weights are unavailable. **Current source** requires matching file content, frame ID, timestamp and body ID. A **Saved snapshot** uses its own observations and hides the current timeline. While the snapshot loads or if it fails, the viewer hides the current person's joints and RGB. Select the same entry again to return to keypoints.

**Display layers** toggles confidence-coded K4ABT points, the 24 SKEL joints, bone connections, skeleton and skin wireframes, residuals and the reference grid. **Point cloud A** (blue) and **Point cloud B** (pink, dual only) are independent overlays, off by default. Select a person in a photo or paused recording to load points on demand. Changing visibility does not change the fitting strategy. Selecting a mapped joint shows its final error in millimeters. Layer choices persist across source changes on the page. Export the fit as JSON or the viewport as PNG.

The viewer uses WebGL2 for wireframes. If initialization or mesh upload fails or the browser loses the WebGL context, the viewer switches to CPU rendering and shows **CPU** in the upper left. Both wireframes retain floor alignment, camera controls, joint selection and PNG export. Dense meshes can be slower to navigate. The viewer can resume WebGL2 when the browser restores the context.

**Fit quality** stays at the bottom left. It is disabled until a fit loads, then displays the final position RMSE. Click to open a scrollable dialog. Loading a fit never opens the dialog automatically. **×** and **Esc** close it and return focus to the button.

The **Local point cloud refinement** section identifies the contributing views and whether the solver accepted the change or retained the keypoint fit. It compares weighted joint RMSE at the end of keypoint fitting with the saved pose. A separate table shows surface RMSE and correspondence counts overall and by region.

The report compares overall and per-joint position errors against SDK observations in millimeters. It includes changes, final X/Y/Z residuals in the depth camera frame, the position constraint count, optional pelvis diagnostic, stop reason and warnings. New v2 results also report signed shoulder width error (fit minus SDK), shoulder midpoint error, ten shape coefficients, segment lengths or template fallback reason, angular errors in degrees, and the initial and final values of all 46 pose angles in radians. Check the active parameters, freeze reasons and per-stage losses and iterations. PDSE chooses constraints from available observations. The viewer accepts older fixed-template v1 results and shows only the data recorded for them. Unobserved joints remain model estimates.

When PDSE corrects the head target to account for different joint definitions, the head error and residual line use that target. **Joint errors** shows the X/Y/Z offset from SDK `HEAD`, the raw distance between the two head markers after fitting, and the landmarks used. Selection keeps both markers in place.

The following requirements cover current 3D inspection and planned 2D, body-segment and extended-skeleton views.

- The 2D view shows how keypoints and skeletons correspond to the original image, with zoom for local inspection.
- The 3D view shows the head and neck, torso, pelvis, and limbs, supporting rotation, zoom, pan, and view reset.
- Provide common front, side, and back views, with coordinate axes and spatial directions.
- Identify the coordinate system, units, and scale status of 3D results, distinguishing body-relative positions from camera or scene positions.
- Show keypoint names, coordinates, and quality information; allow selection of individual keypoints or body segments for details.
- Give missing, low-confidence, completed, and model-estimated points or structures distinguishable styles and legends.
- Support visibility controls for backend-provided extended joints, pelvic orientation, trunk axes, spinal reference lines, and related structures.
- Skeleton definitions, left/right semantics, and connections follow system output conventions rather than frontend guesses.

## 6. Back and Posture Analysis

**Analysis** defaults to **Photo** and **Back analysis**. The first row selects input type and source. The second selects **Analysis method** and shows either **Keypoints JSON** or **SKEL fit**. Photo and Video remember separate sources. Selection and **Refresh files** never start analysis.

### 6.1 Current Photo Surface Workflow

**Back analysis** uses a complete RGBD photo folder. The read-only **Keypoints JSON** field reflects automatic matching of the newest valid, visible masks group and its paired JSON. The workflow identifies missing masks or keypoints. Both are required. **Analyze video** remains disabled for this method.

**Analyze photo** starts four sequential backend stages:

| Stage | Frontend presentation |
| --- | --- |
| Masks | Original RGB and depth-aligned selected-person mask, with source/frame/body association |
| Calibrated back point cloud | Visible back candidate and remaining person points, Back only/Show floor controls, frozen floor n/p/d, quality, and full-cloud download |
| Surface contours | Height/depth polylines, a selectable horizontal depth profile, and torso-coordinate depth plots |
| Estimated spinal surface line | Depth/curvature-supported segments, optional candidates, coverage and observed/interpolated counts, rejection diagnostics, and JSON download |

Panels start collapsed, open on stage entry, and allow manual folding. Cancel analysis uses the shared task controls. Earlier completed results remain accessible after later rejection/failure/cancellation. Saved four-stage v2 manifests reopen after service restart; old two-stage records are unsupported. Stage artifacts load on expansion, and input controls lock during the selected analysis.

PDSE validates the photo, masks and keypoints, frame and timestamp, camera calibration, reliable torso joints and one clearly tracked person facing away from the camera. It uses the floor reference embedded in the keypoints or the latest accepted reference at analysis time. The saved manifest retains the calibration source and warnings. The workflow shows stage status, errors and available results.

Clothing and occlusion affect the visible surface. The estimated line cannot establish vertebral anatomy. Insufficient evidence yields explicit rejection with no center-line fallback. Video surface fusion and anatomical accuracy validation remain future work.

### 6.2 Standing Posture

**Posture analysis** includes single-camera and **DUAL** sources. Both a single synchronized photo pair and a sequence of pairs appear under **Photo**. **Back analysis** lists only single-camera sources.

Posture analysis lists completed SKEL fits matching the selected photo or video by input type and exact source path, newest first. A complete fit keeps its source selectable even when the original capture is offline. Hidden resources stay hidden. **SKEL fit** identifies the frame, body, strategy (**Keypoints** or **Local point cloud**), gender template, version and fit ID suffix. Select a standing frame and click **Analyze posture**. A missing fit disables the action.

Selecting **Posture analysis** immediately shows all seven measurement rows in four groups. Missing values display `-` and measured zeros remain numeric. Changing the fit resets the values to `-`.

PDSE measures one frame from the saved fit using only its embedded floor calibration. **Shoulders** and **Hips** each show left-minus-right height (mm) and tilt (°). **Trunk** shows lateral and forward lean (°). **Head** shows forward offset from the shoulder midpoint (mm) and requires a constrained, aligned head centre. Positive means left higher, leftward or forward from the person's perspective. Once analysis completes, the report counts available groups out of four and explains each unavailable group. Expand **Fit warnings** to review any warnings from the fit. Changing the method clears the report.

### 6.3 Planned Classification and Motion Metrics

- Show posture and action classifications, joint angles and additional bending metrics.
- Each metric shows its name, value, units, and validity, with access to its definition, reference plane, and applicability.
- Highlight relevant body segments together with metrics to clarify what is being measured.
- Support keypoint trajectories, time-varying metric curves, and selection of analysis intervals.
- Show backend-provided interval statistics such as the proportion of valid data and maximum range of motion.
- Clearly name and identify the provenance of surface posture, model-estimated skeletal results, and validated medical metrics. The interface does not generate diagnoses or rename research metrics as clinical metrics.

## 7. Playback, Recording, and Export

Current playback controls operate on keypoint JSON timestamps, not recorded RGB/depth media. Photo results are static; live acquisition is controlled separately. JSON export preserves source data, and PNG export captures the 3D viewport. Surface artifacts are downloaded from PDSE. Local imports stay in memory during **Refresh**. Reopen them after leaving the page or reloading the browser.

Resources has separate JSON, video, photo, and masks views. Photo/masks uploads select complete folders; downloads return whole-group ZIPs. Remove from list, restore, and external references affect browser storage only. Confirmed deletion calls PDSE with the exact file/group path. Deleting masks preserves source and keypoints. PDSE provides separate endpoints for saved calibrations, SKEL fits and surface analyses.

Saved synchronized media sessions, interval metric export, and the remaining media-playback requirements below are future extensions:

- Open completed tasks or saved sessions and restore the correspondence among images, skeletons, metrics, and timelines.
- Support play, pause, seek, frame stepping, and playback-speed adjustment for videos and RGBD recordings.
- Selecting a frame or interval synchronously updates images, the 3D view, metric details, and curve positions.
- Support saving inspection screenshots and exporting backend-provided keypoints, trajectories, and metrics while retaining task and timing information.
- Allow inspection of execution configuration, model versions, skeleton definitions, and data quality for comparison and reproducibility.
- Raw image or depth recording depends on session settings and backend capabilities. The frontend clearly shows whether recording is active and where data is saved or available for download.

## 8. Status Feedback and Error Handling

Current views distinguish loading, service failure, active/stopping/completed/failed/cancelled jobs, no body, missing depth, stale calibration data, and rejected surface evidence. They show processed captures, acquisition/photo counts, and backend quality where available. Live pose-analysis frame rate, latency, and trajectory discontinuity feedback remain planned.

- Show service and device connectivity, acquisition status, task progress, and session states.
- Show available acquisition and analysis frame rates, result latency, and valid detections, distinguishing acquisition performance from inference performance.
- Explicitly report no person, a person outside the field of view, occlusion, low-quality results, and missing RGBD data.
- Explain service unavailability, camera disconnection, unsupported inputs, and task failures in understandable terms, with actionable recovery controls.
- After reconnection or input changes, clear or isolate old session results to prevent cross-session mixing.
- Show progress for lengthy operations and support cancellation where the backend permits it.

## 9. Responsibility Boundary with 3D-PDSE

| Feature | Responsible system |
| --- | --- |
| Device acquisition, input validation, and calibration information handling | 3D-PDSE |
| Body masks, depth projection, back-surface extraction, contours, surface-line estimation, and analysis quality | 3D-PDSE |
| Keypoint detection, pose recognition, and skeletal estimation | 3D-PDSE |
| Trajectory, angle, and bending-metric computation and analysis quality assessment | 3D-PDSE |
| Task/session analysis results and raw recording management | 3D-PDSE |
| Input selection, task operations, and execution status display | 3D-VisualPanel |
| Image overlays, 3D skeletons, curves, and playback interaction | 3D-VisualPanel |
| Display coordinate transforms, browser preferences, hidden entries, and external path references | 3D-VisualPanel |

The browser calls same-origin Next.js API routes, which forward to the 3D-PDSE FastAPI service using a server-configured backend address. API operations, file transfers, previews and SSE use this path; SSH access requires only the frontend port. The proxy performs transport only, preserving original bodies and error statuses. Both systems agree on tasks, sessions, frames, timestamps, coordinate systems, units, skeleton versions, and error states; the frontend uses these contracts for synchronized presentation.

The frontend and detection system are maintained in separate repositories and can run and evolve independently. Keypoint inference, skeletal fitting, and medical metric computation are not reimplemented in the frontend.

## 10. Feature Acceptance Criteria

### 10.1 Current Scope

The current workflows meet the following functional scope:

- Resource discovery, hiding/references, complete photo/masks transfer, exact-path deletion confirmation, and settings persistence preserve the frontend/backend ownership boundary.
- Video keypoint playback and static photo inspection preserve timestamps, topology, bodies, quality, no-body states, common scale, view state, and original JSON export. Only single-camera results can fall back to a saved floor reference. Display transforms preserve the original result.
- Single-frame SKEL fitting supports cancellation and reopening saved results. Changing the input or encountering a failed snapshot must never display another person's joints or RGB as the selected fit.
- Video recording and interval photography share RGB preview and expose correct stop/save behavior, photo counts, stale-frame cleanup, and task errors.
- Photo/MKV inference separates transfer progress from processed captures, exposes CPU/CUDA choices and cancellation, and refreshes resources after completion.
- Calibration shows actual timestamped IMU/depth updates, collection/fitting/rejection/acceptance, units and original n/p/d, and releases its session on stop/navigation. Stream loss removes live data.
- Back analysis checks photo inputs through PDSE, shows all four stages and cancellation, preserves completed artifacts and rejection diagnostics, and reopens persisted v2 results.
- Posture analysis accepts a saved photo or recording fit, preserves the source frame and body, and distinguishes unavailable groups from zero measurements.
- General tasks use shared SSE and action/completion snapshots; live calibration uses a separate scoped stream. No fixed idle job polling is introduced.
- Automated checks cover parsers, display geometry, mocked browser/API behavior, and resource-transfer contracts.

### 10.2 Planned Scope

Future RGB analysis, synchronized overlays, live human analysis, video surface fusion, multi-frame body shape estimation and general motion metrics retain the following goals.

- Both RGB and RGBD analysis can be started through the interface, with clear input and execution states.
- Live or offline images and keypoint overlays correspond to the same frame, with synchronized 3D skeletons and metrics.
- Keypoints, skeletons, extended structures, and their quality can be inspected, distinguishing missing data from inferred results.
- Recordings can be replayed and located by frame or time interval, with the corresponding trajectories and metrics.
- Analysis latency, absent detections, and device/service interruptions are explicit; old results cannot be mistaken for current results.
- System-provided analysis results can be exported while retaining the necessary source and timing information.
