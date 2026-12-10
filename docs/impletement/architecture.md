# 3D-VisualPanel Architecture

3D-VisualPanel uses React, TypeScript, Next.js App Router, and Tailwind CSS. npm manages dependencies and scripts. The structure follows the separation used in `personal-blog`: routes in `app`, domain components in `components`, shared types in `types`, and supporting code in `lib`, `hooks`, and `contexts`.

The blog is a reference for code organization and server-side API forwarding. Its page layouts, UI components, typography, colors, and visual design are not reused. The current UI is described in `docs/design/visual.md`.

## Current implementation

The frontend now implements settings, backend resource enumeration, browser-local hiding/references, JSON playback, file management/deletion, camera calibration, RGBD recording controls, offline MKV upload/inference controls, and a four-stage single-photo surface Analysis workflow with masks, a calibrated back cloud, contours, and an estimated spinal surface line. The PDSE FastAPI boundary implements the corresponding resource and serialized job operations. `/` redirects to `/keypoints-display`; other routes are `/calibration`, `/recording`, `/offline`, `/analysis`, `/resources`, and `/settings`.

`components/analysis/KeypointWorkbench` composes the existing scene, inspector and timeline. `components/resources` handles resource actions and job status, while `components/recording` and `components/offline` contain their respective forms. `lib/api/client` defines same-origin HTTP operations; `hooks/useResources` combines backend enumeration with browser-local references/hiding, and `hooks/useJobs` maintains service-session jobs from entry/completion snapshots and pushed progress. `lib/api/job-events` shares one SSE connection between these hooks. `SettingsContext` persists the resource directory and inference/display defaults. The root server layout supplies the deployment-owned backend identity, overriding old browser connection preferences while retaining service/directory storage scoping.

Browser requests follow browser → Next.js `/api/v1/*` → PDSE. `app/api/v1/[...path]/route.ts` exposes GET, HEAD, POST and DELETE through `lib/server/pdse.ts`. The upstream comes exclusively from server-side `PDSE_BACKEND_URL` (default `http://localhost:8000`). The proxy preserves status, query parameters, download/range metadata, JSON and binary bodies, and SSE streams without buffering complete transfers. Client abort/cancellation propagates upstream. It validates the browser Origin against the incoming host before omitting browser Origin, cookies and credentials on the PDSE hop; backend CORS therefore does not depend on the browser's tunnel port. Upstream connection failures return 502. PDSE still owns endpoint validation, resource I/O, task execution and all algorithms. The root redirect is configured in `next.config.ts` before page rendering.

`components/analysis/AnalysisPanel` owns the selected video/photo kind and separate source paths for each kind, initially Photo. `AnalysisSourceSelector` presents valid, visible sources and disabled masks/keypoint name selectors from the existing `useResources` hook. `lib/analysis/resources.ts` matches filename prefixes, selects the newest masks group, and prefers its paired keypoint reference; hidden, invalid or missing resources are excluded. JSON source metadata supports legacy result names. Selection is scoped to the current service/directory and uses the first available source when a selection disappears. The server route remains composition only.

`AnalysisWorkflow` submits single-photo back-cloud jobs through `lib/api/analysis.ts` and the shared `useJobs` lifecycle. `usePhotoAnalysis` reloads persisted manifests on selection, explicit reload, and stage/status revision changes; it does not poll. Artifact requests occur only for expanded, completed stages and abort on unmount/source changes. Stage entry resets panel expansion; manual folding persists within a stage. Saved runs restore collapsed. `AnalysisResults` displays backend mask labels and point selection. `AnalysisSurfaceResults` displays gravity/depth contours, horizontal profiles, spinal-surface paths and evidence diagnostics. Both reuse `PointCloudScene` with optional camera-coordinate polylines and a saved floor visible by default; the scene rotates all layers once using the same floor frame. Projection is presentation only; cropping, validation, quality, floor selection and transformed full points belong to PDSE. All four photo stages are implemented under manifest v2; old two-stage records are unsupported. Asymmetry analysis remains planned. Video frame selection/fusion are outside this implementation.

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
│   ├── analysis/page.tsx
│   ├── resources/page.tsx
│   └── settings/page.tsx
├── components/
│   ├── layout/                     # AppShell and shared PageHeading
│   ├── analysis/                   # Workbench, source selection, workflow/results
│   ├── calibration/                # IMU/floor controls and PointCloudScene
│   ├── viewer/scene/               # Skeleton canvas and view controls
│   ├── viewer/details/             # Joint/body/coordinate inspector
│   ├── playback/                   # Keypoint timestamp timeline
│   ├── recording/                  # Video/photo form and RGB preview
│   ├── offline/                    # Photo/MKV upload and inference
│   ├── resources/                  # Listing, transfers, references and job controls
│   └── settings/                   # Persisted service/inference/display settings
├── hooks/
│   ├── usePlayback.ts              # Timestamp-based keypoint playback
│   ├── useResources.ts             # Backend resources and browser-local list state
│   ├── useJobs.ts                  # Task snapshots and shared SSE
│   ├── useCalibration.ts           # Camera ownership and live calibration SSE
│   ├── useFloorReferences.ts       # Accepted reference discovery
│   └── usePhotoAnalysis.ts         # Saved runs, job changes and lazy artifacts
├── contexts/SettingsContext.tsx
├── types/
│   ├── results.ts                  # Parsed keypoint/display contracts
│   ├── resources.ts                # Resource/job responses
│   ├── calibration.ts              # IMU, planes, saved references and live states
│   └── analysis.ts                 # Four-stage v2 manifests and geometry artifacts
└── lib/
    ├── config.ts                   # Defaults and settings validation
    ├── server/pdse.ts              # Server-owned upstream and streaming proxy
    ├── resources.ts                # Browser-local hiding/reference persistence
    ├── api/
    │   ├── client.ts               # Resource/task requests and transfers
    │   ├── job-events.ts           # Shared general job EventSource
    │   ├── calibration.ts          # Calibration parsing
    │   ├── analysis.ts             # Analysis requests and parsing
    │   ├── folder-upload.ts        # Stored ZIP packing
    │   ├── photo-upload.ts         # Complete photo-folder transfer
    │   └── masks-upload.ts         # Indexed masks-folder transfer
    ├── analysis/resources.ts       # Source/masks/keypoints matching
    ├── results/parse.ts            # PDSE/reference JSON validation
    ├── visualization/
    │   ├── coordinates.ts          # Common projection and presets
    │   └── point-cloud.ts          # Display frame, grid and fit calculations
    └── export/download.ts          # Original JSON and viewport PNG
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

