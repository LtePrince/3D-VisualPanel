# 3D-VisualPanel Architecture

3D-VisualPanel uses React, TypeScript, Next.js App Router, and Tailwind CSS. npm manages dependencies and scripts. The structure follows the separation used in `personal-blog`: routes in `app`, domain components in `components`, shared types in `types`, and supporting code in `lib`, `hooks`, and `contexts`.

The blog is a reference for code organization and server-side API forwarding. Its page layouts, UI components, typography, colors, and visual design are not reused. The current UI is described in `docs/design/visual.md`.

## Current implementation

The frontend now implements settings, backend resource enumeration, browser-local hiding/references, JSON playback, single-frame SKEL fitting and comparison, file management/deletion, camera calibration, RGBD recording controls, offline photo and MKV upload/inference controls, four-stage photo back-surface analysis and single-frame posture measurements. The PDSE FastAPI boundary implements the corresponding resource and serialized job operations. `/` redirects to `/keypoints-display`. Other routes are `/calibration`, `/recording`, `/offline`, `/skeleton-display`, `/analysis`, `/resources`, and `/settings`.

`KeypointWorkbench` and `SkeletonWorkbench` share file selection and playback through `hooks/useKeypointSources`. Each workbench keeps its own selection and camera. `KeypointSources` handles JSON imports and references for the raw joint inspector. `SkeletonWorkbench` combines the selected capture, RGB preview and saved fits.

`components/resources` handles resource actions and job status, while `components/recording` and `components/offline` contain their respective forms. `lib/api/client` defines same-origin HTTP operations. `hooks/useResources` combines backend enumeration with browser-local references/hiding, and `hooks/useJobs` maintains service-session jobs from entry/completion snapshots and pushed progress. `lib/api/job-events` shares one SSE connection between these hooks. `SettingsContext` persists the resource directory and inference/display defaults. The root server layout supplies the deployment-owned backend identity, overriding old browser connection preferences while retaining service/directory storage scoping.

Browser requests follow browser → Next.js `/api/v1/*` → PDSE. `app/api/v1/[...path]/route.ts` exposes GET, HEAD, POST and DELETE through `lib/server/pdse.ts`. The upstream comes exclusively from server-side `PDSE_BACKEND_URL` (default `http://localhost:8000`). The proxy preserves status, query parameters, download/range metadata, JSON and binary bodies, and SSE streams without buffering complete transfers. Client abort/cancellation propagates upstream. It validates the browser Origin against the incoming host before omitting browser Origin, cookies and credentials on the PDSE hop; backend CORS therefore does not depend on the browser's tunnel port. Upstream connection failures return 502. PDSE still owns endpoint validation, resource I/O, task execution and all algorithms. The root redirect is configured in `next.config.ts` before page rendering.

`components/analysis/AnalysisPanel` owns the method, input type, separate photo/video paths and saved fit selection. `AnalysisSourceSelector` starts in Photo and Back analysis. A new service or directory resets the workspace. The server route only composes the page.

Back analysis uses valid, visible resources from `useResources`. `lib/analysis/resources.ts` matches the source stem and literal `-masks-` and `-keypoints-` prefixes. Source metadata also supports legacy JSON names. The newest masks group determines the paired JSON. If its referenced file is absent, the pair stays incomplete. Without a reference, the read-only field shows the newest matching JSON. Both masks and keypoints are required for submission.

`usePhotoAnalysis` submits single-photo analysis jobs and reloads the latest manifest when the selection, stage or status changes, or on explicit reload. `lib/api/analysis.ts` reads each artifact through its parser in `lib/results/analysis.ts`. The parser validates the fields used for display, including mask dimensions, floor geometry, point arrays, contour profiles and spinal-line diagnostics. An invalid manifest shows a reload action. An invalid artifact shows a retry action inside its stage. Neither failure replaces the page.

`AnalysisWorkflow` expands the current stage as a job advances and restores saved runs collapsed. Expanded stages load their available artifacts on demand, including diagnostics for a rejected spinal surface line. Closing a stage cancels its pending reads. `AnalysisResults` and `AnalysisSurfaceResults` reuse `PointCloudScene` to display backend results in the same floor frame. PDSE owns cropping, quality assessment, floor selection and the full transformed point set. The manifest retains calibration selection and warnings.

