import { PDFDocument, rgb, type PDFFont, type PDFImage } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import fontData from './fonts/dejavu';
import boldData from './fonts/dejavu-bold';
import { organizationTree, layoutOrganization, orgCard, orgText, type OrganizationNode } from './organization';
import type { State } from './model';
export async function organizationPDF(
  state: State,
  extra: string[] = [],
  loadPhoto?: (key: string) => Promise<{ bytes: Uint8Array; type: string } | undefined>,
) {
  const tree = organizationTree(state, extra),
    roots = tree.roots.filter(n => n.role === 'Tulajdonos' || n.children.length),
    loose = tree.roots.filter(n => n.role !== 'Tulajdonos' && !n.children.length),
    layout = layoutOrganization(roots);
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const regular = await doc.embedFont(
      Uint8Array.from(atob(fontData), c => c.charCodeAt(0)),
      { subset: true },
    ),
    bold = await doc.embedFont(
      Uint8Array.from(atob(boldData), c => c.charCodeAt(0)),
      { subset: true },
    );
  const images = new Map<string, PDFImage>();
  if (loadPhoto)
    for (const name of new Set([
      ...layout.boxes.filter(n => !n.key.startsWith('group:') && !n.key.startsWith('position:')).map(n => n.key),
      ...loose.map(n => n.key),
    ])) {
      try {
        const photo = await loadPhoto(name);
        if (photo) {
          const image =
            photo.type === 'image/jpeg'
              ? await doc.embedJpg(photo.bytes)
              : photo.type === 'image/png'
                ? await doc.embedPng(photo.bytes)
                : undefined;
          if (image) images.set(name, image);
        }
      } catch {
        /* A missing or damaged portrait must not prevent printing the organization. */
      }
    }
  doc.setTitle('HD-Rotatech · Szervezeti felépítés');
  doc.setAuthor('HD-Rotatech Kft.');
  const ink = rgb(0.1, 0.25, 0.34),
    muted = rgb(0.39, 0.51, 0.58),
    border = rgb(0.72, 0.82, 0.88),
    date = new Intl.DateTimeFormat('hu-HU', { timeZone: 'Europe/Budapest' }).format(new Date());
  const page = doc.addPage([1190.55, 841.89]),
    W = page.getWidth(),
    H = page.getHeight(),
    margin = 30,
    scale = Math.min(1, (W - margin * 2) / layout.width, (H - 135) / layout.height),
    ox = (W - layout.width * scale) / 2,
    oy = H - 93;
  page.drawText('HD-ROTATECH · SZERVEZETI FELÉPÍTÉS', { x: margin, y: H - 35, size: 18, font: bold, color: ink });
  page.drawText(`Készült: ${date}  |  ${tree.count} aktív kolléga  |  Közvetlen felettes szerinti kapcsolatok`, {
    x: margin,
    y: H - 55,
    size: 9,
    font: regular,
    color: muted,
  });
  if (roots.length) {
    for (const line of layout.lines)
      for (let i = 0; i < line.length - 2; i += 2)
        page.drawLine({
          start: { x: ox + line[i] * scale, y: oy - line[i + 1] * scale },
          end: { x: ox + line[i + 2] * scale, y: oy - line[i + 3] * scale },
          thickness: Math.max(0.4, scale),
          color: border,
        });
    for (const box of layout.boxes) {
      const owner = box.role === 'Tulajdonos',
        leader = box.role.toLocaleLowerCase('hu').includes('vezető'),
        x = ox + box.x * scale,
        y = oy - (box.y + orgCard.height) * scale;
      page.drawRectangle({
        x,
        y,
        width: orgCard.width * scale,
        height: orgCard.height * scale,
        color: owner
          ? ink
          : box.role === 'Műszakcsoport'
            ? box.shiftGroup === 'A'
              ? rgb(0.87, 0.95, 0.92)
              : box.shiftGroup === 'C'
                ? rgb(1, 0.95, 0.82)
                : box.shiftGroup === 'D'
                  ? rgb(0.98, 0.89, 0.92)
                  : rgb(0.93, 0.9, 0.98)
            : leader
              ? rgb(0.9, 0.95, 0.98)
              : rgb(1, 1, 1),
        borderColor: border,
        borderWidth: 0.6,
      });
      const photo = images.get(box.key),
        textX = photo ? 69 : 12;
      if (photo) page.drawImage(photo, { x: x + 12 * scale, y: y + 24 * scale, width: 46 * scale, height: 46 * scale });
      orgText(box.name, photo ? 23 : 31)
        .slice(0, 2)
        .forEach((text, i) =>
          page.drawText(text, {
            x: x + textX * scale,
            y: y + (orgCard.height - 22 - i * 14) * scale,
            size: 12 * scale,
            font: bold,
            color: owner ? rgb(1, 1, 1) : ink,
          }),
        );
      orgText(box.role || 'Munkakör nincs megadva', 31)
        .slice(0, 2)
        .forEach((text, i) =>
          page.drawText(text, {
            x: x + textX * scale,
            y: y + (22 - i * 12) * scale,
            size: 10 * scale,
            font: regular,
            color: owner ? rgb(0.75, 0.87, 0.94) : muted,
          }),
        );
    }
  } else
    page.drawText('A szervezeti kapcsolatok még nincsenek megadva. A kollégák a részletes lapokon szerepelnek.', {
      x: margin,
      y: H - 110,
      size: 11,
      font: regular,
      color: ink,
    });
  page.drawText(
    `Áttekintő · A3 fekvő  |  ${loose.length} fő még nincs feletteshez rendelve.${scale < 0.7 ? ' A részletes A4 lapok olvasható méretben következnek.' : ''}`,
    { x: margin, y: 22, size: 9, font: regular, color: muted },
  );
  // Large teams receive readable A4 continuation pages instead of an unreadably small chart only.
  const detail: { node: OrganizationNode; depth: number }[] = [];
  function visit(node: OrganizationNode, depth: number) {
    detail.push({ node, depth });
    for (const child of node.children) visit(child, depth + 1);
  }
  for (const root of scale < 0.7 ? tree.roots : loose) visit(root, 0);
  let detailPage: ReturnType<typeof doc.addPage> | null = null,
    y = 0,
    index = 0;
  const names = new Map(layout.boxes.map(n => [n.key, n.role]));
  for (const n of tree.roots) names.set(n.key, n.role);
  const fit = (text: string, font: PDFFont, size: number, width: number) => {
    if (font.widthOfTextAtSize(text, size) <= width) return text;
    let out = text;
    while (out.length && font.widthOfTextAtSize(out + '…', size) > width) out = out.slice(0, -1);
    return out + '…';
  };
  for (const { node, depth } of detail) {
    if (!detailPage || y < 95) {
      detailPage = doc.addPage([595.28, 841.89]);
      index++;
      y = 765;
      detailPage.drawText('HD-ROTATECH · SZERVEZETI FELÉPÍTÉS', { x: 28, y: 810, size: 14, font: bold, color: ink });
      detailPage.drawText(`${date} · Részletes szervezeti fa · ${index}. részletes lap`, {
        x: 28,
        y: 791,
        size: 8,
        font: regular,
        color: muted,
      });
      detailPage.drawText(
        'A behúzás a szervezeti szintet jelöli. Minden kártyán szerepel a közvetlen felettes munkaköre.',
        { x: 28, y: 22, size: 7, font: regular, color: muted },
      );
    }
    const indent = Math.min(depth, 8) * 19,
      x = 28 + indent,
      width = 539 - indent,
      h = 62;
    if (depth > 0) {
      detailPage.drawLine({
        start: { x: x - 10, y: y + 8 },
        end: { x: x - 10, y: y - h / 2 },
        thickness: 0.7,
        color: border,
      });
      detailPage.drawLine({
        start: { x: x - 10, y: y - h / 2 },
        end: { x, y: y - h / 2 },
        thickness: 0.7,
        color: border,
      });
    }
    detailPage.drawRectangle({
      x,
      y: y - h,
      width,
      height: h,
      color: node.role === 'Tulajdonos' ? rgb(0.89, 0.95, 0.98) : rgb(0.97, 0.98, 0.99),
      borderColor: border,
      borderWidth: 0.6,
    });
    const photo = images.get(node.key),
      textX = photo ? 66 : 10;
    if (photo) detailPage.drawImage(photo, { x: x + 10, y: y - 52, width: 42, height: 42 });
    detailPage.drawText(fit(node.name, bold, 11, width - textX - 10), {
      x: x + textX,
      y: y - 17,
      size: 11,
      font: bold,
      color: ink,
    });
    detailPage.drawText(fit(node.role || 'Munkakör nincs megadva', regular, 9, width - textX - 10), {
      x: x + textX,
      y: y - 33,
      size: 9,
      font: regular,
      color: muted,
    });
    detailPage.drawText(
      fit(
        'Felettes munkaköre: ' + (node.manager ? (names.get(node.manager) ?? node.manager) : 'nincs megadva'),
        regular,
        8,
        width - textX - 10,
      ),
      { x: x + textX, y: y - 49, size: 8, font: regular, color: muted },
    );
    y -= h + 12;
  }
  return doc.save();
}
