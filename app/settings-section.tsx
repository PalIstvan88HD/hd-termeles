'use client';
import type { ReactNode } from 'react';
import TileSection from './tile-section';

/** Stabil horgony a szakaszhoz (a címből képezve). */
export const sectionId = (title: string) =>
  'sec-' +
  title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

type Props = { title: string; description?: string; children: ReactNode };

/** Beállítási szakasz csempeként (lásd tile-section.tsx). */
export default function SettingsSection({ title, description, children }: Props) {
  return (
    <TileSection id={sectionId(title)} title={title} description={description} keepMounted>
      {children}
    </TileSection>
  );
}