Opening Posture analysis or clicking **Refresh files** there calls `listPostureFits`. It reuses `GET /api/v1/skeletons` and validates `input_type` and `source_file` for this view. Posture analysis uses both camera modes from `library.media`. Back analysis uses `library.singleCameraMedia`. The selector matches exact source paths and input types, defaulting to the newest fit. Dual photo sessions with multiple pairs stay in Photo and match the `rgbd_recording` type emitted by PDSE. Saved fits add missing capture paths without restoring hidden resources. The fit selector uses the same strategy labels as Skeleton display and defaults to Keypoints when `fit_strategy` is absent.

**Analyze posture** calls `readPosture` with `skeleton_id` and `directory` via `GET /api/v1/analyses/posture`. PDSE measures the saved fit with its embedded floor reference. This read starts no job. `parsePostureReport` checks the `pdse.posture.v1` schema, fit and model identity, keypoint file digest, frame, timestamp, body, floor reference and warnings. Each group requires finite measurements or a reason for unavailability. `useAnalysisRequest` aborts replaced reads and cancels requests on unmount. Changing the fit or method unmounts `PostureWorkflow` and clears the previous report.

The source tree below describes current modules; planned extensions are listed separately and do not require placeholder implementations. Large results remain in workbench memory. Hidden IDs and referenced paths are stored only in browser local storage, keyed by service URL and resource directory. The backend stores files and diagnostic job logs, but no hidden/reference metadata.

## Current source structure

Only implemented modules are shown; package/build artifacts are omitted.

```text
src/
├── app/
│   ├── layout.tsx                  # Root metadata/providers
│   ├── globals.css                 # Current tokens and responsive layout
│   ├── api/v1/[...path]/route.ts    # Same-origin PDSE proxy entry
│   ├── calibration/page.tsx
│   ├── recording/page.tsx
│   ├── offline/page.tsx
│   ├── keypoints-display/page.tsx
│   ├── skeleton-display/page.tsx
│   ├── analysis/page.tsx
│   ├── resources/page.tsx
│   └── settings/page.tsx
├── components/
│   ├── layout/                     # AppShell and shared PageHeading
│   ├── analysis/                   # Keypoint, SKEL, back and posture views
│   ├── calibration/                # Floor and dual-camera panels, PointCloudScene
│   ├── viewer/scene/               # Skeleton canvas and view controls
│   ├── viewer/details/             # Keypoint inspector and SKEL fit quality
│   ├── playback/                   # Keypoint timestamp timeline
│   ├── recording/                  # Video/photo form and RGB preview
│   ├── offline/                    # Photo/MKV upload and inference
│   ├── resources/                  # Listing, transfers, references and job controls
│   └── settings/                   # Persisted service/inference/display settings
├── hooks/
│   ├── useKeypointSources.ts       # File selection and loading for both viewers
│   ├── useSkeletonFit.ts           # Fit selection, tasks and saved results
│   ├── useSkeletonClouds.ts        # Shared A/B point-cloud request and visibility
│   ├── useMeshLayer.ts             # Mesh transfer, decoding worker and layer cleanup
│   ├── useRgbPreview.ts            # Saved-frame and camera preview lifecycles
│   ├── usePlayback.ts              # Timestamp-based keypoint playback
│   ├── useResources.ts             # Backend resources and browser-local list state
│   ├── useUpload.ts                # Shared upload progress, cancellation and refresh
│   ├── useJobs.ts                  # Task snapshots and shared SSE
│   ├── useCalibration.ts           # Floor session ownership and live calibration SSE
│   ├── useRig.ts                   # Camera ownership and preview-to-capture transition
│   ├── useRigCalibration.ts        # Board sequences, calibration jobs and saved results
│   ├── useRigDevices.ts            # Camera discovery and role selection by serial number
│   ├── useRecording.ts             # Recording form state, job submission and reconnection
│   ├── useRigPreview.ts            # Latest dual-camera preview snapshot
│   ├── useFloorReferences.ts       # Accepted reference discovery
│   ├── useAnalysisRequest.ts       # Cancellable fit-list and posture reads
│   └── usePhotoAnalysis.ts         # Saved runs, job changes and lazy artifacts
├── contexts/SettingsContext.tsx
├── types/
│   ├── skeleton.ts                 # Fit, mesh and observation contracts
│   ├── results.ts                  # Parsed recordings and optional file digest
│   ├── resources.ts                # Resource/job responses
│   ├── calibration.ts              # IMU, planes, saved references and live states
│   ├── rig.ts                      # Camera identities, paired previews and rig manifests
│   └── analysis.ts                 # Back-analysis artifacts and posture reports
└── lib/
    ├── config.ts                   # Defaults and settings validation
    ├── server/pdse.ts              # Server-owned upstream and streaming proxy
    ├── resources.ts                # Resource size formatting
    ├── api/
    │   ├── skeleton.ts             # Template discovery, submission and artifacts
    │   ├── skeleton-cloud.ts       # Capture identity and XYZ sample validation
    │   ├── client.ts               # Resource/task requests and transfers
    │   ├── jobs.ts                 # Capture, inference and calibration operations
    │   ├── preview.ts              # Preview URLs and JPEG requests
    │   ├── job-events.ts           # Shared general job EventSource
    │   ├── calibration.ts          # Floor calibration parsing
    │   ├── rig.ts                  # Camera discovery, preview, capture and calibration
    │   ├── analysis.ts             # Back-analysis jobs and artifacts, posture reads
    │   ├── folder-upload.ts        # Stored ZIP packing
    │   ├── photo-upload.ts         # Complete photo-folder transfer
    │   └── masks-upload.ts         # Indexed masks-folder transfer
    ├── analysis/resources.ts       # Source/masks/keypoints matching
    ├── results/analysis.ts         # Back-analysis and posture validation
    ├── results/skeleton.ts         # Capture identity, RGB matching and fit validation
    ├── results/skel-obj.ts         # Indexed PDSE triangles
    ├── results/skel-obj.worker.ts  # Transferable mesh arrays
    ├── results/parse.ts            # PDSE/reference JSON validation
    ├── visualization/
    │   ├── scene-canvas.ts          # Shared grid, axes and drawing primitives
    │   ├── skeleton-fit.ts         # Anatomical view headings, projection and picking
    │   ├── skeleton-cloud.ts       # Camera A and B point overlays
    │   ├── skel-mesh.ts            # WebGL2 wireframes and renderer selection
    │   ├── skel-mesh-cpu.ts        # Software depth testing and Canvas2D output
    │   ├── coordinates.ts          # Common projection and presets
    │   └── point-cloud.ts          # Display frame, grid and fit calculations
    └── export/download.ts          # Source or fit JSON and viewport PNG
```

