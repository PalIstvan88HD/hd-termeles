export async function prepareCatalogImage(file: File): Promise<Blob> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10_000_000)
    throw Error('JPEG, PNG vagy WebP képet válassz, legfeljebb 10 MB méretben.');
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height)),
    canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    throw Error('A kép nem készíthető elő.');
  }
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(b => (b ? resolve(b) : reject(Error('A kép tömörítése nem sikerült.'))), 'image/jpeg', 0.84),
  );
  if (blob.size > 2_000_000) throw Error('A tömörített kép túl nagy. Válassz kisebb felbontású képet.');
  return blob;
}
