"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSettings } from "@/contexts/SettingsContext";
import { useJobs } from "./useJobs";
import { stopJob } from "@/lib/api/client";
import {
  calibrateFloor,
  readCalibration,
  startCalibration,
  watchCalibration,
} from "@/lib/api/jobs";
import type { CalibrationSnapshot } from "@/types/calibration";
import { jobActive } from "@/types/resources";
import type { Settings } from "@/types/results";

export function useCalibration() {
  const { settings } = useSettings();
  const tasks = useJobs();
  const [snapshot, setSnapshot] = useState<CalibrationSnapshot | null>(null);
  const [pending, setPending] = useState(false);
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const owned = useRef<{ settings: Settings; id: string } | null>(null);
  const scope = useRef<object | null>(null);
  const job =
    tasks.jobs.find((item) => item.kind === "calibration" && jobActive(item)) ??
    tasks.jobs.find((item) => item.kind === "calibration");
  const id = job?.id;
  const active = !!job && jobActive(job);

  useEffect(() => {
    const currentScope = {};
    scope.current = currentScope;
    const release = () => {
      const current = owned.current;
      if (!current) return;
      owned.current = null;
      void stopJob(current.settings, current.id, true).catch(() => {});
    };
    window.addEventListener("pagehide", release);
    return () => {
      if (scope.current === currentScope) scope.current = null;
      window.removeEventListener("pagehide", release);
      release();
    };
  }, [settings.serviceUrl, settings.resourceDir]);

  useEffect(() => {
    if (!id) return;
    if (!active) {
      const controller = new AbortController();
      void readCalibration(settings, id, controller.signal)
        .then((data) => {
          if (!controller.signal.aborted) setSnapshot(data);
        })
        .catch(() => {});
      return () => controller.abort();
    }
    owned.current = { settings, id };
    let seenAt = Date.now();
    const clearLive = () =>
      setSnapshot((current) =>
        current?.session_id === id
          ? { ...current, status: "stale", imu: null, cloud: null }
          : current,
      );
    const unsubscribe = watchCalibration(
      settings,
      id,
      (data) => {
        seenAt = Date.now();
        setSnapshot((previous) =>
          previous?.session_id === id && previous.revision > data.revision
            ? previous
            : data,
        );
        setError("");
        if (
          data.calibration.id &&
          !["collecting", "processing"].includes(data.calibration.status)
        )
          setAttemptId((current) =>
            current === data.calibration.id ? null : current,
          );
      },
      (message) => {
        clearLive();
        setError(message);
      },
    );
    const timer = window.setInterval(() => {
      if (Date.now() - seenAt > 3000) clearLive();
    }, 1000);
    return () => {
      unsubscribe();
      window.clearInterval(timer);
    };
  }, [id, active, settings]);

  const start = useCallback(async () => {
    const startingScope = scope.current;
    setPending(true);
    setError("");
    setAttemptId(null);
    try {
      const created = await startCalibration(settings);
      if (scope.current !== startingScope || !startingScope) {
        void stopJob(settings, created.id, true).catch(() => {});
        return;
      }
      owned.current = { settings, id: created.id };
      tasks.update(created);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setPending(false);
    }
  }, [settings, tasks]);

  async function stop() {
    if (!id) return;
    setPending(true);
    setError("");
    try {
      tasks.update(await stopJob(settings, id));
      owned.current = null;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setPending(false);
    }
  }
  async function calibrate() {
    if (!id) return;
    setPending(true);
    setError("");
    try {
      const attempt = await calibrateFloor(settings, id);
      setAttemptId(attempt.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setPending(false);
    }
  }
  const current = snapshot?.session_id === id ? snapshot : null;
  const collecting =
    job?.status === "running" &&
    (!!attemptId ||
      ["collecting", "processing"].includes(current?.calibration.status ?? ""));
  return {
    settings,
    job,
    snapshot: current,
    pending,
    collecting,
    busy: tasks.jobs.some(jobActive),
    error: error || job?.error || tasks.error,
    start,
    stop,
    calibrate,
  };
}
