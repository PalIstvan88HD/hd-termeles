'use client';
import { useEffect } from 'react';
// Native hints for nested report folds whose summaries do not have an explicit description.
export default function HeaderHints() {
  useEffect(() => {
    const hint = (e: Event) => {
      const summary = e.target instanceof Element ? e.target.closest('summary') : null;
      if (!summary || summary.hasAttribute('title')) return;
      const details = summary.parentElement;
      if (!(details instanceof HTMLDetailsElement) || details.open) return;
      const label = summary.textContent?.trim() ?? 'Kimutatás';
      const headings = [...details.querySelectorAll('h2,h3,thead th,svg[aria-label]')]
        .filter(el => !summary.contains(el))
        .map(el => el.getAttribute('aria-label') || el.textContent?.trim() || '')
        .filter(Boolean);
      const intro = [...details.children].find(el => el.tagName === 'P')?.textContent?.trim();
      summary.setAttribute(
        'title',
        (headings.length
          ? label + '. Tartalom: ' + [...new Set(headings)].slice(0, 7).join(' · ')
          : intro || label + ' részletei.'
        ).slice(0, 420),
      );
    };
    document.addEventListener('pointerover', hint);
    document.addEventListener('focusin', hint);
    return () => {
      document.removeEventListener('pointerover', hint);
      document.removeEventListener('focusin', hint);
    };
  }, []);
  return null;
}
