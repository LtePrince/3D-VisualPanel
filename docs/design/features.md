# 3D-VisualPanel Functional Design

## 1. Purpose and Goals

3D-VisualPanel is the visualization frontend for 3D-PDSE, supporting RGBD acquisition, keypoint inspection, floor calibration, and back-surface research workflows. Extended skeletal estimation and general pose/motion metrics remain future backend capabilities to be presented when available.

This document defines current features and future interaction goals. Synchronized camera/keypoint overlays, real-time human analysis, and trajectory/metric dashboards remain planned. The [Chinese version](features_zh.md) is maintained alongside this document.

### Current Implementation Scope

- Connect through the Next.js server's PDSE proxy and configure the resource directory, defaulting to backend `outputs`. The backend address is deployment configuration, not a browser preference. Discover JSON, RGBD video, complete photo folders, masks, saved floor references, and persisted photo-analysis runs through their backend endpoints.
- Keypoints display lists existing skeleton JSON, supports references to backend-accessible JSON paths, and can open local files directly.
- Play, seek, and step through keypoints; display 3D skeletons, joint coordinates, confidence, and validity; switch between multiple results.
- Record RGBD MKV or capture interval photo sequences through PDSE, sharing an RGB preview with acquisition. A photo is a complete RGB/depth/IR/metadata folder.
- Upload or select RGBD videos/photos, invoke CPU/CUDA offline inference, inspect processed captures and separate mask output, and cancel inference.
- Start/stop a calibration session, display IMU/depth points, request a stationary floor estimate, and inspect/download accepted backend results.
- Analyze one inferred RGBD photo through Masks, Calibrated back point cloud, Surface contours, and Estimated spinal surface line stages, including rejection diagnostics and saved-run reopening.
- Manage JSON, video, photo, and masks resources through download, browser-local removal/restoration/references, and confirmed backend deletion. Accepted calibrations and analysis runs have dedicated discovery; they are not extra tabs in the generic Resources view.
- Keep hidden entries and references in browser storage. PDSE stores no corresponding registry and performs actual resource I/O and deletion.

Pure RGB inference, recorded RGB/depth playback, calibrated 2D keypoint overlays, real-time human analysis, video surface analysis/fusion, extended skeletal displays, and general posture/trajectory/asymmetry metrics remain planned. Existing RGB previews and torso-coordinate surface plots do not imply those capabilities.

## 2. User Workflow

Navigation follows the current UI: **Calibration**, **RGBD recording**, **RGBD inference**, **Keypoints display**, **Analysis**, **Resources**, and **Settings**. `/` redirects to `/keypoints-display`.

Current workflow: configure service/resources → calibrate the fixed camera pose when a floor reference is needed → stop calibration → record/capture or upload RGBD data → offline inference → inspect keypoints/masks → optionally analyze one back-facing photo → inspect/download saved surface results. Opening an existing local keypoint JSON requires no backend. Source selection alone does not submit work.

The following end-to-end workflow remains a goal for future RGB and real-time extensions:

1. Connect to the 3D-PDSE service and inspect available devices, input types, and analysis capabilities.
2. Select the RGB or RGBD path, open a live camera, or submit offline images, videos, or RGBD recordings.
3. Check images, device status, and required data conditions; select analysis features and start a task or session.
4. View original images, 2D keypoints, 3D skeletons, posture states, and relevant metrics synchronously.
5. End acquisition or analysis, replay specific frames and time intervals, and inspect or export results.

Current input is one source at a time. Keypoints display supports selection among multiple bodies returned by inference; photo back-surface analysis requires exactly one unambiguous tracked person. Extended skeleton structures and multi-person surface workflows remain planned.

## 3. Input and Session Management

### 3.1 Current Acquisition and Inference

- Switch recording controls between video and interval photography without starting/stopping a task. Share color/depth selections, validate depth/FPS combinations, and show captured/requested photo counts.
- Preview RGB during acquisition; after a photo sequence, show its last saved RGB image until the backend preview deadline. Missing/stale frames clear the preview.
- Select Photo/Video on RGBD inference. Upload one complete photo folder or MKV, or select a valid existing resource. Photo inference processes one frame; transfer percentages and inference capture counts remain separate.
- Show task progress through shared job SSE, with snapshots on entry, reconnect, completion, and explicit actions rather than fixed job polling. Recording, photography, inference, calibration, and surface analysis share backend task exclusion.

