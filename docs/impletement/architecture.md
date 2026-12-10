# 3D-VisualPanel Architecture

3D-VisualPanel uses React, TypeScript, Next.js App Router, and Tailwind CSS. npm manages dependencies and scripts. The structure follows the separation used in `personal-blog`: routes in `app`, domain components in `components`, shared types in `types`, and supporting code in `lib`, `hooks`, and `contexts`.

The blog is an organizational reference only. Its page layouts, UI components, typography, colors, and visual design are not reused. VisualPanel visual design will be defined separately.

## Current implementation

The frontend now implements settings, backend resource enumeration, browser-local hiding/references, JSON playback, file management/deletion, camera calibration, RGBD recording controls, offline MKV upload/inference controls, and a single-photo Analysis workflow with masks and calibrated back-cloud results. The PDSE FastAPI boundary implements the corresponding resource and serialized job operations. `/` redirects to `/keypoints-display`; other routes are `/calibration`, `/recording`, `/offline`, `/analysis`, `/resources`, and `/settings`.

`components/analysis/KeypointWorkbench` composes the existing scene, inspector and timeline. `components/resources` handles resource actions and job status, while `components/recording` and `components/offline` contain their respective forms. `lib/api/client` defines HTTP operations; `hooks/useResources` combines backend enumeration with browser-local references/hiding, and `hooks/useJobs` maintains service-session jobs from entry/completion snapshots and pushed progress. `lib/api/job-events` shares one SSE connection between these hooks. `SettingsContext` persists the resource directory and connection/inference/display defaults.

`components/analysis/AnalysisPanel` owns the selected video/photo kind and separate source paths for each kind, initially Photo. `AnalysisSourceSelector` presents valid, visible sources and disabled masks/keypoint name selectors from the existing `useResources` hook. `lib/analysis/resources.ts` matches filename prefixes, selects the newest masks group, and prefers its paired keypoint reference; hidden, invalid or missing resources are excluded. JSON source metadata supports legacy result names. Selection is scoped to the current service/directory and uses the first available source when a selection disappears. The server route remains composition only.

`AnalysisWorkflow` submits single-photo back-cloud jobs through `lib/api/analysis.ts` and the shared `useJobs` lifecycle. `usePhotoAnalysis` reloads persisted manifests on selection, explicit reload, and stage/status revision changes; it does not poll. Artifact requests occur only for expanded, completed stages and abort on unmount/source changes. Stage entry resets panel expansion; manual folding persists within a stage. Saved runs restore collapsed. `AnalysisResults` displays backend mask labels and point selection. `AnalysisSurfaceResults` displays gravity/depth contours, horizontal profiles, spinal-surface paths and evidence diagnostics. Both reuse `PointCloudScene` with optional camera-coordinate polylines and a saved floor visible by default; the scene rotates all layers once using the same floor frame. Projection is presentation only; cropping, validation, quality, floor selection and transformed full points belong to PDSE. All four photo stages are implemented under manifest v2; old two-stage records are unsupported. Asymmetry analysis remains planned. Video frame selection/fusion are outside this implementation.

The planned tree below also includes future capabilities; no empty implementation modules are created. Large results remain in workbench memory. Hidden IDs and referenced paths are stored only in browser local storage, keyed by service URL and resource directory. The backend stores files and diagnostic job logs, but no hidden/reference metadata.

## Source structure

