import { useRig } from "@/hooks/useRig";
import { RigCameraControls } from "./RigCameraControls";
import { RigCalibrationControls } from "./RigCalibrationControls";
import { RigPointCloud } from "./RigPointCloud";
import { RigPreviewPanel } from "./RigPreviewPanel";
import styles from "./rig.module.css";

export function DualCameraPanel() {
  const rig = useRig();
  return (
    <div className={styles.layout}>
      <div className={styles.column}>
        <section className={`settings-section ${styles.card}`}>
          <RigCameraControls rig={rig} />
          {rig.error ? (
            <p role="alert" className="error-banner">
              {rig.error}
            </p>
          ) : (
            rig.busyElsewhere && (
              <p className="hint">Another PDSE job is running.</p>
            )
          )}
        </section>
        <RigCalibrationControls rig={rig} />
      </div>
      <div className={`${styles.column} ${styles.previewColumn}`}>
        <RigPreviewPanel rig={rig} />
        <RigPointCloud rig={rig} />
      </div>
    </div>
  );
}
