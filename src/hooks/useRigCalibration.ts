"use client";

import { useEffect, useState } from "react";
import { stopJob } from "@/lib/api/client";
import { calibrateRig, listRigs } from "@/lib/api/rig";
import { jobActive } from "@/types/resources";
import type { Settings } from "@/types/results";
import type { RigHistory } from "@/types/rig";
import type { useJobs } from "./useJobs";

export const MIN_BOARD_PAIRS = 5;
export const MAX_BOARD_PAIRS = 40;

const eligible = (count: number) =>
  count >= MIN_BOARD_PAIRS && count <= MAX_BOARD_PAIRS;

type HistoryState = {
  revision: string;
  data?: RigHistory;
  error?: string;
};

// A completed or interrupted capture can publish a usable sequence. Reload
// only on publication, not on every progress event or preview update.
export function useRigCalibration(
  settings: Settings,
  tasks: ReturnType<typeof useJobs>,
  cameraPending: boolean,
) {
  const [history, setHistory] = useState<HistoryState>();
  const [retry, setRetry] = useState(0);
  const [selection, setSelection] = useState<string>();
  const [jobId, setJobId] = useState<string>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const published = tasks.jobs.find(
    (job) =>
      (job.kind === "rig_capture" || job.kind === "rig_calibration") &&
      !jobActive(job) &&
      job.output_id,
  );
  const revision = `${published?.output_id ?? ""}:${retry}`;

  useEffect(() => {
    const controller = new AbortController();
    listRigs(settings, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setHistory({ revision, data });
      },
      (reason: unknown) => {
        if (!controller.signal.aborted)
          setHistory({
            revision,
            error: reason instanceof Error ? reason.message : String(reason),
          });
      },
    );
    return () => controller.abort();
  }, [settings, revision]);

  const loading = history?.revision !== revision;
  const captures = history?.data?.captures ?? [];
  const selected =
    captures.find((item) => item.id === selection) ??
    captures.find((item) => eligible(item.count)) ??
    captures[0];
  const result = history?.data?.calibrations.find(
    (item) => item.capture_id === selected?.id,
  );
  const job = tasks.jobs.find(
    (item) => item.kind === "rig_calibration" && item.id === jobId,
  );
  const active = job && jobActive(job) ? job : undefined;
  const validCount = !!selected && eligible(selected.count);
  const canCalibrate =
    validCount &&
    !loading &&
    !cameraPending &&
    !pending &&
    !tasks.jobs.some(jobActive);

  function select(id: string) {
    setSelection(id);
    setError("");
  }

  async function run(
    action:
      | { kind: "calibrate"; squareMm: number; masterIndex?: number }
      | { kind: "cancel" },
  ) {
    if (pending) return;
    if (action.kind === "cancel" ? active?.status !== "running" : !canCalibrate)
      return;
    setPending(true);
    setError("");
    try {
      if (action.kind === "cancel" && active) {
        tasks.update(await stopJob(settings, active.id));
      } else if (action.kind === "calibrate" && selected) {
        const created = await calibrateRig(settings, {
          capture_id: selected.id,
          square_mm: action.squareMm,
          master_index: action.masterIndex,
        });
        setJobId(created.id);
        tasks.update(created);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setPending(false);
    }
  }

  return {
    captures,
    selected,
    select,
    result,
    validCount,
    loading,
    historyError: history?.error,
    retry: () => setRetry((value) => value + 1),
    pending,
    active,
    // Only a job submitted by this panel can request a live preview.
    completedId: job?.status === "completed" ? job.output_id : null,
    job: job?.source_id === selected?.id ? job : undefined,
    error,
    canCalibrate,
    calibrate: (squareMm: number, masterIndex?: number) =>
      run({ kind: "calibrate", squareMm, masterIndex }),
    cancel: () => run({ kind: "cancel" }),
  };
}
