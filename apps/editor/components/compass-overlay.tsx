"use client";

import type { CSSProperties } from "react";

type CompassOverlayProps = {
  cameraHeading: number;
  headingLabel: string;
};

/**
 * Top-right compass indicator synchronized with the editor camera heading.
 */
export function CompassOverlay({ cameraHeading, headingLabel }: CompassOverlayProps) {
  return (
    <div className="compass-overlay" aria-live="polite">
      <div
        className="compass-ring"
        style={{ "--compass-rotation": `${-cameraHeading}deg` } as CSSProperties}
      >
        <span className="compass-mark compass-mark-n">N</span>
        <span className="compass-mark compass-mark-e">E</span>
        <span className="compass-mark compass-mark-s">S</span>
        <span className="compass-mark compass-mark-w">W</span>
        <span className="compass-needle" />
      </div>
      <div className="compass-readout">
        <strong>{headingLabel}</strong>
        <span>{Math.round(cameraHeading)}°</span>
      </div>
    </div>
  );
}
