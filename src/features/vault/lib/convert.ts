/** Turns a decrypted picture into another format, on this device. Loaded only when someone asks for a conversion. */
import type { Document as WordDocument } from "docx";

export type PictureTarget = "png" | "jpeg" | "webp" | "pdf" | "docx";

const encode = (canvas: HTMLCanvasElement, mime: string) =>
  new Promise<Blob>((done, fail) => canvas.toBlob((b) => (b?.type === mime ? done(b) : fail(new Error("This browser cannot make that format."))), mime, 0.92));

export async function convertPicture(source: Blob, target: PictureTarget): Promise<Blob> {
  const bitmap = await createImageBitmap(source).catch(() => {
    throw new Error("This picture could not be read. It may be damaged.");
  });
  const { width, height } = bitmap;
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  const ctx = canvas.getContext("2d")!;
  if (target !== "png" && target !== "webp") {
    // These have no transparency, and clear areas would turn black
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);
  }
  ctx.drawImage(bitmap, 0, 0);
  if (target === "png" || target === "jpeg" || target === "webp") return encode(canvas, `image/${target}`);

  const jpg = await (await encode(canvas, "image/jpeg")).arrayBuffer();
  if (target === "pdf") {
    const { jsPDF } = await import("jspdf");
    const pdf = new jsPDF({ orientation: width > height ? "landscape" : "portrait", unit: "px", format: [width, height], hotfixes: ["px_scaling"] });
    pdf.addImage(new Uint8Array(jpg), "JPEG", 0, 0, width, height);
    return pdf.output("blob");
  }
  const { Document, ImageRun, Packer, Paragraph } = await import("docx");
  // 600 by 900 pixels is the text area of an A4 page
  const fit = Math.min(1, 600 / width, 900 / height);
  const picture = new ImageRun({ type: "jpg", data: jpg, transformation: { width: width * fit, height: height * fit } });
  const doc: WordDocument = new Document({ sections: [{ children: [new Paragraph({ children: [picture] })] }] });
  return Packer.toBlob(doc);
}
