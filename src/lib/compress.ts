const MAX_DIMENSION = 1200;
const JPEG_QUALITY = 0.7;

export async function compressBillImage(file: File): Promise<File> {
  const ext = file.name.split(".").pop()?.toLowerCase();
  if (ext === "pdf") return file;

  const bitmap = await createImageBitmap(file);
  const { width, height } = bitmap;

  let w = width;
  let h = height;
  if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
    const ratio = Math.min(MAX_DIMENSION / width, MAX_DIMENSION / height);
    w = Math.round(width * ratio);
    h = Math.round(height * ratio);
  }

  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();

  const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: JPEG_QUALITY });
  const compressed = new File([blob], file.name.replace(/\.[^.]+$/, ".jpg"), {
    type: "image/jpeg",
    lastModified: Date.now(),
  });

  const saved = ((file.size - compressed.size) / file.size * 100).toFixed(0);
  console.log(`Bill compressed: ${(file.size / 1024).toFixed(0)}KB → ${(compressed.size / 1024).toFixed(0)}KB (${saved}% saved)`);
  return compressed;
}