## Planned extensions

Future RGB/live analysis, matched image overlays, generic metrics, and extended skeletal displays may introduce `components/inputs`, `viewer/image`, `components/metrics`, additional input/frame/skeleton/metric types, and focused hooks for session control/synchronization. Separate result adapters, capability/session clients, and a shared workspace context should be introduced only when actual callers or formats require them. `/live` or `/playback` would be new route decisions; they are not current pages. Do not create empty modules to match a future diagram.

## Module boundaries

| Module | Responsibility |
| --- | --- |
| `app` | Compose pages and route-level loading/error states; expose thin API handlers backed by the server transport helper. Keep rendering loops, data parsers, and transport lifecycles outside page files. |
| `components` | Present domain data and expose interaction callbacks. Group by function rather than putting all components in one directory. |
| `hooks` | Coordinate asynchronous operations and interactive lifecycles. Clean up playback timers, requests, and subscriptions when inputs change or views unmount. |
| `contexts` | Share workspace selection only where several views need the same state. Keep large frame buffers, native rendering objects, and transient pointer state outside context. |
| `types` | Define explicit transport and normalized presentation types. Preserve confidence, validity, identifiers, units, and coordinate metadata. |
| `lib` | Implement transport, import validation, display transforms, and export without depending on React components. |

Dependencies flow from pages to components/hooks, then to supporting `lib` functions and shared `types`. Rendering components consume normalized data; they do not parse backend response formats individually. Avoid a generic plugin registry or unnecessary factory layers.

## Data flow and synchronization

Local keypoint inspection follows file selection → `parseRecording` → validated results → selected capture → skeleton drawing/picking and joint details. It provides neither original-image playback nor general metric panels. The current parser explicitly handles the shared K4ABT/PDSE JSON fields; split format-specific adapters out when their schemas diverge; absent confidence remains unknown rather than becoming high confidence. Imports containing only 3D results cannot provide original RGB/depth pixels or a 2D overlay without matching image data and required calibration.

