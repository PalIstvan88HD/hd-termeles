'use client';
import type { ReactNode } from 'react';
import TileSection from './tile-section';
/** Áttekintés és kimutatás szakaszai csempeként (lásd tile-section.tsx). */
export default function OverviewSection(props: {
  id: string;
  title: string;
  description?: string;
  children: ReactNode;
  defaultOpen?: boolean;
  group?: string;
}) {
  return <TileSection {...props} />;
}
