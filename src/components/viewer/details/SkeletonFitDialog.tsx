import type { ReactNode } from "react";
import type { SkeletonFit } from "@/types/skeleton";
import styles from "./SkeletonFitDialog.module.css";

type Props = { fit: SkeletonFit };

function decimal(value: number, digits = 2) {
  return value.toFixed(digits);
}

function signed(value: number) {
  if (Math.abs(value) < 0.005) return "0.00";
  return (value > 0 ? "+" : "") + decimal(value);
}

function label(value: string) {
  return value.replaceAll("_", " ");
}

function DataTable({
  name,
  columns,
  children,
}: {
  name: string;
  columns: string[];
  children: ReactNode;
}) {
  return (
    <div className={styles.table}>
      <table aria-label={name}>
        <thead>
          <tr>
            {columns.map((title) => (
              <th scope="col" key={title}>
                {title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function Errors({ before, after }: { before: number; after: number }) {
  const change = after - before;
  return (
    <>
      <td>{decimal(before)}</td>
      <td>{decimal(after)}</td>
      <td
        className={
          change < 0 ? styles.accent : change > 0 ? styles.warning : undefined
        }
      >
        {signed(change)}
      </td>
    </>
  );
}

function Overview({ fit }: Props) {
  const { before, after, constraint_count, pelvis_diagnostic } = fit.quality;
  const { termination_reason, warnings, active_pose_indices } =
    fit.optimization;
  const shoulders =
    fit.schema_version === "pdse.skeleton.v2" && fit.quality.shoulders;
  return (
    <section>
      <h3>Overview</h3>
      <div className={styles.overview}>
        <DataTable
          name="Fit errors in millimeters"
          columns={["Error (mm)", "Before", "After", "Change"]}
        >
          {(
            [
              ["Mean", "mean_mm"],
              ["RMSE", "rmse_mm"],
              ["Weighted RMSE", "weighted_rmse_mm"],
              ["Max error", "max_mm"],
            ] as const
          ).map(([title, key]) => (
            <tr key={key}>
              <th scope="row">{title}</th>
              <Errors before={before[key]} after={after[key]} />
            </tr>
          ))}
        </DataTable>
        <dl className={styles.summary}>
          <dt>Position constraints</dt>
          <dd>{constraint_count}</dd>
          {fit.schema_version === "pdse.skeleton.v2" && (
            <>
              <dt>Angular constraints</dt>
              <dd>{fit.quality.angular_residuals.length}</dd>
            </>
          )}
          {active_pose_indices && (
            <>
              <dt>Active pose parameters</dt>
              <dd>{active_pose_indices.length} / 46</dd>
            </>
          )}
          {shoulders && (
            <>
              <dt>Shoulder width error</dt>
              <dd>{signed(shoulders.width_error_mm)} mm</dd>
              <dt>Shoulder midpoint error</dt>
              <dd>{decimal(shoulders.midpoint_error_mm)} mm</dd>
            </>
          )}
          {pelvis_diagnostic && (
            <>
              <dt>Pelvis · excluded</dt>
              <dd>{decimal(pelvis_diagnostic.error_after_mm)} mm</dd>
            </>
          )}
          <dt>Stop reason</dt>
          <dd
            className={
              termination_reason.endsWith("_limit") ? styles.warning : undefined
            }
          >
            {termination_reason === "iteration_limit"
              ? "Iteration limit reached"
              : label(termination_reason)}
          </dd>
        </dl>
      </div>
      <p>
        Errors compare the fit with SDK observations. Negative changes indicate
        smaller errors.
      </p>
      {warnings.length > 0 && (
        <ul className={styles.warning} aria-label="Fit warnings">
          {warnings.map((warning, i) => (
            <li key={i}>{label(warning)}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

function SurfaceErrors({ fit }: Props) {
  const surface =
    fit.schema_version === "pdse.skeleton.v2" && fit.quality.surface;
  if (!surface) return null;
  return (
    <section>
      <h3>Local point cloud refinement</h3>
      <p>
        <strong className={surface.accepted ? styles.accent : styles.warning}>
          {surface.accepted ? "Refinement accepted" : "Keypoint fit retained"}
        </strong>
        {" · "}Views {surface.views.join(", ").toUpperCase()}
        {" · "}Weighted joint RMSE {decimal(surface.keypoint_rmse_mm)} mm →{" "}
        {decimal(fit.quality.after.weighted_rmse_mm)} mm
      </p>
      <DataTable
        name="Surface RMSE in millimeters"
        columns={[
          "Surface RMSE (mm)",
          "Correspondences",
          "Before",
          "After",
          "Change",
        ]}
      >
        <tr>
          <th scope="row">All regions</th>
          <td>{surface.correspondence_count}</td>
          <Errors
            before={surface.before_rmse_mm}
            after={surface.after_rmse_mm}
          />
        </tr>
        {surface.regions.map((region) => (
          <tr key={region.name}>
            <th scope="row">{region.name}</th>
            <td>{region.count}</td>
            <Errors
              before={region.before_rmse_mm}
              after={region.after_rmse_mm}
            />
          </tr>
        ))}
      </DataTable>
      <p className={styles.note}>
        Before uses the keypoint fit. After uses the saved pose.
      </p>
    </section>
  );
}

function JointErrors({ fit }: Props) {
  const alignment = fit.quality.joint_residuals.find(
    (row) => row.source_name === "HEAD",
  )?.head_alignment;
  return (
    <section>
      <h3>Joint errors · mm</h3>
      <p>
        X, Y and Z show the final fit minus the{" "}
        {alignment ? "fitting target" : "SDK position"} in depth-camera
        coordinates.
      </p>
      <DataTable
        name="Joint errors in millimeters"
        columns={[
          "SDK joint",
          "SKEL joint",
          "Weight",
          "Before",
          "After",
          "Change",
          "X",
          "Y",
          "Z",
        ]}
      >
        {fit.quality.joint_residuals.map((joint) => (
          <tr key={joint.source_name}>
            <th scope="row">{joint.source_name}</th>
            <td>{joint.target_name}</td>
            <td>{joint.weight}</td>
            <Errors
              before={joint.error_before_mm}
              after={joint.error_after_mm}
            />
            {joint.residual_xyz_mm.map((value, axis) => (
              <td key={axis}>{signed(value)}</td>
            ))}
          </tr>
        ))}
      </DataTable>
      {alignment && (
        <p className={styles.note}>
          <strong>HEAD uses a corrected target.</strong> Offset from SDK HEAD
          (mm)
          {alignment.offset_mm.map(
            (value, i) => ` · ${"XYZ"[i]} ${signed(value)}`,
          )}
          <br />
          Raw distance after fitting · {decimal(
            alignment.raw_error_after_mm,
          )}{" "}
          mm
          {" · "}Landmarks · {alignment.landmarks.join(", ")}
        </p>
      )}
    </section>
  );
}

function BodyShape({ fit }: Props) {
  const shape = fit.schema_version === "pdse.skeleton.v2" ? fit.shape : null;
  return (
    <section>
      <h3>Body shape</h3>
      <p>
        {shape?.source === "estimated"
          ? "Estimated from segment lengths"
          : "Template shape"}
        {shape?.reason && " · " + label(shape.reason)}. Coefficients stay fixed
        during pose fitting.
      </p>
      <dl className={styles.coefficients} aria-label="Shape coefficients">
        {fit.parameters.betas.map((value, i) => (
          <div key={i}>
            <dt>β{i}</dt>
            <dd>{decimal(value, 4)}</dd>
          </div>
        ))}
      </dl>
      {!!shape?.segments.length && (
        <DataTable
          name="Segment lengths in millimeters"
          columns={[
            "Segment (mm)",
            "SDK",
            "Template",
            "Estimated",
            "Weight",
            "σ (mm)",
          ]}
        >
          {shape.segments.map((segment, i) => (
            <tr key={i}>
              <th scope="row">{label(segment.name)}</th>
              <td>{decimal(segment.observed_mm)}</td>
              <td>{decimal(segment.template_mm)}</td>
              <td>{decimal(segment.estimated_mm)}</td>
              <td>{decimal(segment.weight, 3)}</td>
              <td>
                {segment.sigma_mm === undefined
                  ? "—"
                  : decimal(segment.sigma_mm)}
              </td>
            </tr>
          ))}
        </DataTable>
      )}
    </section>
  );
}

function AngularErrors({ fit }: Props) {
  const rows =
    fit.schema_version === "pdse.skeleton.v2"
      ? fit.quality.angular_residuals
      : [];
  return (
    <section>
      <h3>Angular errors · degrees</h3>
      {rows.length ? (
        <DataTable
          name="Angular errors in degrees"
          columns={[
            "Constraint",
            "Bone",
            "Kind",
            "Weight",
            "Before",
            "After",
            "Change",
          ]}
        >
          {rows.map((row, i) => (
            <tr key={i}>
              <th scope="row">{row.name}</th>
              <td>{row.bone ?? "—"}</td>
              <td>{row.kind}</td>
              <td>{decimal(row.weight, 3)}</td>
              <Errors
                before={row.error_before_deg}
                after={row.error_after_deg}
              />
            </tr>
          ))}
        </DataTable>
      ) : (
        <p>No angular constraints recorded.</p>
      )}
    </section>
  );
}

function SolverStages({ fit }: Props) {
  const stages = fit.optimization.stages;
  const shape = fit.schema_version === "pdse.skeleton.v2" ? fit.shape : null;
  return (
    <section>
      <h3>Optimization stages</h3>
      {stages ? (
        <DataTable
          name="Optimization stages"
          columns={[
            "Stage",
            "Iterations",
            "Initial loss",
            "Final loss",
            "Stop reason",
          ]}
        >
          {shape && (
            <tr>
              <th scope="row">shape</th>
              <td>{shape.iterations}</td>
              <td>{shape.initial_loss.toPrecision(5)}</td>
              <td>{shape.final_loss.toPrecision(5)}</td>
              <td>{shape.reason ? label(shape.reason) : "—"}</td>
            </tr>
          )}
          {stages.map((stage, i) => (
            <tr key={i}>
              <th scope="row">{label(stage.name)}</th>
              <td>{stage.iterations}</td>
              <td>{stage.initial_loss.toPrecision(5)}</td>
              <td>{stage.final_loss.toPrecision(5)}</td>
              <td>{label(stage.termination_reason)}</td>
            </tr>
          ))}
        </DataTable>
      ) : (
        <p>No stage details recorded.</p>
      )}
    </section>
  );
}

function PoseParameters({ fit }: Props) {
  const { active_pose_indices, initial_poses } = fit.optimization;
  const details =
    fit.schema_version === "pdse.skeleton.v2" ? fit.optimization : null;
  return (
    <section>
      <h3>Pose parameters · radians</h3>
      {active_pose_indices && <p>{active_pose_indices.length} of 46 active</p>}
      <DataTable
        name="Pose parameters in radians"
        columns={["Parameter", "Initial", "Final", "State", "Freeze reason"]}
      >
        {fit.parameters.poses_rad.map((value, i) => {
          const active = active_pose_indices?.includes(i);
          return (
            <tr key={i}>
              <th scope="row">
                {i} {details?.pose_names[i]}
              </th>
              <td>{initial_poses ? decimal(initial_poses[i], 4) : "—"}</td>
              <td>{decimal(value, 4)}</td>
              <td className={active ? styles.accent : undefined}>
                {active === undefined ? "—" : active ? "Active" : "Frozen"}
              </td>
              <td>
                {details?.frozen_reasons[i]
                  ? label(details.frozen_reasons[i])
                  : "—"}
              </td>
            </tr>
          );
        })}
      </DataTable>
    </section>
  );
}

function showDialog(element: HTMLDialogElement | null) {
  if (element && !element.open) element.showModal();
}

export function SkeletonFitDialog({
  fit,
  onClose,
}: Props & { onClose: () => void }) {
  return (
    <dialog
      ref={showDialog}
      className={styles.dialog}
      aria-labelledby="fit-quality-title"
      onClose={onClose}
    >
      <header>
        <div>
          <h2 id="fit-quality-title">Fit quality</h2>
          <p>
            Frame {fit.input.frame_id} · Body {fit.input.body_id} · SKEL{" "}
            {fit.model.version} · {fit.model.gender}
          </p>
        </div>
        <form method="dialog">
          <button type="submit" aria-label="Close fit quality">
            ×
          </button>
        </form>
      </header>
      <div
        className={styles.body}
        tabIndex={0}
        role="region"
        aria-label="Fit details"
      >
        <Overview fit={fit} />
        <SurfaceErrors fit={fit} />
        <JointErrors fit={fit} />
        <BodyShape fit={fit} />
        <AngularErrors fit={fit} />
        <SolverStages fit={fit} />
        <PoseParameters fit={fit} />
      </div>
    </dialog>
  );
}