### 3.2 Current Floor Calibration

Start/stop one backend camera session and show acceleration, angular velocity, source timestamps, camera default-down (+Y) tilt relative to gravity, and sampled depth points. A ten-second static request returns backend quality/rejection feedback and, if accepted, an up-facing normal `n`, point `p` in mm, `d` in mm, calibrated tilt, and a JSON download.

Leaving the page requests camera closure. Stream loss clears live readings and points; orientation mismatch hides the accepted floor grid. PDSE saves accepted references independently of browser preferences. The frontend displays coefficients and rotates preview coordinates; it does not fit planes or modify original skeleton data. Recalibrate after any camera movement, including translation, which the live tilt check cannot detect.

### 3.3 Planned Session Extensions

- Show backend connectivity, available features, and unsupported capabilities, avoiding controls that suggest unavailable operations can be executed.
- Support selection of RGB and RGBD input paths, distinguishing live acquisition, offline images, and offline videos or recordings.
- Show available cameras and connection states; provide operations to open cameras, start analysis, stop analysis, and end sessions.
- For RGBD inputs, show whether color and depth are available and correspond, and whether calibration information meets the analysis requirements.
- Submit offline tasks, display progress and completion states, support cancellation, and explain failures.
- Clearly distinguish previewing, acquiring, analyzing, and replaying states.

## 4. Synchronized Images and Detection Results

### 4.1 Image Display

Current image views are the acquisition RGB preview, the last captured photo preview, and the original RGB photo beside its depth-aligned person mask in an expanded completed Analysis stage. RGB and mask images use different coordinate systems and are not overlaid. Video/photo keypoint inspection is a 3D result view, not original-image playback. The following synchronized overlays and depth-image views remain planned.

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

Current Keypoints display provides timestamp-based video-result playback and static photo-result inspection, body/joint selection, confidence/validity, orbit/pan/zoom, front/side/top presets, JSON export, and viewport PNG export. Missing-body frames clear the skeleton.

Prefer the floor reference embedded in the loaded JSON; otherwise use the newest saved accepted reference with a labelled pose-match warning. Drawing, picking, and Inspector coordinates use the same floor-aligned rotation with +Y opposite `n`, the camera origin retained, and the grid centered at rotated `p` at Y=`d` for a unit normal. Without a reference, retain depth-camera coordinates and the explicitly uncalibrated Y=1200 mm grid. Export preserves the original model positions and embedded reference.

The following requirements cover both current 3D inspection and future 2D, back-view preset, body-segment, and extended-skeleton displays:

- The 2D view shows how keypoints and skeletons correspond to the original image, with zoom for local inspection.
- The 3D view shows the head and neck, torso, pelvis, and limbs, supporting rotation, zoom, pan, and view reset.
- Provide common front, side, and back views, with coordinate axes and spatial directions.
- Identify the coordinate system, units, and scale status of 3D results, distinguishing body-relative positions from camera or scene positions.
- Show keypoint names, coordinates, and quality information; allow selection of individual keypoints or body segments for details.
- Give missing, low-confidence, completed, and model-estimated points or structures distinguishable styles and legends.
- Support visibility controls for backend-provided extended joints, pelvic orientation, trunk axes, spinal reference lines, and related structures.
- Skeleton definitions, left/right semantics, and connections follow system output conventions rather than frontend guesses.

## 6. Surface Analysis and Planned Pose Metrics

### 6.1 Current Photo Surface Workflow

Analysis is a core research workflow. Its source card selects an existing RGBD video or complete photo folder, initially Photo, through the shared resource list. It respects hiding/references, excludes invalid resources, and remembers each type's selection. Disabled gray selectors show matched masks/keypoint filenames. Matching prefers the newest masks group and its paired JSON; unavailable pairs stay unmatched. Refresh and source selection do not start inference or analysis. **Analyze video** remains disabled.

**Analyze photo** starts four sequential backend stages:

| Stage | Frontend presentation |
| --- | --- |
| Masks | Original RGB and depth-aligned selected-person mask, with source/frame/body association |
| Calibrated back point cloud | Visible back candidate and remaining person points, Back only/Show floor controls, frozen floor n/p/d, quality, and full-cloud download |
| Surface contours | Height/depth polylines, a selectable horizontal depth profile, and torso-coordinate depth plots |
| Estimated spinal surface line | Depth/curvature-supported segments, optional candidates, coverage and observed/interpolated counts, rejection diagnostics, and JSON download |

