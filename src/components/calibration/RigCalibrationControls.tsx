import { useSettings } from "@/contexts/SettingsContext";
import type { RigController } from "@/hooks/useRig";
import { MAX_BOARD_PAIRS, MIN_BOARD_PAIRS } from "@/hooks/useRigCalibration";
import { rigBoardUrl, rigCalibrationUrl } from "@/lib/api/rig";
import type { Job } from "@/types/resources";
import type { RigCalibration } from "@/types/rig";
import styles from "./rig.module.css";

function Progress({
  job,
  withLevel = false,
}: {
  job: Job;
  withLevel?: boolean;
}) {
  const total = job.photo_count;
  const leveling = withLevel && !!total && job.captures_read >= total;
  const label = leveling
    ? "Leveling…"
    : job.kind === "rig_capture"
      ? "Capturing"
      : "Calibrating";
  return (
    <div className={styles.progress}>
      <div className={styles.row} role="status">
        <span>{job.status === "stopping" ? "Stopping…" : label}</span>
        <span className="mono">
          {job.captures_read} / {total ?? "—"} pairs
        </span>
      </div>
      <progress
        aria-label={label}
        max={total ?? undefined}
        value={total && !leveling ? job.captures_read : undefined}
      />
      {withLevel && job.status === "running" && (
        <p className="hint">
          Keep both cameras still and the floor in camera A’s view. Leveling
          takes about 10 seconds after board calibration.
        </p>
      )}
    </div>
  );
}

function BoardCapture({ rig }: { rig: RigController }) {
  const { settings } = useSettings();
  const capture = rig.job?.kind === "rig_capture" ? rig.job : undefined;
  const recording = rig.active?.kind === "rig_capture" ? rig.active : undefined;
  return (
    <section className={`settings-section ${styles.card}`}>
      <div className={styles.row}>
        <h2>Board capture</h2>
        <a className="text-link" href={rigBoardUrl(settings)} download>
          ChArUco PDF ↓
        </a>
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          void rig.capture({
            name: String(data.get("name")).trim(),
            count: Number(data.get("count")),
            delay: Number(data.get("delay")),
          });
        }}
      >
        <fieldset
          className={styles.stack}
          disabled={!!recording || rig.pending === "capture"}
        >
          <label className="field-label">
            Sequence name
            <input
              name="name"
              defaultValue="dual"
              required
              maxLength={100}
              pattern={String.raw`.*\S.*`}
            />
          </label>
          <div className={styles.fields}>
            <label className="field-label">
              Pair count
              <input
                type="number"
                name="count"
                min={MIN_BOARD_PAIRS}
                max={MAX_BOARD_PAIRS}
                defaultValue={12}
                required
              />
            </label>
            <label className="field-label">
              Interval / s
              <input
                type="number"
                name="delay"
                min={0}
                max={300}
                defaultValue={2}
                required
              />
            </label>
          </div>
          <button
            type="submit"
            className="primary-button"
            disabled={!rig.canCapture}
          >
            Capture RGBD pairs
          </button>
        </fieldset>
      </form>
      {recording ? (
        <Progress job={recording} />
      ) : capture ? (
        <p role="status" className="hint">
          {capture.status === "completed"
            ? "Capture complete"
            : capture.status === "failed"
              ? "Capture failed"
              : "Capture stopped"}
          {" · "}
          {capture.output_id
            ? `${capture.captures_read} pairs saved`
            : "No pairs saved"}
        </p>
      ) : (
        <p className="hint">
          {rig.canCapture
            ? "Vary the board angle and distance. Hold it still for each pair."
            : "Start both cameras and wait for PAIRED. Keep the board visible in both views."}
        </p>
      )}
    </section>
  );
}

