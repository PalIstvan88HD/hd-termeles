'use client';
import type { ReactNode } from 'react';
export default function PinnedChart({
  width,
  height,
  axisWidth,
  axis,
  children,
  onMouseLeave,
}: {
  width: number;
  height: number;
  axisWidth: number;
  axis?: ReactNode;
  children: ReactNode;
  onMouseLeave?: () => void;
}) {
  return (
    <div className="pinned-chart" onMouseLeave={onMouseLeave}>
      <div className="pinned-chart-axis" aria-hidden="true" inert style={{ width: axisWidth, height }}>
        <div style={{ width: axis ? axisWidth : width, minWidth: axis ? axisWidth : width, height }}>
          {axis ?? children}
        </div>
      </div>
      <div className="pinned-chart-scroll">
        <div className="pinned-chart-canvas" style={{ minWidth: width, height }}>
          {children}
        </div>
      </div>
    </div>
  );
}
