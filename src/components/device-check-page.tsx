"use client";
import { Shell } from "./shell";
import { DeviceChecks } from "./device-checks";
export function DeviceCheckPage() {
  return (
    <Shell active="devices">
      <div className="page-heading">
        <div>
          <span className="kicker">READY BEFORE EXAM DAY</span>
          <h1>Check your exam setup.</h1>
          <p>Test your camera, microphone, connection and browser any time.</p>
        </div>
      </div>
      <DeviceChecks />
    </Shell>
  );
}