function CalibrationResult({ result }: { result: RigCalibration }) {
  const { settings } = useSettings();
  return (
    <div className={styles.result}>
      <div className={styles.row}>
        <span>Last saved · {result.id.slice(0, 8)}</span>
        <a
          className="text-link"
          href={rigCalibrationUrl(settings, result.id)}
          download
        >
          Extrinsics JSON ↓
        </a>
      </div>
      <dl className={styles.fields}>
        <div>
          <dt className="hint">Reprojection RMS</dt>
          <dd>{result.rms_px.toFixed(2)} px</dd>
        </div>
        <div>
          <dt className="hint">Baseline</dt>
          <dd>{result.baseline_mm.toFixed(1)} mm</dd>
        </div>
      </dl>
      <p className="hint">
        {result.used_indices.length} pairs used · {result.rejected.length}{" "}
        rejected · {result.square_mm} mm squares
      </p>
      {result.level ? (
        <p className="hint">
          Recorded A tilt {result.level.tilt_degrees.toFixed(1)}° ·{" "}
          {result.level.status === "floor" ? "Floor detected" : "IMU only"}
        </p>
      ) : (
        <p className="hint">
          No level saved. Use Calibrate sequence with camera A connected.
        </p>
      )}
      {result.rejected.length > 0 && (
        <details>
          <summary>Rejected pairs</summary>
          <div className={styles.rejections}>
            {result.rejected.map(({ index, reason }) => (
              <p key={index} className="hint">
                #{index} · {reason}
              </p>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

function calibrationHint({
  board,
  cameras,
  active,
  matchesBoard,
  live,
}: RigController) {
  const { selected, result, validCount } = board;
  if (!selected || !validCount)
    return "Use 5–40 distinct board poses. Print at 100% and measure one square.";
  if (cameras.scanning) return "Checking camera A for leveling…";
  if (!board.withLevel)
    return "Extrinsics only. Connect and select the recorded camera A to include leveling.";
  if (cameras.master && cameras.subordinate && !matchesBoard)
    return "This sequence uses a different camera pair or order. A can still be leveled. Preview requires the recorded pair.";
  if (result && live?.calibration_id === result.id)
    return "The live point cloud uses this calibration.";
  if (active) return "Finish capture or stop the cameras before calibrating.";
  if (result)
    return "Start both cameras to preview the latest matching calibration.";
  return "Measure the printed square. Keep both cameras fixed and the floor visible to A.";
}

function BoardCalibration({ rig }: { rig: RigController }) {
  const { board } = rig;
  const { selected, active, result, job } = board;
  const capturing =
    rig.active?.kind === "rig_capture" || rig.pending === "capture";
  const error = board.error || job?.error || board.historyError;

  return (
    <section className={`settings-section ${styles.card}`}>
      <div className={styles.row}>
        <h2>Extrinsic calibration</h2>
        {job && (
          <span className="chip" role="status">
            {job.status}
          </span>
        )}
      </div>
      <form
        className={styles.stack}
        onSubmit={(event) => {
          event.preventDefault();
          if (board.canCalibrate)
            void board.calibrate(
              Number(new FormData(event.currentTarget).get("square")),
            );
        }}
      >
        <label className="field-label">
          Board sequence
          <select
            value={selected?.id ?? ""}
            disabled={
              !selected ||
              board.loading ||
              capturing ||
              board.pending ||
              !!active
            }
            onChange={(event) => board.select(event.target.value)}
          >
            {!selected && (
              <option value="">
                {board.loading ? "Loading…" : "No saved sequences"}
              </option>
            )}
            {board.captures.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} · {item.count} pairs
                {item.complete ? "" : " (partial)"} ·{" "}
                {new Date(item.created * 1000).toLocaleString()}
              </option>
            ))}
          </select>
        </label>
        {selected && (
          <div className={`${styles.row} hint mono`}>
            <span>A · {selected.serial_a}</span>
            <span>B · {selected.serial_b}</span>
          </div>
        )}
        <label className="field-label">
          Measured square / mm
          <input
            key={result?.id}
            type="number"
            name="square"
            min={5}
            max={200}
            step="any"
            defaultValue={result?.square_mm ?? 35}
            required
            disabled={board.pending || !!active}
          />
        </label>
        {active ? (
          <>
            <Progress job={active} withLevel={board.withLevel} />
            <button
              type="button"
              className={styles.stop}
              disabled={board.pending || active.status !== "running"}
              onClick={() => void board.cancel()}
            >
              Cancel calibration
            </button>
          </>
        ) : (
          <button
            type="submit"
            className="primary-button"
            disabled={!board.canCalibrate}
          >
            Calibrate sequence
          </button>
        )}
      </form>
      {error && (
        <p className="error-banner" role="alert">
          {error}
        </p>
      )}
      {board.historyError && (
        <button onClick={board.retry} disabled={board.loading}>
          Retry loading sequences
        </button>
      )}
      {!active && !error && <p className="hint">{calibrationHint(rig)}</p>}
      {result && <CalibrationResult result={result} />}
    </section>
  );
}

export function RigCalibrationControls({ rig }: { rig: RigController }) {
  return (
    <>
      <BoardCapture rig={rig} />
      <BoardCalibration rig={rig} />
    </>
  );
}
