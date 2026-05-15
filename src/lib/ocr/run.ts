import { extractPdfText, renderPdfFirstPageToCanvas } from "./pdf";

export interface OcrResult {
  text: string;
  confidence: number; // 0..1
  source: "pdf-text" | "ocr";
}

export async function runOcr(
  file: File,
  onProgress?: (msg: string, pct: number) => void,
): Promise<OcrResult> {
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);

  if (isPdf) {
    onProgress?.("Reading PDF…", 10);
    const { text, hasTextLayer } = await extractPdfText(file);
    if (hasTextLayer) {
      onProgress?.("Extracted embedded text", 100);
      return { text, confidence: 0.95, source: "pdf-text" };
    }
    onProgress?.("Rendering PDF for OCR…", 30);
    const canvas = await renderPdfFirstPageToCanvas(file, 2);
    return await ocrCanvas(canvas, onProgress);
  }

  // Image
  onProgress?.("Loading image…", 20);
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = () => rej(new Error("Failed to load image"));
      im.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    canvas.getContext("2d")!.drawImage(img, 0, 0);
    return await ocrCanvas(canvas, onProgress);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function ocrCanvas(
  canvas: HTMLCanvasElement,
  onProgress?: (msg: string, pct: number) => void,
): Promise<OcrResult> {
  const Tesseract = (await import("tesseract.js")).default;
  onProgress?.("Running OCR…", 50);
  const { data } = await Tesseract.recognize(canvas, "eng", {
    logger: (m: { status: string; progress: number }) => {
      if (m.status === "recognizing text") {
        onProgress?.("Recognizing text…", 50 + Math.round(m.progress * 50));
      }
    },
  });
  return {
    text: data.text || "",
    confidence: typeof data.confidence === "number" ? data.confidence / 100 : 0.6,
    source: "ocr",
  };
}