Back analysis uses a job. Posture analysis reads a report on demand. The optional PDSE FastAPI service exposes resources and serialized recording, photography, inference, calibration, analysis and skeleton fitting jobs. It invokes the validated CLI for inference and the shared Orbbec capture worker in separate processes. Query jobs once on entry/completion, use POST results for start/stop, and receive progress through SSE. Live pose-analysis streaming is not implemented.

The selected capture drives each viewer's scene and timeline. Keypoints display also updates the joint inspector. Skeleton display updates the RGB preview and fit selection. Back analysis uses its saved photo, frame, body and stage manifest. Posture analysis follows the selected SKEL fit. Floor calibration uses its own camera-session snapshots. Dual-camera preview, capture and calibration share job events. The paired RGB feeds and aligned point clouds use separate views of the same snapshot. Retain timestamp units at transport boundaries and convert explicitly for browser playback. Clear or isolate old data when changing sources.

## Single-frame SKEL fitting

**Input and refresh.** `useKeypointSources` tracks the latest selection from the moment the user adds a reference, opens a file or switches source. A late reference can still join the library without switching the view. Superseded file reads are cancelled and local imports ignore stale results. **Refresh** reloads resources, floor references and the active backend JSON. Local imports stay in memory. The skeleton viewer requests a SHA-256 fingerprint with the file. Only a matching digest preserves the current person and fit across a refresh. A failed read removes the stale recording.

**Submission.** `getSkeletonSelection` in `lib/results/skeleton.ts` requires the original capture ID, a supported PDSE source, the digest and a body with confidence and validity data. Previewing the first person in a multi-person frame leaves the body selector empty. `SkeletonFitPanel` uses the templates returned by `GET /api/v1/capabilities`. An empty list and a request failure have separate messages. **Refresh** retries discovery and reloads the saved fits.

`useSkeletonFit` submits the path, digest, frame and body IDs, gender, version and `fit_strategy` to `POST /api/v1/jobs/skeleton`. **Strategy** defaults to **Keypoints** (`keypoints`). **Local point cloud** (`local_point_cloud`) adds a pose refinement step with fixed shape. **Direct depth fitting** stays disabled. For dual results the request identifies the fused observation in `frames[].bodies` by camera A’s recorded `frame_id` and `body_id`. Both strategies reuse the saved joints. Only local refinement requires point-cloud data.

`useSkeletonFit` checks the HTTP 202 response and tracks the worker through `useJobs`. Changing the source, frame or body clears the choice while keeping an active job cancellable. A late response cannot override a newer choice. Automatic opening requires the completed job’s `skeleton_id`, strategy, template, digest, frame, timestamp and body to match. A missing strategy on legacy jobs and results defaults to `keypoints`.

**Saved results.** `GET /api/v1/skeletons` returns the directory’s history across sources. New fits report `fit_strategy` in the job, the list entry and the top level of `result.json`. Dual fits retain `input.rig`, `input.pair_index` and any embedded floor reference for preview. `lib/results/skeleton.ts` validates each summary, then checks the selected `result.json` against that summary, the joint tree, observation, parameters, mapping and residuals. The number of active mappings and residuals must match `constraint_count`. PDSE decides which joints qualify for fitting.

A manually selected result shares the timeline only when the digest, capture ID, timestamp and body ID all match. Otherwise **Saved snapshot** uses its own observation and hides the current timeline. While this snapshot loads or if it fails, the current person’s joints and RGB stay hidden. Selecting a mapped joint highlights the pair and its final error in the scene. Export downloads the saved manifest.

`parseSkeletonFit` accepts both `pdse.skeleton.v1` and `pdse.skeleton.v2`. Both hold ten shape coefficients fixed during pose fitting. V1 requires ten zeros. V2 accepts mappings `k4abt32-skel24.v2` and `k4abt32-skel24.v3`. The latter supports up to 13 positions including `HEAD` → `head`. Coefficients are bounded to [−2, 2] unless the v3 mapping includes a `spine_to_head` shape segment, which allows [−3, 3].

V2 validates the estimate or zero-template fallback, segment data, signed shoulder width and midpoint diagnostics, angular errors and stage summaries. Angular observations stay separate from position mappings and their aggregate errors. The 46 named pose indices must partition into active and frozen sets with a reason for each frozen index. The original manifest remains intact for export.

