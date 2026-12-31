"use client";
import { useEffect, useState, useCallback, useRef } from "react";
import { useSettings } from "@/contexts/SettingsContext";
import { listJobs } from "@/lib/api/client";
import { watchJobEvents } from "@/lib/api/job-events";
import { jobActive, type Job } from "@/types/resources";
export function useJobs() {
  const { settings, ready } = useSettings();
  const [jobs, setJobs] = useState<Job[]>([]),
    [error, setError] = useState("");
  const updateVersion = useRef(0);
  const jobVersions = useRef(new Map<string, number>());
  const update = useCallback((job: Job) => {
    jobVersions.current.set(job.id, ++updateVersion.current);
    setJobs((current) => {
      const previous = current.find((item) => item.id === job.id);
      // A late POST response or progress event cannot undo completion/stop.
      if (
        previous &&
        ((!jobActive(previous) && jobActive(job)) ||
          (previous.kind === "rig_capture" && job.kind === "rig_preview") ||
          (previous.status === "stopping" && job.status === "running"))
      )
        return current;
      return [job, ...current.filter((item) => item.id !== job.id)].sort(
        (a, b) => b.created - a.created,
      );
    });
  }, []);
  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      const version = updateVersion.current;
      try {
        const data = await listJobs(settings, signal);
        if (!signal?.aborted) {
          setJobs((current) => {
            const merged = new Map(data.map((job) => [job.id, job]));
            // Preserve events/POST responses received while this snapshot was
            // in flight; an older GET must not erase a newly started job.
            for (const job of current) {
              if ((jobVersions.current.get(job.id) ?? 0) > version)
                merged.set(job.id, job);
            }
            return [...merged.values()].sort((a, b) => b.created - a.created);
          });
          setError("");
        }
      } catch (e) {
        if (!signal?.aborted)
          setError(e instanceof Error ? e.message : String(e));
      }
    },
    [settings],
  );
  useEffect(() => {
    if (!ready) return;
    let controller: AbortController | null = null;
    const unsubscribe = watchJobEvents(settings, {
      sync: () => {
        controller?.abort();
        controller = new AbortController();
        void refresh(controller.signal);
      },
      update,
      error: () =>
        setError("Live task updates disconnected. Check PDSE; reconnecting…"),
    });
    return () => {
      unsubscribe();
      controller?.abort();
    };
  }, [ready, refresh, settings, update]);
  return { jobs, error, update };
}