Service-backed analysis follows input submission → task/session lifecycle → validated results → the same presentation path. The optional PDSE FastAPI service exposes resources and serialized recording, photography, inference, calibration, and analysis jobs. It invokes the validated CLI for inference and the shared Orbbec capture worker in separate processes. Query jobs once on entry/completion, use POST results for start/stop, and receive progress through SSE. Live pose-analysis streaming is not implemented.

Within Keypoints display, one selected capture drives the scene, Inspector, and timeline. Photo Analysis instead uses its frozen photo/frame/body association and persisted stage manifest; Calibration uses its own camera-session snapshots. Retain timestamp units at transport boundaries and convert explicitly for browser playback. Missing results, unavailable images, and stale live results remain distinct states. Clear or isolate old data when changing sources. Matched live camera/skeleton/metric synchronization remains planned.

## Rendering and state

Keep route/layout composition on the server by default. File input, playback, interactive charts, and 3D rendering use focused client components. Initialize browser-only renderers on the client and dispose their resources on unmount. The current orthographic canvas renderer lives in `components/viewer/scene`. Skeleton projection retains a fixed camera-origin reference and millimeter scale without fitting loaded result bounds. The workbench owns observation-view state so file/mode switches and renderer remounts preserve camera controls. With an embedded accepted floor reference, or a labelled latest-reference fallback, drawing/picking/Inspector positions share the same floor-aligned rotation. The camera origin remains fixed and the grid is centered at rotated p at Y=d for a unit normal. Without a reference, the viewer uses original camera coordinates and the explicitly uncalibrated `Y=1200 mm` reference grid. Point-cloud viewers have their own fit/preset behavior around the selected display frame; they do not change the skeleton workbench projection policy. A future Three.js renderer would replace that implementation without changing parsed result types or the playback controller.

Skeleton topology and joint ordering come from result metadata. Current types cover keypoint results, floor references, and surface-analysis artifacts. Generic extended-skeleton types/layers remain planned; a depth-derived surface line is not an internal skeletal estimate. Coordinates retain their original frame, units, and scale status; any display transform is explicit. Infer neither skeleton connectivity nor projection/calibration from joint positions alone.

3D-PDSE owns inference, skeleton estimation, trajectory/angle calculation, and analysis quality calculations. The frontend owns observation, interaction, synchronization, and presentation. It may calculate playback positions and display projections, but must not manufacture research or clinical metrics.

## Incremental implementation

The feature document defines current scope: photo/MKV inference controls, recording/photography and RGB preview, keypoint playback/static inspection, floor calibration, four-stage photo surface analysis, resources, and settings. Existing calibration and job SSE are live transport for these operations, not real-time human pose analysis. Pure RGB inference, matched image/keypoint overlays, video surface fusion, general trajectory metrics, and extended skeleton presentation remain planned. Add them only with supported backend contracts, preserving backend ownership of algorithms.

## Current viewer behavior

The bundled reference is a compact derivative of the actual 266-capture Femto Bolt CPU result: joint coordinates are rounded to two decimal places, orientation fields are omitted, and unavailable confidence is not invented. The original reference source is `3D-PDSE/outputs/femto-bolt-rgbd-20s-keypoints.json`. User-imported PDSE/reference JSON remains unmodified for export. Capture limits, resource directory and inference preferences feed real same-origin HTTP operations through the server-configured PDSE connection.

