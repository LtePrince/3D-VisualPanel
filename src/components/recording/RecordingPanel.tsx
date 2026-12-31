"use client";

import { PageHeading } from "@/components/layout/PageHeading";
import { JobList, JobStopButton } from "@/components/resources/JobList";
import { RigCameraFields } from "@/components/calibration/RigCameraControls";
import { useRecording, type RecordingController } from "@/hooks/useRecording";
import { RecordingPreview, RigRecordingPreview } from "./RecordingPreview";
import rigStyles from "@/components/calibration/rig.module.css";

function CaptureSwitch({
  label,
  options,
  checked,
  onToggle,
}: {
  label: string;
  options: [string, string];
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-label={label}
      aria-checked={checked}
      className="capture-switch"
      onClick={onToggle}
    >
      <span className={!checked ? "active" : ""}>{options[0]}</span>
      <span className={checked ? "active" : ""}>{options[1]}</span>
    </button>
  );
}

function CaptureFields({ capture }: { capture: RecordingController }) {
  const {
    photo,
    dual,
    stream,
    updateStream,
    delay,
    duration,
    count,
    attached,
  } = capture;
  const seconds = attached
    ? photo
      ? attached.delay
      : attached.duration
    : photo
      ? delay
      : duration;
  const frameRates = stream.depth === "WFOV_UNBINNED" ? [5, 15] : [5, 15, 30];
  return (
    <div className="settings-fields">
      <div className="field-label">
        Camera mode
        <CaptureSwitch
          label="Dual camera mode"
          options={["Single", "Dual"]}
          checked={dual}
          onToggle={capture.toggleDual}
        />
      </div>
      <label className="field-label">
        {photo ? "Photo name" : "Recording name"}
        <input
          value={attached?.filename ?? capture.name}
          onChange={(e) => capture.setName(e.target.value)}
          required
          maxLength={100}
        />
      </label>
      <label className="field-label">
        {photo ? "Capture interval / seconds" : "Wall-clock duration / seconds"}
        <input
          type="number"
          min={photo ? 0 : 1}
          max={photo ? 300 : 3600}
          value={seconds == null || Number.isNaN(seconds) ? "" : seconds}
          onChange={(e) =>
            photo
              ? capture.setDelay(e.target.valueAsNumber)
              : capture.setDuration(e.target.valueAsNumber)
          }
          required
        />
      </label>
      {attached ? (
        <label className="field-label">
          {photo ? "Photo count" : "Elapsed / seconds"}
          <input
            readOnly
            value={
              photo
                ? (attached.photo_count ?? "")
                : attached.elapsed_seconds.toFixed(1)
            }
          />
        </label>
      ) : (
        <>
          <label className="field-label">
            Color resolution
            <select
              value={stream.color}
              onChange={(e) => updateStream({ color: e.target.value })}
            >
              <option>720p</option>
              <option>1080p</option>
            </select>
          </label>
          <label className="field-label">
            Depth mode
            <select
              value={stream.depth}
              onChange={(e) => updateStream({ depth: e.target.value })}
            >
              <option>NFOV_UNBINNED</option>
              <option>NFOV_2X2BINNED</option>
              <option>WFOV_2X2BINNED</option>
              <option>WFOV_UNBINNED</option>
            </select>
          </label>
          {photo ? (
            <label className="field-label">
              Photo count
              <input
                type="number"
                min={1}
                max={1000}
                step={1}
                value={Number.isNaN(count) ? "" : count}
                onChange={(e) => capture.setCount(e.target.valueAsNumber)}
                required
              />
            </label>
          ) : (
            <label className="field-label">
              Frame rate
              <select
                value={stream.fps}
                onChange={(e) => updateStream({ fps: Number(e.target.value) })}
              >
                {frameRates.map((v) => (
                  <option key={v} value={v}>
                    {v} FPS
                  </option>
                ))}
              </select>
            </label>
          )}
        </>
      )}
    </div>
  );
}

function CaptureNote({ capture }: { capture: RecordingController }) {
  const { dual, photo, cameras } = capture;
  if (!dual)
    return (
      <p className="hint section-note">
        {photo
          ? "After camera warmup, capture at the selected interval. Each photo is saved in its own numbered folder. The last preview stays visible for 10 seconds."
          : "Startup is included in the duration, so the saved video may be shorter. Stop & save closes the recorder before publishing a usable RGBD file."}
      </p>
    );
  return (
    <p className="hint section-note">
      {photo
        ? "Each photo is a synchronized RGBD pair. The interval starts after warmup."
        : "Startup counts toward the duration. Stop & save closes both MKVs and saves their synchronized pair index."}
      {cameras.pair && (
        <>
          {" "}
          {cameras.knownOrder
            ? "PDSE checks the selected stream modes before linking the latest matching calibration."
            : cameras.knownOrder === false
              ? "No calibration for this camera order. Check the roles or capture raw data."
              : "Calibration history unavailable. Raw capture is still available."}
        </>
      )}
    </p>
  );
}

export function RecordingPanel() {
  const capture = useRecording();
  const { photo, dual, previewJob, settings, cameras, active } = capture;
  const action = photo ? "Take photo" : "Start recording";
  return (
    <main className="management-page">
      <PageHeading
        eyebrow="CAMERA / FEMTO BOLT"
        title="RGBD recording"
        description="Record RGBD video or take photos with one camera or a synchronized pair."
      />
      {capture.error && (
        <p className="error-banner" role="alert">
          {capture.error}
        </p>
      )}
      <div className="recording-layout">
        <form
          className="settings-section recording-form"
          onSubmit={(event) => {
            event.preventDefault();
            void capture.start();
          }}
        >
          <fieldset disabled={capture.locked}>
            <div className="capture-controls">
              <h2>
                {dual && active
                  ? photo
                    ? "Capturing photos"
                    : "Recording"
                  : action}
              </h2>
              <CaptureSwitch
                label="Photo mode"
                options={["Video", "Photo"]}
                checked={photo}
                onToggle={capture.togglePhoto}
              />
            </div>
            <CaptureFields capture={capture} />
            {dual && !capture.attached && (
              <div
                className={`${rigStyles.card} ${rigStyles.recordingOptions}`}
              >
                <RigCameraFields
                  cameras={cameras}
                  config={capture.config}
                  setConfig={capture.setConfig}
                />
              </div>
            )}
          </fieldset>
          <CaptureNote capture={capture} />
          <div className="recording-footer">
            {dual && active ? (
              <JobStopButton
                job={active}
                onUpdate={capture.update}
                className={rigStyles.stop}
              />
            ) : (
              <button className="primary-button" disabled={!capture.canStart}>
                {capture.submitting ? "Starting…" : action}
              </button>
            )}
            <div className="field-label">
              Destination
              <code className="resource-path">{capture.destination}</code>
            </div>
          </div>
        </form>
        {dual ? (
          <RigRecordingPreview job={capture.active} settings={settings} />
        ) : (
          <RecordingPreview
            key={`${previewJob?.id ?? "idle"}:${previewJob?.status ?? "idle"}`}
            job={previewJob}
            settings={settings}
          />
        )}
      </div>
      <JobList jobs={capture.jobs} onUpdate={capture.update} />
    </main>
  );
}
