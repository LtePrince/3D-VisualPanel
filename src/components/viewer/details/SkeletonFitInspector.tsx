import type { SkeletonFit } from "@/types/skeleton";
import styles from "./SkeletonFitInspector.module.css";

function FitMetrics({ fit }: { fit: SkeletonFit }) {
  const { before, after, constraint_count, pelvis_diagnostic } = fit.quality;
  const { termination_reason, warnings } = fit.optimization;
  return (
    <>
      <div className="quality-row">
        Constraints <span className="mono">{constraint_count}</span>
      </div>
      <table className={styles.values} aria-label="Fit errors in millimeters">
        <thead>
          <tr>
            <th>mm</th>
            <th>Before</th>
            <th>After</th>
          </tr>
        </thead>
        <tbody>
          {(
            [
              ["Mean", "mean_mm"],
              ["RMSE", "rmse_mm"],
              ["Weighted RMSE", "weighted_rmse_mm"],
              ["Max error", "max_mm"],
            ] as const
          ).map(([label, key]) => (
            <tr key={key}>
              <th scope="row">{label}</th>
              <td>{before[key].toFixed(2)}</td>
              <td>{after[key].toFixed(2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {pelvis_diagnostic && (
        <div className="quality-row">
          Pelvis · excluded
          <span className="mono">
            {pelvis_diagnostic.error_after_mm.toFixed(2)} mm
          </span>
        </div>
      )}
      <p
        title={termination_reason}
        className={
          warnings.length || termination_reason === "iteration_limit"
            ? styles.warning
            : "hint"
        }
      >
        {termination_reason === "iteration_limit"
          ? "Iteration limit reached"
          : termination_reason.replaceAll("_", " ")}
      </p>
      {warnings
        .filter((warning) => warning !== "pose_" + termination_reason)
        .map((warning, index) => (
          <div key={index} className={styles.warning}>
            {warning.replaceAll("_", " ")}
          </div>
        ))}
      <p className="hint">
        Errors compare the fit with SDK observations. Unobserved joints are
        model estimates.
      </p>
    </>
  );
}

export function SkeletonFitInspector({ fit }: { fit: SkeletonFit | null }) {
  return (
    <details className={styles.quality} open={!!fit}>
      <summary>
        <span className="eyebrow">FIT QUALITY</span>
        {fit && (
          <span className="mono muted" title="RMSE">
            {fit.quality.after.rmse_mm.toFixed(2)} mm
          </span>
        )}
      </summary>
      {fit ? (
        <FitMetrics fit={fit} />
      ) : (
        <p className="hint">
          Fit a skeleton or open a saved file to see its quality.
        </p>
      )}
    </details>
  );
}
