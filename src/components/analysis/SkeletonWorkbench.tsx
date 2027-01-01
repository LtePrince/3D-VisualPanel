"use client";
import { useState } from "react";
import dynamic from "next/dynamic";
import { useSettings } from "@/contexts/SettingsContext";
import {
  useKeypointSources,
  useDisplayFrame,
} from "@/hooks/useKeypointSources";
import { SkeletonSourceSelect } from "./SkeletonSourceSelect";
import { SkeletonResultsPanel } from "./SkeletonResultsPanel";
import type { SceneView } from "@/lib/visualization/coordinates";
import { SkeletonScene } from "@/components/viewer/scene/SkeletonScene";
import { Timeline } from "@/components/playback/Timeline";
import { PageHeading } from "@/components/layout/PageHeading";
import type { JointSelection, SkeletonLayers } from "@/types/skeleton";
import { getSkeletonSelection, resolveRgbSource } from "@/lib/results/skeleton";
import { useSkeletonFit } from "@/hooks/useSkeletonFit";
import { useSkeletonClouds } from "@/hooks/useSkeletonClouds";
import { SkeletonFitPanel } from "./SkeletonFitPanel";
import { SkeletonFitInspector } from "@/components/viewer/details/SkeletonFitInspector";
import { SkeletonRgbPreview } from "./SkeletonRgbPreview";
import rgbStyles from "./SkeletonRgbPreview.module.css";

const SkeletonFitScene = dynamic(() =>
  import("@/components/viewer/scene/SkeletonFitScene").then(
    (module) => module.SkeletonFitScene,
  ),
);