Local refinement requires a v2 `quality.surface` report with unique view IDs, finite nonnegative errors and distinct regions whose positive counts sum to `correspondence_count`. The dialog compares `surface.keypoint_rmse_mm` with `quality.after.weighted_rmse_mm` for weighted joint agreement. Surface errors use `before_rmse_mm` and `after_rmse_mm` overall and per region. If `accepted` is false the saved pose is the original keypoint fit.

Only the v3 `HEAD` → `head` residual can include `head_alignment`. Its errors and XYZ residual use `target_mm`, which also anchors the residual line. Selection still highlights `observed_mm` and `fitted_mm`. The report displays the saved `offset_mm`, `raw_error_after_mm` and SDK `landmarks`. Other rows use `observed_mm` as the target.

`SkeletonFitInspector` keeps the final position RMSE button and local open state at the bottom of the input panel. It mounts `SkeletonFitDialog` on demand. The native modal keeps its header visible while the report scrolls, and restores focus on close. Changing the selected run resets the inspector. The report reads validated values from the selected fit without further requests. It formats the difference between each pair of before/after errors and leaves unavailable legacy details blank.

**RGB comparison.** `lib/results/skeleton.ts` checks the original capture ID for both fitting and preview. A frame without a detected body can still have an RGB image. `resolveRgbSource` uses the saved fit or current recording to find an exact path, a matching dual session ID or a unique filename of the same kind. PDSE checks the frame ID, timestamp and calibration ID. `lib/api/preview.ts` builds image URLs and checks JPEG responses. `useRgbPreview` delays reads while scrubbing and releases the image when the capture changes, playback starts or the panel closes. `useRecordingPreview` manages live camera refresh and photo expiry. The components handle display, resizing and retry controls.

**Point-cloud overlays.** `useSkeletonClouds` shares one on-demand `GET /api/v1/skeletons/point-cloud` request across the enabled views. The request identifies the current or saved observation by `directory`, `path`, `keypoints_sha256`, `frame_id` and `body_id`. Playback and selection changes clear stale samples. The client checks the digest and A’s capture identity, accepts B’s own IDs and timestamp, and reads flat XYZ triples in millimeters. Both cameras use A’s depth axes and the same floor and screen transforms as the joints. Layer visibility is independent of fitting.

**Rendering.** `SkeletonFitScene` loads on demand and manages mesh rendering. `useMeshLayer` fetches each enabled mesh via `lib/api/skeleton.ts` and sends it to an OBJ worker for decoding. A change of fit, directory or layer visibility cancels the previous transfer, terminates the worker and removes the old mesh. Switching renderers reuses decoded meshes without another download.

WebGL2 is the default. If initialization or mesh upload fails or the browser loses the context, the CPU renderer uses a software depth buffer and writes the wireframes to Canvas2D. The viewer can retry WebGL2 when the context returns. Each renderer tests depth separately for the skin and skeleton so the skeleton remains visible through the skin. The Canvas2D overlay handles joint markers, links, residuals and picking. It shares the mesh projection height, floor transform and camera. PNG export redraws and composites the active mesh canvas and the overlay.

## Rendering and state

Keep route/layout composition on the server by default. File input, playback, interactive charts, and 3D rendering use focused client components. Initialize browser-only renderers on the client and dispose their resources on unmount. The current orthographic canvas renderer lives in `components/viewer/scene`. Skeleton projection retains a fixed camera-origin reference and millimeter scale without fitting loaded result bounds. The workbench owns observation-view state so file/mode switches and renderer remounts preserve camera controls. Drawing, picking and keypoint inspection always share the same display frame. Both single- and dual-camera keypoint previews use the same floor alignment and grid. `SkeletonScene` and `SkeletonFitScene` share the grid, camera origin, axes and drawing primitives in `lib/visualization/scene-canvas.ts`. For front, side and back views, `fitViewPreset` derives the heading from the fitted hip and shoulder pairs while preserving tilt. A loaded fit uses its embedded floor reference. Only single-camera fits fall back to the latest accepted reference. The camera origin remains fixed and the grid is centered at rotated p at Y=d for a unit normal. Without a reference, the viewer uses original camera coordinates and the explicitly uncalibrated `Y=1200 mm` reference grid. Point-cloud viewers have their own fit and preset behavior around the selected display frame.

Skeleton topology and joint ordering come from result metadata. Current types cover keypoint results, single-frame SKEL fits, floor references, surface-analysis artifacts and posture reports. Generic extended-skeleton types/layers remain planned; a depth-derived surface line is not an internal skeletal estimate. Coordinates retain their original frame, units, and scale status; any display transform is explicit. Infer neither skeleton connectivity nor projection/calibration from joint positions alone.

