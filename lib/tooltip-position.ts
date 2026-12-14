export function tooltipPosition(
  rect: { left: number; right: number; top: number; bottom: number },
  viewport: { width: number; height: number },
) {
  const margin = 12,
    gap = 10,
    width = Math.min(350, viewport.width - margin * 2),
    height = Math.min(490, viewport.height - margin * 2),
    top = Math.max(margin, Math.min(rect.top, viewport.height - height - margin));
  const right = viewport.width - margin - rect.right - gap,
    left = rect.left - gap - margin;
  if (right >= Math.min(230, width))
    return { left: rect.right + gap, top, width: Math.min(width, right), maxHeight: height };
  if (left >= Math.min(230, width)) {
    const w = Math.min(width, left);
    return { left: rect.left - gap - w, top, width: w, maxHeight: height };
  }
  const below = viewport.height - margin - rect.bottom - gap,
    above = rect.top - gap - margin,
    x = Math.max(margin, Math.min(rect.left, viewport.width - width - margin));
  if (below >= 120) return { left: x, top: rect.bottom + gap, width, maxHeight: Math.min(height, below) };
  if (above >= 120) {
    const h = Math.min(height, above);
    return { left: x, top: rect.top - gap - h, width, maxHeight: h };
  }
  return null;
}
