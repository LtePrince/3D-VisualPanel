"use client";

import { useEffect, useMemo, useState } from "react";
import { listRigDevices } from "@/lib/api/rig";
import type { Settings } from "@/types/results";
import type { RigDevice } from "@/types/rig";

type Roles = { master?: RigDevice; subordinate?: RigDevice };
type Scan = Roles & {
  request?: { settings: Settings; revision: number };
  devices: RigDevice[];
  error?: string;
};

// Reserve both existing serials before filling gaps. USB indices can change
// between scans even if the same two cameras are still connected.
function assignRoles(devices: RigDevice[], previous: Roles): Roles {
  const find = (device?: RigDevice) =>
    devices.find((item) => item.serial_number === device?.serial_number);
  const master = find(previous.master);
  const subordinate = find(previous.subordinate);
  const available = devices.filter(
    (item) => item !== master && item !== subordinate,
  );
  return {
    master: master ?? available.shift(),
    subordinate: subordinate ?? available.shift(),
  };
}

export function useRigDevices(settings: Settings, busy: boolean) {
  const [revision, setRevision] = useState(0);
  const [scan, setScan] = useState<Scan>({ devices: [] });
  // Each return to idle requires a fresh scan before Start is available.
  const request = useMemo(
    () => (busy ? null : { settings, revision }),
    [busy, settings, revision],
  );
  const scanning = !!request && scan.request !== request;

  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const devices = await listRigDevices(
          request.settings,
          controller.signal,
        );
        if (!controller.signal.aborted)
          setScan((previous) => ({
            request,
            devices,
            ...assignRoles(devices, previous),
          }));
      } catch (error) {
        if (!controller.signal.aborted)
          setScan((previous) => ({
            ...previous,
            request,
            error: error instanceof Error ? error.message : String(error),
          }));
      }
    }, 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [request]);

  const devices = scan.error ? [] : scan.devices;
  const master = scan.error ? undefined : scan.master;
  const subordinate = scan.error ? undefined : scan.subordinate;
  const locked = busy || scanning;
  const pair =
    !locked &&
    master &&
    subordinate &&
    master.index !== subordinate.index &&
    master.serial_number !== subordinate.serial_number
      ? {
          master_index: master.index,
          subordinate_index: subordinate.index,
          master_serial: master.serial_number,
          subordinate_serial: subordinate.serial_number,
        }
      : undefined;

  function select(role: keyof Roles, index: number) {
    const device = devices.find((item) => item.index === index);
    const other = role === "master" ? subordinate : master;
    if (locked || !device || device === other) return;
    setScan({ ...scan, [role]: device });
  }

  return {
    devices,
    master,
    subordinate,
    pair,
    locked,
    scanning,
    error: locked ? undefined : scan.error,
    select,
    swap: () => {
      if (pair) setScan({ ...scan, master: subordinate, subordinate: master });
    },
    rescan: () => {
      if (!locked) setRevision((value) => value + 1);
    },
  };
}
