import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf";
// Vite asset URL for the PDF.js worker — bundled, no CDN.
import workerSrc from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";

pdfjsLib.GlobalWorkerOptions.workerSrc = workerSrc;

export async function extractPdfText(file: Blob): Promise<{
  text: string;
  hasTextLayer: boolean;
  pages: number;
}> {
  const buf = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
  const parts: string[] = [];
  let totalChars = 0;
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const tc = await page.getTextContent();
    const txt = tc.items
      .map((it) => ("str" in it && typeof it.str === "string" ? it.str : ""))
      .join(" ");
    totalChars += txt.length;
    parts.push(txt);
  }
  return {
    text: parts.join("\n"),
    hasTextLayer: totalChars > 50,
    pages: pdf.numPages,
  };
}

export async function renderPdfFirstPageToCanvas(
  file: Blob,
  scale = 2,
): Promise<HTMLCanvasElement> {
  const buf = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
  const page = await pdf.getPage(1);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Unable to create canvas 2D context");
  await page.render({ canvasContext: ctx, viewport }).promise;
  return canvas;
}