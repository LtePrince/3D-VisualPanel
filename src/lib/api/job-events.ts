"use client";
import { apiUrl } from "@/lib/api/client";
import type { Job } from "@/types/resources";
import type { Settings } from "@/types/results";

type Listener = {
  sync: () => void;
  update?: (job: Job) => void;
  error: () => void;
};
type Connection = { source: EventSource; listeners: Set<Listener> };
const connections = new Map<string, Connection>();

/** Resources and job controls share one push connection per service. */
export function watchJobEvents(settings: Settings, listener: Listener) {
  const key = settings.serviceUrl;
  let connection = connections.get(key);
  if (!connection) {
    const source = new EventSource(apiUrl(settings, "/jobs/events"));
    const listeners = new Set<Listener>();
    connection = { source, listeners };
    connections.set(key, connection);
    // Initial open and reconnect both read one fresh snapshot, covering events
    // missed while disconnected. There is no interval that queries the service.
    source.onopen = () => listeners.forEach((item) => item.sync());
    source.addEventListener("jobs-finished", () =>
      listeners.forEach((item) => item.sync()),
    );
    source.addEventListener("job-update", (event) => {
      try {
        const job = JSON.parse((event as MessageEvent<string>).data) as Job;
        listeners.forEach((item) => item.update?.(job));
      } catch {
        listeners.forEach((item) => item.error());
      }
    });
    source.onerror = () => listeners.forEach((item) => item.error());
  }
  const current = connection;
  current.listeners.add(listener);
  if (current.source.readyState === EventSource.OPEN) {
    queueMicrotask(() => {
      if (current.listeners.has(listener)) listener.sync();
    });
  }
  return () => {
    current.listeners.delete(listener);
    if (!current.listeners.size) {
      current.source.close();
      connections.delete(key);
    }
  };
}
