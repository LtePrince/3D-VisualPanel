"use client";
import { useState } from "react";
import { useSettings } from "@/contexts/SettingsContext";
import {
  useKeypointSources,
  useDisplayFrame,
} from "@/hooks/useKeypointSources";
import { SkeletonScene } from "@/components/viewer/scene/SkeletonScene";
import { JointInspector } from "@/components/viewer/details/JointInspector";
import { Timeline } from "@/components/playback/Timeline";
import { PageHeading } from "@/components/layout/PageHeading";
import {
  KeypointSources,
  KeypointLayers,
  EmptyViewer,
} from "./KeypointSources";

export function KeypointWorkbench() {
  const { settings } = useSettings();
  return <Workbench key={`${settings.serviceUrl}:${settings.resourceDir}`} />;
}
function Workbench() {
  const [bodyIndex, setBodyIndex] = useState(0);
  const state = useKeypointSources({ onSourceChange: () => setBodyIndex(0) });
  const {
    recording,
    frame,
    frameIndex,
    playback,
    view,
    setView,
    joint,
    setJoint,
    detected,
    floorReferences,
    files,
    display,
    error,
    refresh,
  } = state;
  const body = frame?.bodies[Math.min(bodyIndex, frame.bodies.length - 1)];
  const floorReference =
    recording?.floorCalibration ?? floorReferences.items[0] ?? null;
  const { floor, displayBody } = useDisplayFrame(body, floorReference);
  return (
    <main className="workspace">
      <PageHeading
        eyebrow="OFFLINE / KEYPOINT INSPECTION"
        title="Keypoints display"
        description="Inspect skeleton results from your resource directory."
      >
        <button onClick={refresh} aria-label="Refresh resources">
          Refresh ↻
        </button>
      </PageHeading>
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      <div className="workbench-grid">
        <KeypointSources files={files}>
          {recording?.kind === "video" && (
            <>
              <div className="section-divider" />
              <h2 className="eyebrow">RECORDING SUMMARY</h2>
              <dl className="summary-list">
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
              </dl>
            </>
          )}
          <KeypointLayers state={state} />
        </KeypointSources>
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
              {recording.kind === "video" && (
                <Timeline
                  recording={recording}
                  index={frameIndex}
                  playing={playback.playing}
                  speed={playback.speed}
                  seek={playback.seek}
                  toggle={playback.toggle}
                  setSpeed={playback.setSpeed}
                />
              )}
            </>
          ) : (
            <EmptyViewer />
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