3D-PDSE owns inference, SKEL fitting, quality calculations and standing posture measurements. Future trajectory calculations also belong to PDSE. The frontend owns observation, interaction, synchronization, and presentation. It may calculate playback positions and display projections, but must not manufacture research or clinical metrics.

## Incremental implementation

The feature document defines current scope: photo/MKV inference controls, recording/photography and RGB preview, keypoint playback/static inspection, single-frame SKEL, floor calibration, dual-camera preview and extrinsic calibration, four-stage photo surface analysis, single-frame posture measurements, resources, and settings. Existing calibration and job SSE are live transport for these operations, not real-time human pose analysis. Pure RGB inference, matched image/keypoint overlays, video surface fusion, general trajectory metrics, and multi-frame fitting remain planned. Add them only with supported backend contracts, preserving backend ownership of algorithms.

## Current viewer behavior

The bundled reference is a compact derivative of the actual 266-capture Femto Bolt CPU result: joint coordinates are rounded to two decimal places, orientation fields are omitted, and unavailable confidence is not invented. The original reference source is `3D-PDSE/outputs/femto-bolt-rgbd-20s-keypoints.json`. User-imported PDSE/reference JSON remains unmodified for export. Capture limits, resource directory and inference preferences feed real same-origin HTTP operations through the server-configured PDSE connection.

Multiple loaded results share a scene scale, while switching preserves the closest capture time and joint name. Playback holds each capture until the next timestamp rather than assuming a fixed frame rate. Missing-body frames clear the scene. The viewer supports all bodies in a capture, confidence filtering, joint picking, and explicit source-camera units.

`SettingsContext` subscribes to browser storage changes; large recordings remain in the workbench, outside context. Local state is intentionally discarded when leaving the workbench; local files must be manually reopened after navigation or reload, while backend resources are rediscovered automatically. Preferences, hidden lists and server-path references persist in the browser.

Validation uses TypeScript, ESLint, parser tests, and Playwright coverage for real reference playback, PDSE import/quality semantics, malformed inputs, preferences, export, and narrow layouts.

## Implemented resource/job paths

`lib/api/client.ts` handles resource requests, downloads and upload progress. `lib/api/jobs.ts` defines capture, inference and calibration requests. `lib/api/job-events.ts` shares one EventSource per service. Opening or reconnecting the stream and finishing a job trigger a fresh snapshot per subscriber. Progress events update jobs directly. `useJobs` preserves newer events and POST responses when an older snapshot arrives.

`useResources` owns one refresh at a time across job events, manual reloads and uploads. Starting a refresh cancels the previous resource list and its reference checks. Hidden items and inspected paths stay in browser storage. `ResourceActions` requests deletion only after confirmation. `ResourceManager` and `OfflinePanel` share `useUpload` for progress, cancellation and list refresh. Each page decides which resource to select after upload.

Recording and inference do not run in Next.js. PDSE owns USB, filesystem permissions and SDK processes. Its `outputs/json`, `outputs/videos`, `outputs/photos` and `outputs/masks` directories contain the actual resources. Resource-directory paths are interpreted in the backend/container filesystem. Saved fits under `skeletons/` use dedicated endpoints and stay outside the generic resource list. Masks are complete indexed groups managed through the same resource API. `lib/api/masks-upload.ts` validates the selected folder layout, then shares the stored-ZIP packer in `lib/api/folder-upload.ts` with photo uploads. The backend verifies decoded mask content before publication. Downloads and confirmed deletion operate on one whole group; the frontend stores only hidden IDs and external references.

`RecordingPanel` delegates stream settings, mode switching, active job selection and request construction to `useRecording`. Single-camera requests continue through `startCapture`. Dual requests use `startRigRecording` in `lib/api/rig.ts` to post either a duration to `/jobs/rig-recording` or a pair count and interval to `/jobs/rig-photo`. Both send the current SDK indices, serial numbers and shared stream settings. PDSE resolves the calibration reference from actual camera identities.

In dual mode, `useRigDevices` uses calibration history to suggest the initial A/B order. Manual role selection survives rescans by serial number. Both calibration and recording reuse `RigCameraFields`, `useRigPreview` and `RigPreviewPanel`. Recording shows the two RGB frames and timing from one snapshot. Its job can be resumed in the UI after navigation without opening the cameras again. `JobStopButton` occupies the dual recording action slot while the job is running. `JobList` displays the published session directory from `filename` and the linked calibration.