```text
src/
├── app/                            # Next.js routes, layouts, and route-level states
│   ├── layout.tsx                  # Root HTML, metadata, and shared providers
│   ├── globals.css                 # Global styles and theme tokens
│   ├── page.tsx                    # Current local JSON workbench
│   ├── settings/
│   │   └── page.tsx                # Implemented viewer and reserved service preferences
│   ├── analysis/
│   │   └── page.tsx                # Submit RGB/RGBD inputs and inspect analysis
│   ├── playback/
│   │   └── page.tsx                # Open saved results and inspect recordings
│   └── live/
│       └── page.tsx                # Camera controls and live observation
├── components/
│   ├── common/                     # Shared controls, errors, loading, and empty states
│   ├── layout/                     # Application shell and navigation
│   ├── inputs/                     # File selection, RGB/RGBD options, camera controls
│   ├── analysis/                   # Analysis workspace, task status, and model metadata
│   ├── viewer/
│   │   ├── image/                  # RGB/depth previews and 2D keypoint overlays
│   │   ├── scene/                  # 3D scene, skeleton, axes, and camera controls
│   │   └── details/                # Selected joint/segment coordinates and quality
│   ├── settings/                   # Persisted viewer/default settings form
│   ├── playback/                   # Timeline, frame stepping, speed, result selection
│   └── metrics/                    # Backend metrics, trajectories, and chart cursors
├── hooks/
│   ├── useAnalysis.ts              # Submission, cancellation, and task state
│   ├── usePlayback.ts              # Playback clock, frame selection, and speed
│   ├── useLiveSession.ts           # Live session lifecycle and connection state
│   └── useFrameSynchronization.ts  # Match images/results by session, frame, and time
├── contexts/
│   ├── SettingsContext.tsx         # Implemented browser-local preferences
│   └── WorkspaceContext.tsx        # Shared selected frame, body, joint, and display state
├── types/
│   ├── inputs.ts                   # RGB/RGBD inputs, devices, and capture options
│   ├── frames.ts                   # Frame identities, timestamps, and image references
│   ├── keypoints.ts                # Joint positions, orientation, confidence, and validity
│   ├── skeleton.ts                 # Skeleton definitions, edges, and estimated structures
│   ├── results.ts                  # Analysis results and coordinate/scale metadata
│   ├── metrics.ts                  # Metric values, units, validity, and backend definitions
│   ├── tasks.ts                    # Offline tasks, progress, and errors
│   ├── sessions.ts                 # Live sessions and lifecycle states
│   └── api.ts                      # Service capabilities and transport response types
└── lib/
    ├── config.ts                   # Validated application/service configuration
    ├── api/
    │   ├── client.ts               # HTTP requests, cancellation, and transport errors
    │   ├── capabilities.ts         # Query supported devices, models, and operations
    │   ├── tasks.ts                # Offline analysis task operations
    │   └── sessions.ts             # Live session operations
    ├── streaming/                  # Live transport, subscriptions, and cleanup
    ├── results/
    │   ├── parse.ts                # Validate and normalize imported result files
    │   └── adapters/               # Explicit adapters for PDSE and reference sample JSON
    ├── visualization/
    │   ├── coordinates.ts          # Camera-to-display transforms and supported projections
    │   └── quality.ts              # Display styles for missing/low-confidence/inferred data
    └── export/                     # Export provided results and rendered screenshots
```

## Module boundaries

| Module | Responsibility |
| --- | --- |
| `app` | Compose pages and route-level loading/error states. Keep rendering loops, data parsers, and transport lifecycles outside page files. |
| `components` | Present domain data and expose interaction callbacks. Group by function rather than putting all components in one directory. |
| `hooks` | Coordinate asynchronous operations and interactive lifecycles. Clean up playback timers, requests, and subscriptions when inputs change or views unmount. |
| `contexts` | Share workspace selection only where several views need the same state. Keep large frame buffers, native rendering objects, and transient pointer state outside context. |
| `types` | Define explicit transport and normalized presentation types. Preserve confidence, validity, identifiers, units, and coordinate metadata. |
| `lib` | Implement transport, import validation, display transforms, and export without depending on React components. |

Dependencies flow from pages to components/hooks, then to supporting `lib` functions and shared `types`. Rendering components consume normalized data; they do not parse backend response formats individually. Avoid a generic plugin registry or unnecessary factory layers.

## Data flow and synchronization

Local inspection follows file selection → explicit format adapter → validated results → selected frame → synchronized image, 3D scene, joint details, and available metrics. The current parser explicitly handles the shared K4ABT/PDSE JSON fields; split format-specific adapters out when their schemas diverge; absent confidence remains unknown rather than becoming high confidence. Imports containing only 3D results cannot provide original RGB/depth pixels or a 2D overlay without matching image data and required calibration.

Service-backed analysis follows input submission → task/session lifecycle → validated results → the same presentation path. The optional PDSE FastAPI service exposes file resources and serialized recording/offline jobs. It invokes the validated CLI for inference and the shared Orbbec capture worker in separate processes. Query jobs once on entry/completion, use POST results for start/stop, and receive progress through SSE. Live pose-analysis streaming is not implemented.

A single selected frame drives all views. Match data using session/task identity, frame identity, and capture timestamps. Retain timestamp units at transport boundaries and convert explicitly for browser playback. Missing results, unavailable images, and stale live results remain distinct states. Clear or isolate old data when changing sources.

## Rendering and state

Keep route/layout composition on the server by default. File input, playback, interactive charts, and 3D rendering use focused client components. Initialize browser-only renderers on the client and dispose their resources on unmount. The current orthographic canvas renderer lives in `components/viewer/scene`. Projection uses a fixed camera-space reference and millimeter scale; it does not calculate file- or pose-dependent framing. The workbench owns observation-view state so file/mode switches and renderer remounts preserve camera controls. The fixed `Y=1200 mm` grid is a coordinate reference 1.2 m below the optical center, not a fitted floor. A future Three.js renderer would replace that implementation without changing parsed result types or the playback controller.

Skeleton topology and joint ordering come from result metadata. Keypoint-derived skeletons and complete estimated structures have separate types and display layers. Coordinates retain their original frame, units, and scale status; any display transform is explicit. Infer neither skeleton connectivity nor projection/calibration from joint positions alone.

3D-PDSE owns inference, skeleton estimation, trajectory/angle calculation, and analysis quality calculations. The frontend owns observation, interaction, synchronization, and presentation. It may calculate playback positions and display projections, but must not manufacture research or clinical metrics.

## Incremental implementation