Panels start collapsed, open on stage entry, and allow manual folding. Cancel analysis uses the shared task controls. Earlier completed results remain accessible after later rejection/failure/cancellation. Saved four-stage v2 manifests reopen after service restart; old two-stage records are unsupported. Stage artifacts load on expansion, and input controls lock during the selected analysis.

PDSE validates the complete photo, matched masks/keypoints, original frame/timestamp, camera-calibration identity, reliable torso joints, back-facing pose, and one unambiguous person. It freezes the keypoints' embedded floor reference, or a labelled latest-reference fallback, and generates the geometry and line estimate. The frontend only presents these results; it does not fit or complete the measured surface.

The surface line estimates visible depth structure rather than vertebral anatomy. Show clothing, occlusion, pose-match, coverage, and interpolation limitations. Insufficient evidence yields explicit rejection with no center-line fallback. Video frame selection/fusion, asymmetry, and anatomical accuracy validation remain future work.

### 6.2 Planned Posture and Motion Metrics

- Show posture or action states, joint angles, body-alignment metrics, and available bending metrics.
- Each metric shows its name, value, units, and validity, with access to its definition, reference plane, and applicability.
- Explain why unavailable metrics cannot be computed, such as missing keypoints, unsuitable posture, or invalid depth.
- Highlight relevant body segments together with metrics to clarify what is being measured.
- Support keypoint trajectories, time-varying metric curves, and selection of analysis intervals.
- Show backend-provided interval statistics such as the proportion of valid data and maximum range of motion.
- Clearly name and identify the provenance of surface posture, model-estimated skeletal results, and validated medical metrics. The interface does not generate diagnoses or rename research metrics as clinical metrics.

## 7. Playback, Recording, and Export

Current playback controls operate on keypoint JSON timestamps, not recorded RGB/depth media. Photo results are static; live acquisition is controlled separately. JSON export preserves source data, and PNG export captures the 3D viewport. Surface artifacts are downloaded from PDSE. Local JSON imports are in memory and must be reopened after navigation/reload.

Resources has separate JSON, video, photo, and masks views. Photo/masks uploads select complete folders; downloads return whole-group ZIPs. Remove from list, restore, and external references affect browser storage only. Confirmed deletion calls PDSE with the exact file/group path. Deleting masks preserves source and keypoints. Calibration and analysis discovery use dedicated endpoints rather than extra resource tabs.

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
- Video keypoint playback and static photo inspection preserve timestamps, topology, bodies, quality, no-body states, common scale, view state, and original JSON export. Embedded floor references override the latest fallback; display transforms do not rewrite results.
- Video recording and interval photography share RGB preview and expose correct stop/save behavior, photo counts, stale-frame cleanup, and task errors.
- Photo/MKV inference separates transfer progress from processed captures, exposes CPU/CUDA choices and cancellation, and refreshes resources after completion.
- Calibration shows actual timestamped IMU/depth updates, collection/fitting/rejection/acceptance, units and original n/p/d, and releases its session on stop/navigation. Stream loss removes live data.
- Photo Analysis validates resource prerequisites through PDSE, shows all four stages and cancellation, preserves completed artifacts and rejection diagnostics, and reopens persisted v2 results. Video analysis stays disabled.
- General tasks use shared SSE and action/completion snapshots; live calibration uses a separate scoped stream. No fixed idle job polling is introduced.
- Automated checks cover parsers, display geometry, mocked browser/API behavior, and resource-transfer contracts.

### 10.2 Planned Scope

Future RGB analysis, synchronized image overlays, live human analysis, video surface fusion, extended skeletal displays, and general motion metrics retain the following goals:

- Both RGB and RGBD analysis can be started through the interface, with clear input and execution states.
- Live or offline images and keypoint overlays correspond to the same frame, with synchronized 3D skeletons and metrics.
- Keypoints, skeletons, extended structures, and their quality can be inspected, distinguishing missing data from inferred results.
- Recordings can be replayed and located by frame or time interval, with the corresponding trajectories and metrics.
- Analysis latency, absent detections, and device/service interruptions are explicit; old results cannot be mistaken for current results.
- System-provided analysis results can be exported while retaining the necessary source and timing information.
