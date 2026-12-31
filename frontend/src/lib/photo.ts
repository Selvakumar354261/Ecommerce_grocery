/** Phone photos are often larger than needed; a smaller copy uploads faster and reads the same. */
export async function shrink(file: File, largest = 3200): Promise<File> {
  if (!file.type.startsWith("image/") || (file.size < 2_500_000 && /jpeg|png|webp/.test(file.type))) return file;
  try {
    const picture = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, largest / Math.max(picture.width, picture.height)), canvas = document.createElement("canvas");
    canvas.width = Math.round(picture.width * scale); canvas.height = Math.round(picture.height * scale);
    const ink = canvas.getContext("2d")!;
    // JPG has no see-through parts; without this they would turn black.
    ink.fillStyle = "#fff"; ink.fillRect(0, 0, canvas.width, canvas.height); ink.drawImage(picture, 0, 0, canvas.width, canvas.height); picture.close();
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.88));
    return blob ? new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : file;
  } catch { return file; }
}