Multiple loaded results share a scene scale, while switching preserves the closest capture time and joint name. Playback holds each capture until the next timestamp rather than assuming a fixed frame rate. Missing-body frames clear the scene. The viewer supports all bodies in a capture, confidence filtering, joint picking, and explicit source-camera units.

`SettingsContext` subscribes to browser storage changes; large recordings remain in the workbench, outside context. Local state is intentionally discarded when leaving the workbench; local files must be manually reopened after navigation or reload, while backend resources are rediscovered automatically. Preferences, hidden lists and server-path references persist in the browser.

Validation uses TypeScript, ESLint, parser tests, and Playwright coverage for real reference playback, PDSE import/quality semantics, malformed inputs, preferences, export, and narrow layouts.

## Implemented resource/job paths

`types/resources.ts` defines resource and job responses. `lib/api/client.ts` centralizes directory-aware HTTP calls and streaming upload progress. `lib/api/job-events.ts` shares one EventSource per service among resource/job subscribers. Connection open/reconnect and task completion trigger one fresh query per subscriber; pushed progress updates job state without HTTP queries. The last subscriber closes the stream on unmount. Hooks abort superseded snapshot requests, and newer job events/POST responses survive older in-flight snapshots. `hooks/useResources.ts` has no backend mutation for hiding or referencing; a reference is an inspected path recorded in local storage. `ResourceActions` sends deletion only after confirmation. Uploads can be cancelled.

Recording and inference do not run in Next.js. PDSE owns USB, filesystem permissions and SDK processes. Its `outputs/json`, `outputs/videos`, `outputs/photos` and `outputs/masks` directories contain the actual resources. Resource-directory paths are interpreted in the backend/container filesystem. Masks are complete indexed groups managed through the same resource API. `lib/api/masks-upload.ts` validates the selected folder layout, then shares the stored-ZIP packer in `lib/api/folder-upload.ts` with photo uploads. The backend verifies decoded mask content before publication. Downloads and confirmed deletion operate on one whole group; the frontend stores only hidden IDs and external references.

`components/calibration/CalibrationPanel` uses `hooks/useCalibration` for session start/stop, calibration requests and an active-session EventSource. `lib/api/calibration` validates incoming IMU vectors, bounded point arrays and plane units. Page cleanup requests a camera stop, including a late start response after navigation. Stale/disconnected updates clear live values; saved accepted results remain distinct. General job progress retains the existing shared stream. The camera stream has no idle polling loop.

`PointCloudScene` reuses the camera-coordinate projection and canvas interaction conventions. It draws backend XYZ points, gravity, and an accepted plane grid with orbit/pan/zoom. `lib/visualization/point-cloud` constructs a right-handed display basis with +Y opposite the accepted up normal n, +Z along the projected camera forward direction, and the origin at the camera. It rotates points, grid and axes consistently, uses the camera X axis when looking vertically, and uses the shared Y-down/Z-forward projection directly. Camera coordinates remain the fallback before acceptance or after a pose mismatch. Reset/presets and fit bounds use the same basis; live updates do not rebuild the viewing pose for an unchanged calibration. The frontend does not estimate gravity or fit the floor; PDSE supplies tilt and n/p/d. `types/calibration` preserves depth-camera coordinates, mm plane units, attempt states and quality fields. Accepted files live in PDSE's separate `calibrations` directory. Saved values and downloads retain their source coordinates.

`parseRecording` validates optional embedded `floor_calibration` references without changing raw JSON or model positions. `useFloorReferences` discovers accepted files through `GET /api/v1/calibrations`, using the existing shared job-event connection to refresh on entry, reconnect and task completion, plus explicit Refresh. `KeypointWorkbench` prefers the file's frozen reference and otherwise uses the newest saved reference by creation time. It rotates only the selected frame/body for both `SkeletonScene` and `JointInspector`, preserving body IDs, confidence and validity. Drawing and picking consume the same positions. The plane's p anchors the displayed grid and d locates its height, while the camera origin and projection scale remain fixed. Embedded references work without the service; an unavailable fallback clears only the optional transform. A newer calibration does not override embedded metadata, and export always uses the original raw result.

## Automated checks

Frontend lint/type checks and parser/geometry tests validate source contracts; mocked browser/API tests validate UI interactions. The masks transfer test also invokes `python3` with the sibling `../3D-PDSE/src` on `PYTHONPATH`, so the full test suite requires both repositories in that layout. Use the existing-server Playwright configuration when service startup is owned by the user.

Proxy tests invoke the real API handlers with mocked upstream fetch and Web Streams, covering binary integrity, incremental SSE, cancellation, HTTP errors, metadata, redirects, same-origin client URLs and Origin validation. They require neither a running service nor SDK/hardware access.