The feature document remains the product scope reference. Static RGB/RGBD submission and matched result inspection form its initial scope. Local JSON playback can be implemented independently to inspect the already validated PDSE output; it does not imply video analysis APIs or live analysis exist. Add real-time transport, trajectory views, and extended skeleton presentation only as their data contracts and backend capabilities become available.

## Current viewer behavior

The bundled reference is a compact derivative of the actual 266-capture Femto Bolt CPU result: joint coordinates are rounded to two decimal places, orientation fields are omitted, and unavailable confidence is not invented. The original reference source is `3D-PDSE/outputs/femto-bolt-rgbd-20s-keypoints.json`. User-imported PDSE/reference JSON remains unmodified for export. Capture limits, service URL, resource directory and inference preferences now feed real HTTP operations. Container SDK execution is a separate hardware validation step.

Multiple loaded results share a scene scale, while switching preserves the closest capture time and joint name. Playback holds each capture until the next timestamp rather than assuming a fixed frame rate. Missing-body frames clear the scene. The viewer supports all bodies in a capture, confidence filtering, joint picking, and explicit source-camera units.

`SettingsContext` subscribes to browser storage changes; large recordings remain in the workbench, outside context. Local state is intentionally discarded when leaving the workbench; local files are reopened after navigation or reload, while backend resources are rediscovered automatically. Preferences, hidden lists and server-path references persist in the browser.

Validation uses TypeScript, ESLint, parser tests, and Playwright coverage for real reference playback, PDSE import/quality semantics, malformed inputs, preferences, export, and narrow layouts.

## Implemented resource/job paths

`types/resources.ts` defines resource and job responses. `lib/api/client.ts` centralizes directory-aware HTTP calls and streaming upload progress. `lib/api/job-events.ts` shares one EventSource per service among resource/job subscribers. Connection open/reconnect and task completion trigger one fresh query per subscriber; pushed progress updates job state without HTTP queries. The last subscriber closes the stream on unmount. Hooks abort superseded snapshot requests, and newer job events/POST responses survive older in-flight snapshots. `hooks/useResources.ts` has no backend mutation for hiding or referencing; a reference is an inspected path recorded in local storage. `ResourceActions` sends deletion only after confirmation. Uploads can be cancelled.

Recording and inference do not run in Next.js. PDSE owns USB, filesystem permissions and SDK processes. Its `outputs/json`, `outputs/videos`, `outputs/photos` and `outputs/masks` directories contain the actual resources. Resource-directory paths are interpreted in the backend/container filesystem. Masks are complete indexed groups managed through the same resource API. `lib/api/masks-upload.ts` validates the selected folder layout, then shares the stored-ZIP packer in `lib/api/folder-upload.ts` with photo uploads. The backend verifies decoded mask content before publication. Downloads and confirmed deletion operate on one whole group; the frontend stores only hidden IDs and external references.

`components/calibration/CalibrationPanel` uses `hooks/useCalibration` for session start/stop, calibration requests and an active-session EventSource. `lib/api/calibration` validates incoming IMU vectors, bounded point arrays and plane units. Page cleanup requests a camera stop, including a late start response after navigation. Stale/disconnected updates clear live values; saved accepted results remain distinct. General job progress retains the existing shared stream. The camera stream has no idle polling loop.

`PointCloudScene` reuses the camera-coordinate projection and canvas interaction conventions. It draws backend XYZ points, gravity, and an accepted plane grid with orbit/pan/zoom. `lib/visualization/point-cloud` constructs a right-handed display basis with +Y opposite the accepted up normal n, +Z along the projected camera forward direction, and the origin at the camera. It rotates points, grid and axes consistently, uses the camera X axis when looking vertically, and uses the shared Y-down/Z-forward projection directly. Camera coordinates remain the fallback before acceptance or after a pose mismatch. Reset/presets and fit bounds use the same basis; live updates do not rebuild the viewing pose for an unchanged calibration. The frontend does not estimate gravity or fit the floor; PDSE supplies tilt and n/p/d. `types/calibration` preserves depth-camera coordinates, mm plane units, attempt states and quality fields. Accepted files live in PDSE's separate `calibrations` directory. Saved values and downloads retain their source coordinates.

`parseRecording` validates optional embedded `floor_calibration` references without changing raw JSON or model positions. `useFloorReferences` discovers accepted files through `GET /api/v1/calibrations`, using the existing shared job-event connection to refresh on entry, reconnect and task completion, plus explicit Refresh. `KeypointWorkbench` prefers the file's frozen reference and otherwise uses the newest saved reference by creation time. It rotates only the selected frame/body for both `SkeletonScene` and `JointInspector`, preserving body IDs, confidence and validity. Drawing and picking consume the same positions. The plane's p anchors the displayed grid and d locates its height, while the camera origin and projection scale remain fixed. Embedded references work without the service; an unavailable fallback clears only the optional transform. A newer calibration does not override embedded metadata, and export always uses the original raw result.
