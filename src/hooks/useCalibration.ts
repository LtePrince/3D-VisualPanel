"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSettings } from "@/contexts/SettingsContext";
import { useJobs } from "./useJobs";
import { api, apiUrl, stopJob } from "@/lib/api/client";
import { parseCalibrationSnapshot } from "@/lib/api/calibration";
import type { CalibrationSnapshot } from "@/types/calibration";
import { jobActive, type Job } from "@/types/resources";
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
      void fetch(apiUrl(current.settings, `/jobs/${current.id}/stop`), {
        method: "POST",
        keepalive: true,
      }).catch(() => {});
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
    const controller = new AbortController();
    if (!active) {
      void api<CalibrationSnapshot>(settings, `/jobs/${id}/calibration`, {
        signal: controller.signal,
      })
        .then((data) => {
          if (!controller.signal.aborted) setSnapshot(data);
        })
        .catch(() => {});
      return () => controller.abort();
    }
    owned.current = { settings, id };
    let seenAt = Date.now();
    const stream = new EventSource(
      apiUrl(settings, `/jobs/${id}/calibration/events`),
    );
    const clearLive = () =>
      setSnapshot((current) =>
        current?.session_id === id
          ? { ...current, status: "stale", imu: null, cloud: null }
          : current,
      );
    stream.addEventListener("calibration-update", (event) => {
      try {
        const data = parseCalibrationSnapshot((event as MessageEvent).data);
        if (
          data.session_id !== id ||
          !Number.isFinite(data.revision) ||
          !data.calibration
        )
          throw Error("Invalid calibration update");
        seenAt = Date.now();
        setSnapshot((previous) =>
          previous?.session_id === id && previous.revision > data.revision
            ? previous
            : data,
        );
        setError("");
        if (!["running", "stopping"].includes(data.job_status)) stream.close();
        if (
          data.calibration.id &&
          !["collecting", "processing"].includes(data.calibration.status)
        )
          setAttemptId((current) =>
            current === data.calibration.id ? null : current,
          );
      } catch {
        clearLive();
        setError(
          "Invalid camera data received. Stop the camera and reconnect.",
        );
      }
    });
    stream.onerror = () => {
      clearLive();
      setError("Camera updates disconnected. Reconnecting…");
    };
    const timer = window.setInterval(() => {
      if (Date.now() - seenAt > 3000) clearLive();
    }, 1000);
    return () => {
      stream.close();
      window.clearInterval(timer);
      controller.abort();
    };
  }, [id, active, settings]);

  const start = useCallback(async () => {
    const startingScope = scope.current;
    setPending(true);
    setError("");
    setAttemptId(null);
    try {
      const created = await api<Job>(settings, "/jobs/calibration", {
        method: "POST",
      });
      if (scope.current !== startingScope || !startingScope) {
        void fetch(apiUrl(settings, `/jobs/${created.id}/stop`), {
          method: "POST",
          keepalive: true,
        }).catch(() => {});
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
      const attempt = await api<{ id: string }>(
        settings,
        `/jobs/${id}/calibrate`,
        { method: "POST" },
      );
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
