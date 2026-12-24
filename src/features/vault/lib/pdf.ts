/** PDF reading in the browser. Loaded only when a PDF is opened. */
import type { PdfWord } from "./statements";

export class PdfPasswordNeeded extends Error {}

async function load(data: ArrayBuffer, password?: string) {
  const [pdfjs, worker] = await Promise.all([import("pdfjs-dist"), import("pdfjs-dist/build/pdf.worker.min.mjs?url")]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  try {
    // pdf.js takes the buffer over, so give it a copy
    return await pdfjs.getDocument({ data: data.slice(0), password, isEvalSupported: false }).promise;
  } catch (e) {
    if ((e as Error).name === "PasswordException") throw new PdfPasswordNeeded(password ? "That password did not open the PDF." : "This PDF has a password.");
    throw new Error("This PDF could not be opened. It may be damaged.");
  }
}

export async function pdfWords(data: ArrayBuffer, password?: string): Promise<PdfWord[]> {
  const doc = await load(data, password);
  const words: PdfWord[] = [];
  for (let page = 1; page <= doc.numPages; page++) {
    const content = await (await doc.getPage(page)).getTextContent();
    for (const i of content.items) {
      if (!("str" in i) || !i.str.trim()) continue;
      words.push({ text: i.str.trim(), x: i.transform[4], right: i.transform[4] + i.width, y: i.transform[5], page });
    }
  }
  void doc.destroy();
  return words;
}

export async function pdfToImages(data: ArrayBuffer, mime: "image/png" | "image/jpeg" | "image/webp", password?: string): Promise<Blob[]> {
  const doc = await load(data, password);
  const out: Blob[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const viewport = page.getViewport({ scale: 2 });
    const canvas = Object.assign(document.createElement("canvas"), { width: Math.ceil(viewport.width), height: Math.ceil(viewport.height) });
    await page.render({ canvasContext: canvas.getContext("2d")!, viewport, background: "#ffffff" }).promise;
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, mime, 0.92));
    if (!blob) throw new Error("This page could not be turned into an image.");
    out.push(blob);
  }
  void doc.destroy();
  return out;
}
