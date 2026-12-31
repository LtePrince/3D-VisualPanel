import type { ReactNode } from "react";
import type { RigController } from "@/hooks/useRig";
import styles from "./rig.module.css";

function CameraRoles({ cameras }: { cameras: RigController["cameras"] }) {
  const { master, subordinate, devices, scanning, locked } = cameras;
  const placeholder = scanning ? "Scanning…" : "No camera";
  return (
    <fieldset className={styles.roles} disabled={locked} aria-busy={scanning}>
      <div className={styles.cameraHeader}>
        <h2>Camera</h2>
        <button type="button" onClick={cameras.rescan}>
          <svg aria-hidden="true" viewBox="0 0 16 16">
            <path d="M14 6A6 6 0 1 0 13.5 11M14 2v4h-4" />
          </svg>
          Rescan cameras
        </button>
        <button type="button" disabled={!cameras.pair} onClick={cameras.swap}>
          <svg aria-hidden="true" viewBox="0 0 16 16">
            <path d="M2 5h12l-3-3M14 11H2l3 3" />
          </svg>
          Swap roles
        </button>
      </div>
      {(["master", "subordinate"] as const).map((role) => {
        const selected = cameras[role];
        const other = role === "master" ? subordinate : master;
        return (
          <label key={role} className="field-label">
            {role === "master" ? "A · Master" : "B · Subordinate"}
            <select
              required
              className="mono"
              value={selected?.index ?? ""}
              title={selected?.serial_number}
              disabled={devices.length < 2}
              onChange={(event) =>
                cameras.select(role, Number(event.target.value))
              }
            >
              {!selected && (
                <option value="" disabled>
                  {placeholder}
                </option>
              )}
              {devices.map(({ index, serial_number }) => (
                <option
                  key={serial_number}
                  value={index}
                  disabled={index === other?.index}
                >
                  {index} · {serial_number}
                </option>
              ))}
            </select>
          </label>
        );
      })}
      {scanning && (
        <p className="hint" role="status">
          Scanning cameras…
        </p>
      )}
      {!locked && !cameras.error && devices.length < 2 && (
        <p className="hint" role="status">
          {devices.length ? "One camera found." : "No cameras found."} Connect
          two cameras and rescan.
        </p>
      )}
    </fieldset>
  );
}

/** Calibration and recording share device selection and wired timing controls. */
export function RigCameraFields({
  cameras,
  config,
  setConfig,
  children,
}: Pick<RigController, "cameras" | "config" | "setConfig"> & {
  children?: ReactNode;
}) {
  function numberInput(
    key: keyof typeof config,
    label: string,
    min: number,
    max: number,
  ) {
    return (
      <label className="field-label">
        {label}
        <input
          type="number"
          required
          min={min}
          max={max}
          step={key === "exposure_us" ? 100 : 1}
          value={Number.isNaN(config[key]) ? "" : config[key]}
          onInvalid={(event) => {
            const details = event.currentTarget.closest("details");
            if (details) details.open = true;
          }}
          onChange={(event) =>
            setConfig({ ...config, [key]: event.target.valueAsNumber })
          }
        />
      </label>
    );
  }

  return (
    <>
      <CameraRoles cameras={cameras} />
      {children}
      <details>
        <summary>Camera and sync settings</summary>
        <fieldset disabled={cameras.locked} className={styles.fields}>
          {numberInput("exposure_us", "Exposure / µs", 500, 30000)}
          {numberInput("offset_us", "B delay / µs", 160, 1000)}
        </fieldset>
      </details>
    </>
  );
}

export function RigCameraControls({ rig }: { rig: RigController }) {
  const stopping = rig.active?.status === "stopping" || rig.pending === "stop";
  return (
    <form
      className={styles.stack}
      onSubmit={(event) => {
        event.preventDefault();
        if (rig.canStart) void rig.start();
      }}
    >
      <RigCameraFields
        cameras={rig.cameras}
        config={rig.config}
        setConfig={rig.setConfig}
      >
        <div className={styles.buttons}>
          <button
            type="submit"
            className={rig.active ? undefined : "primary-button"}
            disabled={!rig.canStart}
          >
            Start camera
          </button>
          <button
            type="button"
            className={styles.stop}
            disabled={rig.active?.status !== "running" || !!rig.pending}
            onClick={() => void rig.stop()}
          >
            {stopping ? "Stopping…" : "Stop camera"}
          </button>
        </div>
      </RigCameraFields>
    </form>
  );
}
