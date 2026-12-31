"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useSettings } from "@/contexts/SettingsContext";
import { stopJob } from "@/lib/api/client";
import { captureRigSequence, startRigPreview } from "@/lib/api/rig";
import { RIG_PREVIEW_SETTINGS } from "@/lib/config";
import { jobActive } from "@/types/resources";
import type { RigSequence } from "@/types/rig";
import { useJobs } from "./useJobs";
import { useRigCalibration } from "./useRigCalibration";
import { useRigDevices } from "./useRigDevices";
import { useRigPreview } from "./useRigPreview";

const defaults = {
  offset_us: 160,
  exposure_us: 8000,
};

export function useRig() {
  const { settings } = useSettings();
  const tasks = useJobs();
  const [config, setConfig] = useState(defaults);
  const [sessionId, setSessionId] = useState<string>();
  const [actionError, setActionError] = useState("");
  const [pending, setPending] = useState<"start" | "stop" | "capture">();
  const board = useRigCalibration(settings, tasks, !!pending);
  const owned = useRef<{ id?: string } | null>(null);

  // Only this page's preview may be stopped on navigation. Another client
  // can own the cameras, or promote a preview to a recording via the API.
  useEffect(() => {
    const session: { id?: string } = {};
    owned.current = session;
    const release = () => {
      if (owned.current !== session) return;
      owned.current = null;
      if (session.id) void stopJob(settings, session.id, true).catch(() => {});
    };
    window.addEventListener("pagehide", release);
    return () => {
      window.removeEventListener("pagehide", release);
      release();
    };
  }, [settings]);

  const job = tasks.jobs.find(
    (item) =>
      item.id === sessionId &&
      (item.kind === "rig_preview" || item.kind === "rig_capture"),
  );
  const active = job && jobActive(job) ? job : undefined;
  const busyElsewhere = !active && !board.active && tasks.jobs.some(jobActive);
  const preview = useRigPreview(
    settings,
    active?.status === "running" ? active.id : undefined,
  );
  const cameras = useRigDevices(
    settings,
    !!pending || !!active || busyElsewhere || board.pending || !!board.active,
  );
  const canStart = !!cameras.pair;
  // Leveling only needs A. Automatic preview still needs the recorded pair.
  const levelMasterIndex =
    !cameras.scanning &&
    cameras.master &&
    cameras.master.serial_number === board.selected?.serial_a
      ? cameras.master.index
      : undefined;
  const matchesBoard =
    levelMasterIndex !== undefined &&
    cameras.subordinate?.serial_number === board.selected?.serial_b;
  const live = preview?.data;
  const mismatch =
    live &&
    (live.serial_a !== cameras.master?.serial_number ||
      live.serial_b !== cameras.subordinate?.serial_number);

  useEffect(() => {
    const session = owned.current;
    if (active?.kind !== "rig_preview" && session && session.id === sessionId)
      session.id = undefined;
  }, [active, sessionId]);

  const canCapture =
    !pending &&
    active?.kind === "rig_preview" &&
    active.status === "running" &&
    !!live?.synchronized &&
    !mismatch;

  async function capture(sequence: RigSequence) {
    const session = owned.current;
    if (!session || !canCapture || !active) return;
    // Promotion keeps the same worker and preview stream. Navigation must
    // never cancel an accepted sequence, even while its POST is in flight.
    session.id = undefined;
    setPending("capture");
    setActionError("");
    try {
      const promoted = await captureRigSequence(settings, active.id, sequence);
      board.select(promoted.id);
      tasks.update(promoted);
    } catch (error) {
      if (session === owned.current) session.id = active.id;
      setActionError(error instanceof Error ? error.message : String(error));
    } finally {
      setPending(undefined);
    }
  }

  async function run(action: "start" | "stop") {
    const session = owned.current;
    if (!session || pending) return;
    if (action === "start" ? !cameras.pair : active?.status !== "running")
      return;
    setPending(action);
    setActionError("");
    try {
      if (action === "start" && cameras.pair) {
        const created = await startRigPreview(settings, {
          ...config,
          ...RIG_PREVIEW_SETTINGS,
          ...cameras.pair,
        });
        if (session !== owned.current) {
          void stopJob(settings, created.id, true).catch(() => {});
          return;
        }
        session.id = created.id;
        setSessionId(created.id);
        tasks.update(created);
      } else if (active) {
        tasks.update(await stopJob(settings, active.id));
        session.id = undefined;
      }
    } catch (error) {
      setActionError(error instanceof Error ? error.message : String(error));
    } finally {
      setPending(undefined);
    }
  }

  // Returning to idle triggers discovery. Use the refreshed USB indices and
  // consume the completion even if the pair changed or startup fails.
  const handledCalibration = useRef<string | null>(null);
  const resumePreview = useEffectEvent(() => {
    if (board.job && matchesBoard && canStart) void run("start");
  });
  useEffect(() => {
    if (
      !board.completedId ||
      board.completedId === handledCalibration.current ||
      cameras.scanning
    )
      return;
    handledCalibration.current = board.completedId;
    resumePreview();
  }, [board.completedId, cameras.scanning]);

  const canCalibrate = board.canCalibrate && !cameras.scanning;
  return {
    board: {
      ...board,
      canCalibrate,
      withLevel: levelMasterIndex !== undefined,
      calibrate: (squareMm: number) => {
        if (canCalibrate) return board.calibrate(squareMm, levelMasterIndex);
      },
    },
    matchesBoard,
    canCapture,
    capture,
    config,
    setConfig,
    cameras,
    canStart,
    start: () => run("start"),
    stop: () => run("stop"),
    live: mismatch ? undefined : live,
    waiting: preview?.waiting,
    job,
    active,
    pending,
    busyElsewhere,
    error:
      cameras.error ||
      actionError ||
      tasks.error ||
      job?.error ||
      preview?.error ||
      (mismatch
        ? "Preview serial numbers do not match the selected cameras. Stop and rescan."
        : undefined),
  };
}

export type RigController = ReturnType<typeof useRig>;