`ResourceList` treats dual videos and photos as sessions for ZIP download and confirmed deletion. The derived JSON and camera-specific masks keep their own file or mask-group actions. `useResources.media` includes visible valid sessions for inference and RGB lookup. Back analysis uses `singleCameraMedia` and excludes dual masks and keypoints when matching a photo.

`OfflinePanel` sends the session path to the same `POST /jobs/inference` endpoint. The backend validates its linked calibration, tracks both streams and associates bodies. For a dual job, `max_frames` and `captures_read` count pairs. A photo sequence sends zero to process all pairs. Video limits are configurable.

`parseRecording` preserves the original JSON and reads fused bodies in camera A coordinates. `rig.media_kind` keeps a multi-pair photo sequence under Photos even when its transport type is `rgbd_recording`. The viewer checks one-based, increasing pair indices. RGB lookup matches the session and calibration, then uses the original A frame ID, A playback timestamp and A camera calibration ID. Dual keypoint previews rotate the fused joints and grid using the embedded `floor_calibration`, keeping the origin at camera A. Drawing and joint picking use the same view target at 900 mm above that plane, independent of pose or frame. Without that reference, the preview uses A's original depth coordinates and the uncalibrated grid. Dual keypoints and SKEL fits never use the latest single-camera calibration. Single- and dual-camera keypoints share one viewport and the same Orbit controls. Only Skeleton display requests a matching RGB image when inspecting these results.

`CalibrationPanel` selects either `FloorReferencePanel` or `DualCameraPanel`. The floor panel uses `useCalibration` to manage camera ownership and session state. `lib/api/jobs.ts` opens the calibration event stream and checks the session ID. `lib/api/calibration.ts` validates IMU vectors, bounded point arrays and plane units. Page cleanup requests a camera stop, including a late start response after navigation. Disconnected or stale updates clear live values. Saved calibration results remain available separately.

`DualCameraPanel` passes the `useRig` controller to `RigCameraControls`, `RigCalibrationControls`, `RigPreviewPanel` and `RigPointCloud`. The controller uses `useJobs` for preview, capture and calibration progress. On navigation it releases only a preview started by this page.

`useRigDevices` requests `GET /api/v1/rigs/devices` on entry, after preview stops and on **Rescan cameras** while idle. The response lists each device’s `index` and `serial_number` in SDK order. The hook initially selects the first two distinct cameras and keeps assignments by serial number across index changes. `RigCameraControls` shows both identifiers in the A/master and B/subordinate dropdowns above **Start camera**. Each dropdown disables the other selection. **Swap roles** exchanges the two devices. Starting a preview requires two distinct devices.

`POST /jobs/rig-preview` opens a ten-minute preview. VisualPanel sends `master_index` and `subordinate_index` with `master_serial` and `subordinate_serial` so PDSE can verify both identities at open time. VisualPanel omits `calibration_id` so PDSE can match the two connected cameras in A/B order. `useRigPreview` polls `GET /jobs/{id}/rig-preview?include_rgb=true` with one request in flight. A running job returns HTTP 204 while waiting for a fresh snapshot. A stopped or unknown job returns 404. A successful response carries both base64 JPEGs (`rgb_a`, `rgb_b`) and the associated metadata in one atomic snapshot.

PDSE supplies the pairing decision (`synchronized`) and signed depth and color skews in µs, each corrected for the configured B delay. The browser decodes both JPEGs before updating the two views and timing together. RGB remains visible while pairing is pending. A synchronized cloud snapshot identifies the calibration and contains at most 4,000 points per camera. `RigPointCloud.tsx` keeps a separate `PointCloudScene` below **RGB preview**. It automatically renders points when a fresh snapshot contains matching extrinsics and valid synchronized depth data from both cameras. Otherwise it clears both layers and shows a placeholder. The legend identifies **A · Master** and **B · Subordinate**. The **Live clouds** filter, orbit, presets and reset only affect this scene.

Preview uses the optional `level` saved in the latest compatible extrinsic result without measuring again. Both point sets remain in A’s depth coordinates. The viewer rotates both together with +Y down and uses **Front** initially and on reset. `floor` provides a measured grid and `gravity` provides orientation only. Without a valid level, the viewer marks the clouds as uncorrected.