export function SkeletonWorkbench() {
  const { settings } = useSettings();
  return <Workbench key={`${settings.serviceUrl}:${settings.resourceDir}`} />;
}
function Workbench() {
  const [confirmedBody, setConfirmedBody] = useState<number | null>(null);
  const state = useKeypointSources({
    fingerprint: true,
    onSourceChange: resetSelection,
  });
  const {
    settings,
    recording,
    frame,
    frameIndex,
    playback,
    view,
    setView,
    joint,
    setJoint,
    floorReferences,
    files,
    error,
    refresh,
  } = state;
  const { sources, active, directory } = files;
  const [fitJoint, setFitJoint] = useState<JointSelection | null>(null);
  const [layerSelection, setLayers] = useState<SkeletonLayers>();
  const layers: SkeletonLayers = layerSelection ?? {
    observation: settings.showPoints,
    joints: true,
    connections: settings.showBones,
    skeletonMesh: true,
    skinMesh: false,
    cloudA: false,
    cloudB: false,
    residuals: false,
    grid: settings.showGrid,
  };
  const chosenBodyId =
    frame?.bodies.length === 1 ? frame.bodies[0].id : confirmedBody;
  // The ordinary viewer may preview the first person. A fit never inherits that fallback.
  const body =
    frame?.bodies.find((item) => item.id === chosenBodyId) ?? frame?.bodies[0];
  const resource = sources.find((item) => item.id === active);
  const selection =
    recording && resource && !playback.playing
      ? getSkeletonSelection(recording, frameIndex, resource, chosenBodyId)
      : null;
  function unavailableReason() {
    if (playback.playing) return "Pause to fit a frame.";
    if (files.opening) return "Opening result…";
    if (!recording || !resource) return "Select a keypoint result.";
    if (!frame?.bodies.length)
      return frame?.status === "missing_depth"
        ? "Missing depth."
        : "No body in this frame.";
    if (chosenBodyId === null) return "Choose a body to fit.";
    if (!recording.sha256)
      return "Reopen this file with a PDSE server that supports SKEL.";
    if (!selection)
      return "A PDSE frame with joint confidence and validity is required.";
    return null;
  }
  const fitState = useSkeletonFit(selection, directory, playback.playing);
  const { fit, selected, standalone } = fitState;
  const dual = fit ? fit.input.camera_mode === "dual" : !!recording?.rig;
  const cloudSource = fit
    ? { ...fit.input, path: fit.input.keypoints_file }
    : selected
      ? null
      : selection;
  function cloudHint() {
    if (playback.playing) return "Pause to load point clouds.";
    if (files.opening) return "Opening result…";
    if (selected && !fit)
      return fitState.fileError
        ? "Point cloud unavailable."
        : "Loading saved fit…";
    if (frame && frame.bodies.length > 1 && chosenBodyId === null)
      return "Choose a body to load point clouds.";
    return null;
  }
  const { clouds, message: cloudMessage } = useSkeletonClouds(
    playback.playing || files.opening ? null : cloudSource,
    layers.cloudA,
    dual && layers.cloudB,
    cloudHint(),
  );
  const rgbSource =
    playback.playing || files.opening
      ? null
      : resolveRgbSource(
          files.media,
          fit,
          resource && !standalone ? recording : null,
          frameIndex,
        );
  const keypointView: SceneView =
    view.preset === "back" ? { ...view, preset: "orbit" } : view;
  const currentName = recording?.jointNames[joint] ?? "";
  const selectedJoint: JointSelection = fitJoint ?? {
    layer: "observation",
    name: fit?.observation.joint_names.includes(currentName)
      ? currentName
      : "PELVIS",
  };
  const floorReference = fit
    ? (fit.floor_calibration ??
      (fit.input.camera_mode === "dual"
        ? null
        : (floorReferences.items[0] ?? null)))
    : state.keypointFloor;
  const { floor, displayBody } = useDisplayFrame(body, floorReference);
  function resetSelection(bodyId: number | null = null) {
    fitState.close();
    setConfirmedBody(bodyId);
    setFitJoint(null);
  }
  function selectObservation(index: number) {
    setFitJoint(null);
    setJoint(index);
  }
  return (
    <main className="workspace skeleton-workspace">
      <PageHeading
        eyebrow="OFFLINE / SKEL FITTING"
        title="Skeleton display"
        description="Fit a single frame and compare the skeleton with its keypoints."
      >
        <button
          onClick={() => {
            refresh();
            fitState.reload();
          }}
          aria-label="Refresh resources"
        >
          Refresh ↻
        </button>
      </PageHeading>
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      <div className="workbench-grid">
        <aside className="source-panel">
          <SkeletonSourceSelect files={files} />
          <SkeletonFitPanel
            state={fitState}
            bodies={frame?.bodies ?? []}
            bodyId={chosenBodyId}
            onBody={(id) => {
              playback.pause();
              resetSelection(id);
            }}
            disabledReason={unavailableReason()}
          />
          <SkeletonFitInspector
            key={fit ? selected?.id : undefined}
            fit={fit}
          />
        </aside>
        <div className={`viewer-column ${rgbStyles.column}`}>
          {fit && selected ? (
            <SkeletonFitScene
              fit={fit}
              runId={selected.id}
              settings={settings}
              layers={layers}
              clouds={clouds}
              floor={floor}
              view={view}
              onView={setView}
              joint={selectedJoint}
              onJoint={setFitJoint}
            />
          ) : standalone ? (
            <div className="viewer-placeholder">
              <h2>
                {fitState.fileError
                  ? "Saved fit unavailable"
                  : "Loading saved fit…"}
              </h2>
            </div>
          ) : recording && frame ? (
            <SkeletonScene
              recording={recording}
              body={displayBody}
              clouds={clouds}
              floor={floor}
              view={keypointView}
              onView={setView}
              joint={joint}
              onJoint={selectObservation}
              settings={{
                ...settings,
                showPoints: layers.observation,
                showBones: layers.connections,
                showGrid: layers.grid,
              }}
              status={frame.status}
            />
          ) : (
            <div className="viewer-placeholder">
              <h2>Select a keypoint JSON or saved fit</h2>
              <p>Manage input files in Resources or Keypoints display.</p>
            </div>
          )}
          {(fit || (recording && !standalone)) && (
            <SkeletonRgbPreview source={rgbSource} playing={playback.playing} />
          )}
          {recording && !standalone && (
            <Timeline
              recording={recording}
              index={frameIndex}
              playing={playback.playing}
              speed={playback.speed}
              seek={(index) => {
                resetSelection();
                playback.seek(index);
              }}
              toggle={() => {
                resetSelection();
                playback.toggle();
              }}
              setSpeed={playback.setSpeed}
            />
          )}
        </div>
        <SkeletonResultsPanel
          state={fitState}
          layers={layers}
          dual={dual}
          cloudMessage={cloudMessage}
          onLayersChange={setLayers}
          opening={files.opening}
        />
      </div>
    </main>
  );
}
