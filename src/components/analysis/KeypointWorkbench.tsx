"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSettings } from "@/contexts/SettingsContext";
import { useResources } from "@/hooks/useResources";
import { useFloorReferences } from "@/hooks/useFloorReferences";
import { readResource } from "@/lib/api/client";
import { parseRecording, nearestFrame } from "@/lib/results/parse";
import { DEFAULT_VIEW } from "@/lib/visualization/coordinates";
import {
  floorDisplayReference,
  pointInCloudFrame,
} from "@/lib/visualization/point-cloud";
import { downloadResult } from "@/lib/export/download";
import { usePlayback } from "@/hooks/usePlayback";
import { SkeletonScene } from "@/components/viewer/scene/SkeletonScene";
import { JointInspector } from "@/components/viewer/details/JointInspector";
import { Timeline } from "@/components/playback/Timeline";
import { PageHeading } from "@/components/layout/PageHeading";
import type { Recording, Settings } from "@/types/results";
import type { Resource } from "@/types/resources";
export function KeypointWorkbench() {
  const { settings } = useSettings();
  return <Workbench key={`${settings.serviceUrl}:${settings.resourceDir}`} />;
}
function Workbench() {
  const library = useResources(),
    { settings } = library;
  const floorReferences = useFloorReferences();
  const [recordings, setRecordings] = useState<Recording[]>([]),
    [viewKind, setViewKind] = useState<Recording["kind"]>("video"),
    [activeIds, setActiveIds] = useState({ video: "", photo: "" });
  const [joint, setJoint] = useState(0),
    [bodyIndex, setBodyIndex] = useState(0),
    [error, setError] = useState(""),
    [opening, setOpening] = useState(false),
    [path, setPath] = useState("");
  const [overrides, setOverrides] = useState<Partial<Settings>>({});
  const [view, setView] = useState(DEFAULT_VIEW);
  const input = useRef<HTMLInputElement>(null),
    generation = useRef(0);
  const display = useMemo(
    () => ({ ...settings, ...overrides }),
    [settings, overrides],
  );
  const modeRecordings = useMemo(
    () => recordings.filter((r) => r.kind === viewKind),
    [recordings, viewKind],
  );
  const recording =
    modeRecordings.find((r) => r.id === activeIds[viewKind]) ??
    modeRecordings[0] ??
    null;
  const active = recording?.id ?? "";
  const playback = usePlayback(recording);
  const detected = useMemo(
    () => recording?.frames.filter((f) => f.bodies.length).length ?? 0,
    [recording],
  );
  const sources = library.visible.filter(
    (item) =>
      item.kind === "json" &&
      item.valid &&
      (recordings.find((r) => r.id === item.id)?.kind ??
        (item.input_type === "rgbd_photo" ? "photo" : "video")) === viewKind,
  );
  const firstPath = sources[0]?.path,
    firstId = sources[0]?.id,
    firstName = sources[0]?.name;
  useEffect(() => {
    if (active || !firstPath || !firstId || !firstName) return;
    const controller = new AbortController();
    const token = ++generation.current;
    readResource(settings, firstPath, controller.signal)
      .then((raw) => {
        const result = parseRecording(raw, firstName, firstId);
        if (!controller.signal.aborted && generation.current === token) {
          setRecordings((current) =>
            current.some((r) => r.id === result.id)
              ? current
              : [...current, result],
          );
          setJoint(0);
          setBodyIndex(0);
          setActiveIds((current) => ({ ...current, [result.kind]: result.id }));
          setViewKind(result.kind);
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted && generation.current === token)
          setError(String(e));
      });
    return () => controller.abort();
  }, [active, firstPath, firstId, firstName, settings, viewKind]);
  function switchKind(next: Recording["kind"]) {
    generation.current++;
    playback.seek(0);
    setJoint(0);
    setBodyIndex(0);
    setError("");
    setOpening(false);
    setViewKind(next);
  }
  function activate(next: Recording) {
    generation.current++;
    const time =
        recording?.frames[Math.min(playback.index, recording.frames.length - 1)]
          .time ?? 0,
      name = recording?.jointNames[joint];
    playback.pause();
    setActiveIds((current) => ({ ...current, [next.kind]: next.id }));
    setViewKind(next.kind);
    setJoint(Math.max(0, next.jointNames.indexOf(name ?? "PELVIS")));
    setBodyIndex(0);
    playback.selectIndex(
      next.kind === "video" && recording?.kind === "video"
        ? nearestFrame(next, time)
        : 0,
    );
    setOpening(false);
  }
  async function openResource(item: Resource) {
    const token = ++generation.current;
    setError("");
    setOpening(true);
    try {
      const cached = recordings.find((r) => r.id === item.id);
      const next =
        cached ??
        parseRecording(
          await readResource(settings, item.path),
          item.name,
          item.id,
        );
      if (generation.current !== token) return;
      if (!cached) setRecordings((current) => [...current, next]);
      activate(next);
    } catch (e) {
      if (generation.current === token)
        setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (generation.current === token) setOpening(false);
    }
  }
  async function openFiles(files: FileList | null) {
    if (!files?.length) return;
    const token = ++generation.current;
    setError("");
    const accepted: Recording[] = [],
      errors: string[] = [];
    for (const file of Array.from(files)) {
      try {
        if (file.size > 50 * 1024 * 1024)
          throw Error("JSON exceeds the 50 MB viewer limit.");
        accepted.push(
          parseRecording(
            JSON.parse(await file.text()),
            file.name,
            `local-${crypto.randomUUID()}`,
          ),
        );
      } catch (e) {
        errors.push(
          `${file.name}: ${e instanceof Error ? e.message : String(e)}`,
        );
      }
    }
    if (generation.current !== token) return;
    setError(errors.join(" "));
    if (accepted.length) {
      setRecordings((current) => [...current, ...accepted]);
      activate(accepted[0]);
    }
    if (input.current) input.current.value = "";
  }
  async function reference(e: React.FormEvent) {
    e.preventDefault();
    try {
      setError("");
      const item = await library.reference(path);
      setPath("");
      await openResource(item);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }
  function hide(id: string) {
    try {
      library.hide(id);
      removeLoaded(id);
    } catch (e) {
      setError(String(e));
    }
  }
  function removeLoaded(id: string) {
    setRecordings((current) => current.filter((r) => r.id !== id));
    if (active === id) {
      generation.current++;
      playback.seek(0);
      setJoint(0);
      setBodyIndex(0);
      setOpening(false);
      setActiveIds((current) => ({ ...current, [viewKind]: "" }));
    }
  }
  const frame =
      recording?.frames[
        viewKind === "photo"
          ? 0
          : Math.min(playback.index, recording.frames.length - 1)
      ],
    body = frame?.bodies[Math.min(bodyIndex, frame.bodies.length - 1)];
  const floorReference =
    recording?.floorCalibration ?? floorReferences.items[0] ?? null;
  const floor = useMemo(
    () =>
      floorReference
        ? floorDisplayReference(floorReference.result.plane)
        : null,
    [floorReference],
  );
  const displayBody = useMemo(
    () =>
      body && floor
        ? {
            ...body,
            positions: body.positions.map((point) =>
              pointInCloudFrame(point, floor.frame),
            ),
          }
        : body,
    [body, floor],
  );
  const local = modeRecordings.filter((r) => r.id.startsWith("local-"));
  return (
    <main className="workspace">
      <PageHeading
        eyebrow="OFFLINE / KEYPOINT INSPECTION"
        title="Keypoints display"
        description="Inspect skeleton results from your resource directory."
      >
        <button
          onClick={() => {
            void library.refresh();
            void floorReferences.refresh();
          }}
          aria-label="Refresh resources"
        >
          Refresh ↻
        </button>
      </PageHeading>
      {(error || library.error) && (
        <div className="error-banner" role="alert">
          {error || library.error}
        </div>
      )}
      <div className="workbench-grid">
        <aside className="source-panel">
          <div className="panel-heading">
            <span className="eyebrow">SKELETON JSON</span>
            <button
              className="capture-switch source-kind-switch"
              role="switch"
              aria-label="Photo results"
              aria-checked={viewKind === "photo"}
              onClick={() =>
                switchKind(viewKind === "video" ? "photo" : "video")
              }
            >
              <span className={viewKind === "video" ? "active" : ""}>
                Videos
              </span>
              <span className={viewKind === "photo" ? "active" : ""}>
                Photos
              </span>
            </button>
          </div>
          <div className="source-content">
            <div className="resource-directory mono">
              {library.directory || settings.resourceDir}
            </div>
            <details className="add-source">
              <summary>Add JSON</summary>
              <form onSubmit={reference}>
                <label className="field-label">
                  Backend file path
                  <input
                    value={path}
                    onChange={(e) => setPath(e.target.value)}
                    placeholder="/workspace/reference/result.json"
                    required
                  />
                </label>
                <button type="submit">Add reference</button>
              </form>
              <input
                ref={input}
                hidden
                type="file"
                accept=".json,application/json"
                multiple
                aria-label="Open keypoint JSON files"
                onChange={(e) => void openFiles(e.target.files)}
              />
              <button onClick={() => input.current?.click()}>
                Open local JSON
              </button>
              <p className="hint">
                References and hidden items stay in this browser. Local imports
                are kept in memory.
              </p>
            </details>
            <div className="source-list" aria-label="Loaded results">
              {sources.map((item, i) => (
                <div className="source-row" key={item.id}>
                  <button
                    className={`source-item ${active === item.id ? "selected" : ""}`}
                    aria-pressed={active === item.id}
                    onClick={() => void openResource(item)}
                  >
                    <span className="source-index mono">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <span>
                      <strong>{item.name}</strong>
                      <small>
                        {viewKind === "photo"
                          ? "1 photo"
                          : `${item.frames ?? "?"} captures`}
                        {item.external ? " · reference" : ""}
                      </small>
                    </span>
                  </button>
                  <button
                    className="source-hide"
                    aria-label={`Remove ${item.name} from list`}
                    onClick={() => hide(item.id)}
                  >
                    ×
                  </button>
                </div>
              ))}
              {local.map((item) => (
                <div key={item.id} className="source-row">
                  <button
                    className={`source-item ${active === item.id ? "selected" : ""}`}
                    aria-pressed={active === item.id}
                    onClick={() => activate(item)}
                  >
                    <span className="source-index">L</span>
                    <span>
                      <strong>{item.name}</strong>
                      <small>
                        {viewKind === "photo"
                          ? "1 photo"
                          : `${item.frames.length} captures`}{" "}
                        · local
                      </small>
                    </span>
                  </button>
                  <button
                    className="source-hide"
                    aria-label={`Remove ${item.name} from list`}
                    onClick={() => removeLoaded(item.id)}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
            {library.loading && (
              <p className="hint">Loading resource directory…</p>
            )}
            {!library.loading && !sources.length && !local.length && (
              <p className="hint">
                No visible {viewKind} skeleton JSON. Add a reference, open a
                local JSON, or generate results from an RGBD{" "}
                {viewKind === "photo" ? "photo" : "recording"}.
              </p>
            )}
            {opening && <p role="status">Opening result…</p>}
            {recording && (
              <>
                <div className="section-divider" />
                <h2 className="eyebrow">
                  {viewKind === "photo" ? "PHOTO SUMMARY" : "RECORDING SUMMARY"}
                </h2>
                <dl className="summary-list">
                  {viewKind === "photo" ? (
                    <>
                      <div>
                        <dt>Capture ID</dt>
                        <dd>{frame?.id}</dd>
                      </div>
                      <div>
                        <dt>Bodies</dt>
                        <dd>{frame?.bodies.length}</dd>
                      </div>
                      <div>
                        <dt>Status</dt>
                        <dd>{frame?.status.replaceAll("_", " ")}</dd>
                      </div>
                    </>
                  ) : (
                    <>
                      <div>
                        <dt>Duration</dt>
                        <dd className="mono">
                          {recording.frames.at(-1)!.time.toFixed(2)} s
                        </dd>
                      </div>
                      <div>
                        <dt>Captures</dt>
                        <dd>{recording.frames.length}</dd>
                      </div>
                      <div>
                        <dt>With bodies</dt>
                        <dd>{detected}</dd>
                      </div>
                    </>
                  )}
                </dl>
                <div className="section-divider" />
                <h2 className="eyebrow">DISPLAY LAYERS</h2>
                <div className="layer-controls">
                  {(
                    [
                      ["showPoints", "Keypoints"],
                      ["showBones", "Bone connections"],
                      ["showGrid", "Reference grid"],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="check-row">
                      <input
                        type="checkbox"
                        checked={display[key]}
                        onChange={(e) =>
                          setOverrides((v) => ({
                            ...v,
                            [key]: e.target.checked,
                          }))
                        }
                      />
                      {label}
                    </label>
                  ))}
                </div>
                <button
                  className="export-button"
                  onClick={() => downloadResult(recording.raw, recording.name)}
                >
                  Export result JSON ↓
                </button>
              </>
            )}
          </div>
        </aside>
        <div className="viewer-column">
          {recording && frame ? (
            <>
              <SkeletonScene
                recording={recording}
                body={displayBody}
                floor={floor}
                view={view}
                onView={setView}
                joint={joint}
                onJoint={setJoint}
                settings={display}
                status={frame.status}
              />
              {viewKind === "video" && (
                <Timeline
                  recording={recording}
                  index={Math.min(playback.index, recording.frames.length - 1)}
                  playing={playback.playing}
                  speed={playback.speed}
                  seek={playback.seek}
                  toggle={playback.toggle}
                  setSpeed={playback.setSpeed}
                />
              )}
            </>
          ) : (
            <div className="viewer-placeholder">
              <span className="empty-cross">＋</span>
              <h2>Select a skeleton result</h2>
              <p>
                Connect PDSE to read your resource directory, or open a local
                JSON.
              </p>
              <Link href="/settings">Service & resource settings ↗</Link>
            </div>
          )}
        </div>
        {recording && frame && (
          <JointInspector
            recording={recording}
            frame={frame}
            body={displayBody}
            floorReference={floorReference}
            floorSource={recording.floorCalibration ? "result" : "latest"}
            floorError={floorReferences.error}
            floorLoading={floorReferences.loading}
            joint={joint}
            onJoint={setJoint}
            bodyIndex={Math.min(
              bodyIndex,
              Math.max(0, frame.bodies.length - 1),
            )}
            onBody={setBodyIndex}
          />
        )}
      </div>
    </main>
  );
}
