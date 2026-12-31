"use client";

import { useEffect, useMemo, useState } from "react";
import { listRigDevices, listRigs } from "@/lib/api/rig";
import type { Settings } from "@/types/results";
import type { RigCalibration, RigDevice } from "@/types/rig";

type Roles = { master?: RigDevice; subordinate?: RigDevice };
type Scan = Roles & {
  request?: { settings: Settings; revision: number };
  devices: RigDevice[];
  calibrations?: RigCalibration[];
  error?: string;
};

// Reserve both existing serials before filling gaps. USB indices can change
// between scans even if the same two cameras are still connected.
function assignRoles(
  devices: RigDevice[],
  previous: Roles,
  calibrations?: RigCalibration[],
): Roles {
  const find = (device?: RigDevice) =>
    devices.find((item) => item.serial_number === device?.serial_number);
  const master = find(previous.master);
  const subordinate = find(previous.subordinate);
  // Use the newest connected pair on first selection. Manual swaps then
  // survive both USB re-enumeration and the next capture.
  if (!(master && subordinate)) {
    for (const calibration of calibrations ?? []) {
      const a = devices.find(
        (item) => item.serial_number === calibration.serial_a,
      );
      const b = devices.find(
        (item) => item.serial_number === calibration.serial_b,
      );
      if (a && b) return { master: a, subordinate: b };
    }
  }
  const available = devices.filter(
    (item) => item !== master && item !== subordinate,
  );
  return {
    master: master ?? available.shift(),
    subordinate: subordinate ?? available.shift(),
  };
}

export function useRigDevices(
  settings: Settings,
  busy: boolean,
  preferCalibrated = false,
) {
  const [revision, setRevision] = useState(0);
  const [scan, setScan] = useState<Scan>({ devices: [] });
  // Each return to idle requires a fresh scan before Start is available.
  const request = useMemo(
    () => (busy ? null : { settings, revision, preferCalibrated }),
    [busy, settings, revision, preferCalibrated],
  );
  const scanning = !!request && scan.request !== request;

  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const [devices, history] = await Promise.all([
          listRigDevices(request.settings, controller.signal),
          // History is advisory. Raw recording remains available without it.
          request.preferCalibrated
            ? listRigs(request.settings, controller.signal).catch(
                () => undefined,
              )
            : undefined,
        ]);
        if (!controller.signal.aborted)
          setScan((previous) => ({
            request,
            devices,
            calibrations: history?.calibrations,
            ...assignRoles(devices, previous, history?.calibrations),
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
    knownOrder: scan.calibrations?.some(
      (item) =>
        item.serial_a === master?.serial_number &&
        item.serial_b === subordinate?.serial_number,
    ),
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