`RigCalibrationControls.tsx` provides **Board capture** and **Extrinsic calibration**. **ChArUco PDF** downloads `GET /rigs/board.pdf`. With a synchronized live preview matching both selected serial numbers, `useRig` sends `name`, `count` and `delay` to `POST /jobs/{id}/rig-capture`. PDSE keeps the job ID, worker and open cameras. Navigation leaves the accepted capture running. An explicit **Stop camera** keeps completed pairs.

`useRigCalibration` reads `GET /rigs` on entry and after publication. It matches each calibration result’s `capture_id` to the selected **Board sequence**. The API omits the top-level `calibration_id` from both new and legacy capture entries and retains both factory calibration IDs. While idle, a sequence with 5–40 saved pairs can be submitted to `POST /jobs/rig-calibration` with `capture_id` and `square_mm`. If the selected master matches the sequence’s `serial_a`, **Calibrate sequence** also sends `master_index`. Without the index PDSE solves the extrinsics offline. The hook tracks progress and supports cancellation. The latest result for that sequence provides RMS, baseline, used and rejected counts, rejection reasons and an **Extrinsics JSON** download from `GET /rigs/calibrations/{id}`.

For leveling, a dedicated Orbbec worker uses about ten seconds of IMU and depth data from A. A valid `level` is stored only in the new extrinsic result. Failure to measure level still allows a valid extrinsic result. Existing board sequences can be reused with unchanged mounts. The source data and single-camera floor history stay unchanged.

Only a successful calibration submitted by the current page triggers automatic preview. After a fresh device scan, the selected serial numbers must match the submitted sequence in A/B order. The page reuses the previous camera settings. The cameras stay off on history selection, navigation, failure, cancellation or a serial mismatch. **Start camera** remains available for manual use. Each new preview automatically uses the latest compatible extrinsics for the two cameras in order, independently of the displayed sequence. Quantitative point-cloud overlap checks remain available through the PDSE API with an explicit `calibration_id`.

`PointCloudScene` reuses the camera-coordinate projection and canvas interaction conventions. It draws backend XYZ points, gravity, and an accepted plane grid with orbit/pan/zoom. `lib/visualization/point-cloud` constructs a right-handed display basis with +Y opposite the accepted up normal n, +Z along the projected camera forward direction, and the origin at the camera. It rotates points, grid and axes consistently, uses the camera X axis when looking vertically, and uses the shared Y-down/Z-forward projection directly. Camera coordinates remain the fallback before acceptance or after a pose mismatch. Reset/presets and fit bounds use the same basis; live updates do not rebuild the viewing pose for an unchanged calibration. The frontend does not estimate gravity or fit the floor; PDSE supplies tilt and n/p/d. `types/calibration` preserves depth-camera coordinates, mm plane units, attempt states and quality fields. Accepted files live in PDSE's separate `calibrations` directory. Saved values and downloads retain their source coordinates.

`parseRecording` validates optional embedded `floor_calibration` references without changing raw JSON or model positions. `useFloorReferences` discovers accepted files through `GET /api/v1/calibrations`, using the existing shared job-event connection to refresh on entry, reconnect and task completion, plus explicit Refresh. `KeypointWorkbench` uses the file's embedded reference in both modes. Only a single-camera file without that reference can use the newest saved reference by creation time. It rotates only the selected frame/body for both `SkeletonScene` and `JointInspector`, preserving body IDs, confidence and validity. Drawing and picking consume the same positions. The plane's p anchors the displayed grid and d locates its height, while the camera origin and projection scale remain fixed. Embedded references work without the service; an unavailable fallback clears only the optional transform. A newer calibration does not override embedded metadata, and export always uses the original raw result.

## Automated checks

Type checks, lint, parser tests and Playwright cover the frontend contracts. Browser tests use mocked PDSE responses to exercise out-of-order file selection and refresh, malformed analysis data and retry, RGB recovery, mesh decoding, and upload cancellation and retry. The mask transfer test invokes `python3` with the sibling `../3D-PDSE/src` on `PYTHONPATH`. Set `PDSE_TEST_URL` to reuse a running local server outside CI.

Proxy tests invoke the real API handlers with mocked upstream fetch and Web Streams, covering binary integrity, incremental SSE, cancellation, HTTP errors, metadata, redirects, same-origin client URLs and Origin validation. They require neither a running service nor SDK/hardware access.
