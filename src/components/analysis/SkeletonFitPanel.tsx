import { useState } from "react";
import type { SkeletonFitState } from "@/hooks/useSkeletonFit";
import type { Body } from "@/types/results";
import {
  skeletonFitStrategies,
  type SkeletonFitStrategy,
} from "@/types/skeleton";
import styles from "./SkeletonFitPanel.module.css";

type Props = {
  state: SkeletonFitState;
  bodies: Body[];
  bodyId: number | null;
  onBody: (id: number | null) => void;
  disabledReason: string | null;
};

export function SkeletonFitPanel({
  state,
  bodies,
  bodyId,
  onBody,
  disabledReason,
}: Props) {
  const [chosenVersion, setVersion] = useState("");
  const [gender, setGender] = useState("");
  const [strategy, setStrategy] = useState<SkeletonFitStrategy>("keypoints");
  const versions = [...new Set(state.templates.map((item) => item.version))];
  const version =
    versions.find((item) => item === chosenVersion) ?? versions[0];
  const available = state.templates.filter((item) => item.version === version);
  const template =
    available.length === 1
      ? available[0]
      : available.find((item) => item.gender === gender);
  const { job, selected } = state;
  const displayedStrategy = state.standalone
    ? (selected?.fit_strategy ?? "keypoints")
    : strategy;
  const reason = state.standalone
    ? "Deselect the saved file to fit the current input."
    : state.modelHint ||
      disabledReason ||
      (!versions.length
        ? "No SKEL models available."
        : state.busy
          ? "Another task is active."
          : !template
            ? "Select a gender."
            : "");
  return (
    <section className={styles.panel} aria-label="SKEL fit">
      <h2 className="eyebrow">SKEL FIT</h2>
      <label className={styles.field}>
        Body
        <select
          aria-label="Body"
          value={bodyId ?? ""}
          disabled={bodies.length < 2}
          onChange={(event) =>
            onBody(
              event.target.value === "" ? null : Number(event.target.value),
            )
          }
        >
          {bodies.length !== 1 && (
            <option value="">
              {bodies.length ? "Select body" : "No body"}
            </option>
          )}
          {bodies.map((body) => (
            <option value={body.id} key={body.id}>
              Body {body.id}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.field}>
        Version
        <select
          aria-label="Version"
          value={version ?? ""}
          disabled={!versions.length || !!state.active}
          onChange={(event) => {
            setVersion(event.target.value);
            setGender("");
          }}
        >
          {!versions.length && <option value="">Unavailable</option>}
          {versions.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.field}>
        Gender
        <select
          aria-label="Gender"
          value={template?.gender ?? ""}
          disabled={!available.length || !!state.active}
          onChange={(event) => setGender(event.target.value)}
        >
          {available.length !== 1 && (
            <option value="">
              {available.length ? "Select" : "Unavailable"}
            </option>
          )}
          {available.map((item) => (
            <option key={item.gender} value={item.gender}>
              {item.gender === "female" ? "Female" : "Male"}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.field}>
        Strategy
        <select
          aria-label="Strategy"
          value={displayedStrategy}
          title={
            skeletonFitStrategies.find(
              (item) => item.value === displayedStrategy,
            )?.label
          }
          disabled={state.pending || !!state.active || state.standalone}
          onChange={(event) => {
            const next = skeletonFitStrategies.find(
              (item) => item.value === event.target.value,
            );
            if (next?.enabled) setStrategy(next.value);
          }}
        >
          {skeletonFitStrategies.map(({ value, label, enabled }) => (
            <option key={value} value={value} disabled={!enabled}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {state.active ? (
        <button
          disabled={state.pending || state.active.status === "stopping"}
          onClick={state.cancel}
        >
          {state.active.status === "stopping" ? "Stopping…" : "Cancel fit"}
        </button>
      ) : (
        <button
          className="primary-button"
          disabled={!state.canFit || !!reason}
          onClick={() => template && state.start(template, strategy)}
        >
          {state.pending ? "Submitting…" : "Fit skeleton"}
        </button>
      )}
      {!state.active && !state.pending && reason && <p>{reason}</p>}
      {job && (!selected || state.active) && (
        <p role="status">
          Fit {job.status} · Frame {job.frame_id} · Body {job.body_id} ·{" "}
          {(job.elapsed_seconds ?? 0).toFixed(1)} s
        </p>
      )}
      {state.error && (
        <p className={styles.error} role="alert">
          {state.error}
        </p>
      )}
    </section>
  );
}
