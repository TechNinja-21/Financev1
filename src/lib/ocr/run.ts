import { extractPdfText, renderPdfFirstPageToCanvas } from "./pdf";

export interface OcrResult {
  text: string;
  confidence: number; // 0..1
  source: "pdf-text" | "ocr";
}

const isElectron =
  typeof window !== "undefined" &&
  (window.location.protocol === "file:" || window.location.origin === "null");

// ─── Electron path: OCR runs in main process via IPC ─────────────────────────
// Completely avoids Web Worker + file:// fetch restrictions

async function electronOcrFromCanvas(canvas: HTMLCanvasElement): Promise<OcrResult> {
  const win = window as any;
  if (!win.electron?.ocrRecognize) {
    throw new Error("electron.ocrRecognize IPC not available");
  }

  // Convert canvas to PNG ArrayBuffer
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => b ? resolve(b) : reject(new Error("Canvas toBlob failed")), "image/png");
  });
  const arrayBuffer = await blob.arrayBuffer();

  const result = await win.electron.ocrRecognize(arrayBuffer);
  if (!result.ok) throw new Error(result.error || "OCR failed in main process");

  return {
    text: (result.text || "").trim(),
    confidence: Math.max(0, Math.min(1, (result.confidence || 60) / 100)),
    source: "ocr",
  };
}

async function electronExtractPdf(file: File): Promise<{ text: string; hasTextLayer: boolean; pages: number }> {
  const win = window as any;
  if (!win.electron?.pdfExtract) {
    throw new Error("electron.pdfExtract IPC not available");
  }
  const arrayBuffer = await file.arrayBuffer();
  const result = await win.electron.pdfExtract(arrayBuffer);
  if (!result.ok) throw new Error(result.error || "PDF extraction failed");
  return { text: result.text, hasTextLayer: result.hasTextLayer, pages: result.pages };
}

// ─── Browser dev path: tesseract.js runs in renderer with Web Worker ─────────

let cachedBrowserWorker: any = null;
let browserWorkerPromise: Promise<any> | null = null;

async function getBrowserWorker() {
  if (browserWorkerPromise) return browserWorkerPromise;
  if (cachedBrowserWorker) return cachedBrowserWorker;

  browserWorkerPromise = (async () => {
    const Tesseract = (await import("tesseract.js")).default;
    const worker = await Tesseract.createWorker("eng", 1, {
      workerPath: "/tesseract/worker.min.js",
      corePath: "/tesseract",
      langPath: "/tesseract/lang-data",
      cachePath: "/tesseract/lang-data",
      workerBlobURL: false,
      cacheMethod: "readWrite",
      gzip: true,
      logger: (m: { status: string; progress: number }) => {
        console.log("Tesseract worker:", m.status, m.progress);
      },
    });
    cachedBrowserWorker = worker;
    browserWorkerPromise = null;
    return worker;
  })();

  return browserWorkerPromise;
}

async function browserOcrFromCanvas(canvas: HTMLCanvasElement): Promise<OcrResult> {
  const worker = await getBrowserWorker();
  const { data } = await worker.recognize(canvas, {}, { text: true, blocks: false, hocr: false, tsv: false });
  return {
    text: (data.text || "").trim(),
    confidence: typeof data.confidence === "number" ? Math.max(0, Math.min(1, data.confidence / 100)) : 0.6,
    source: "ocr",
  };
}

// ─── Public API ───────────────────────────────────────────────────────────────

export async function runOcr(
  file: File,
  onProgress?: (msg: string, pct: number) => void,
): Promise<OcrResult> {
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);

  try {
    if (isPdf) {
      onProgress?.("Reading PDF…", 10);

      // Try text extraction first
      try {
        let pdfResult: { text: string; hasTextLayer: boolean; pages: number };

        if (isElectron) {
          pdfResult = await electronExtractPdf(file);
        } else {
          pdfResult = await extractPdfText(file);
        }

        if (pdfResult.hasTextLayer && pdfResult.text.trim().length > 20) {
          onProgress?.("Extracted embedded text", 100);
          return { text: pdfResult.text, confidence: 0.95, source: "pdf-text" };
        }
      } catch (pdfError) {
        console.warn("[OCR] PDF text extraction failed, falling back to OCR:", pdfError);
      }

      // Fall back to rendering + OCR
      onProgress?.("Rendering PDF for OCR…", 30);
      const canvas = await renderPdfFirstPageToCanvas(file, 2);
      onProgress?.("Running OCR…", 50);

      if (isElectron) {
        const result = await electronOcrFromCanvas(canvas);
        onProgress?.("Complete!", 100);
        return result;
      } else {
        const result = await browserOcrFromCanvas(canvas);
        onProgress?.("Complete!", 100);
        return result;
      }
    }

    // Image file
    onProgress?.("Loading image…", 20);
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((res, rej) => {
        const im = new Image();
        im.crossOrigin = "anonymous";
        im.onload = () => res(im);
        im.onerror = () => rej(new Error("Failed to load image"));
        im.src = url;
      });

      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth || img.width || 800;
      canvas.height = img.naturalHeight || img.height || 600;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Cannot create 2D context");
      ctx.drawImage(img, 0, 0);

      onProgress?.("Running OCR…", 50);

      let result: OcrResult;
      if (isElectron) {
        result = await electronOcrFromCanvas(canvas);
      } else {
        result = await browserOcrFromCanvas(canvas);
      }

      onProgress?.("Complete!", 100);
      return result;
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch (err) {
    console.error("[OCR] Error:", err);
    throw new Error(
      `Invoice analysis failed: ${err instanceof Error ? err.message : String(err)}`
    );
  }
}

export async function cleanupOcrWorker() {
  if (cachedBrowserWorker) {
    try {
      await cachedBrowserWorker.terminate();
      cachedBrowserWorker = null;
      browserWorkerPromise = null;
    } catch (err) {
      console.warn("Error terminating OCR worker:", err);
    }
  }
}
