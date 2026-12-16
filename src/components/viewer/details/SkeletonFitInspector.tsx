import { useState } from "react";
import type { SkeletonFit } from "@/types/skeleton";
import { SkeletonFitDialog } from "./SkeletonFitDialog";
import styles from "./SkeletonFitInspector.module.css";

export function SkeletonFitInspector({ fit }: { fit: SkeletonFit | null }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={styles.quality}>
      <button
        type="button"
        className={styles.trigger}
        aria-haspopup="dialog"
        disabled={!fit}
        title={
          fit ? "View fit quality" : "Fit a skeleton or open a saved fit first."
        }
        onClick={() => setOpen(true)}
      >
        <span className="eyebrow">FIT QUALITY</span>
        <span className="mono">
          RMSE {fit ? fit.quality.after.rmse_mm.toFixed(2) + " mm" : "—"}
        </span>
      </button>
      {open && fit && (
        <SkeletonFitDialog fit={fit} onClose={() => setOpen(false)} />
      )}
    </div>
  );
}
