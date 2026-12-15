"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useResources } from "@/hooks/useResources";
import { useFloorReferences } from "@/hooks/useFloorReferences";
import { usePlayback } from "@/hooks/usePlayback";
import { readKeypointSource, readResource } from "@/lib/api/client";
import { parseRecording, nearestFrame } from "@/lib/results/parse";
import { DEFAULT_VIEW } from "@/lib/visualization/coordinates";
import {
  floorDisplayReference,
  pointInCloudFrame,
} from "@/lib/visualization/point-cloud";
import type { FloorReference } from "@/types/calibration";
import type { Body, Recording, Settings } from "@/types/results";
import type { Resource } from "@/types/resources";

async function loadRecording(
  settings: Settings,
  item: Pick<Resource, "path" | "name" | "id">,
  fingerprint: boolean,
  signal?: AbortSignal,
): Promise<Recording> {
  if (!fingerprint) {
    return parseRecording(
      await readResource(settings, item.path, signal),
      item.name,
      item.id,
    );
  }
  const { raw, sha256 } = await readKeypointSource(settings, item.path, signal);
  return { ...parseRecording(raw, item.name, item.id), sha256 };
}

// Both pages have their own selection, camera and playback state.
export function useKeypointSources({
  fingerprint = false,
  onSourceChange,
}: {
  fingerprint?: boolean;
  onSourceChange: () => void;
}) {
  const library = useResources(),
    { settings } = library;
  const floorReferences = useFloorReferences();
  const [recordings, setRecordings] = useState<Recording[]>([]),
    [viewKind, setViewKind] = useState<Recording["kind"]>("video"),
    [activeIds, setActiveIds] = useState({ video: "", photo: "" });
  const [joint, setJoint] = useState(0),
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
    loadRecording(
      settings,
      { path: firstPath, name: firstName, id: firstId },
      fingerprint,
      controller.signal,
    )
      .then((result) => {
        if (!controller.signal.aborted && generation.current === token) {
          setRecordings((current) =>
            current.some((r) => r.id === result.id)
              ? current
              : [...current, result],
          );
          setJoint(0);
          setActiveIds((current) => ({ ...current, [result.kind]: result.id }));
          setViewKind(result.kind);
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted && generation.current === token)
          setError(String(e));
      });
    return () => controller.abort();
  }, [active, firstPath, firstId, firstName, settings, viewKind, fingerprint]);
  function switchKind(next: Recording["kind"]) {
    generation.current++;
    onSourceChange();
    playback.seek(0);
    setJoint(0);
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
    onSourceChange();
    setActiveIds((current) => ({ ...current, [next.kind]: next.id }));
    setViewKind(next.kind);
    setJoint(Math.max(0, next.jointNames.indexOf(name ?? "PELVIS")));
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
      const next = await loadRecording(settings, item, fingerprint);
      if (generation.current !== token) return;
      // A resource ID identifies a path. Only the digest identifies a saved fit's input.
      if (
        active === item.id &&
        next.sha256 &&
        next.sha256 === recording?.sha256
      )
        return;
      setRecordings((current) => [
        ...current.filter((r) => r.id !== item.id),
        next,
      ]);
      activate(next);
    } catch (e) {
      if (generation.current !== token) return;
      if (active === item.id) removeLoaded(item.id);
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
      onSourceChange();
      setOpening(false);
      setActiveIds((current) => ({ ...current, [viewKind]: "" }));
    }
  }
  const frameIndex =
    recording && viewKind === "video"
      ? Math.min(playback.index, recording.frames.length - 1)
      : 0;
  const frame = recording?.frames[frameIndex];

  const local = modeRecordings.filter((r) => r.id.startsWith("local-"));
  function refresh() {
    void library.refresh();
    void floorReferences.refresh();
    const source = sources.find((item) => item.id === active);
    if (source) void openResource(source);
  }
  return {
    settings,
    floorReferences,
    recording,
    frame,
    frameIndex,
    detected,
    playback,
    joint,
    setJoint,
    view,
    setView,
    display,
    setOverrides,
    refresh,
    error: error || library.error,
    files: {
      directory: library.directory || settings.resourceDir,
      loading: library.loading,
      viewKind,
      switchKind,
      active,
      sources,
      media: library.visible.filter(
        (item) =>
          item.valid && (item.kind === "photo" || item.kind === "video"),
      ),
      local,
      opening,
      path,
      setPath,
      input,
      openFiles,
      reference,
      openResource,
      hide,
      activate,
      removeLoaded,
    },
  };
}

export type KeypointSourceState = ReturnType<typeof useKeypointSources>;

export function useDisplayFrame(
  body: Body | undefined,
  floorReference: FloorReference | null,
) {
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
  return { floor, displayBody };
}
