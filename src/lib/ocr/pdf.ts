import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf";
// Vite asset URL for the PDF.js worker — bundled, no CDN.
import workerSrc from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";

// Set worker source
pdfjsLib.GlobalWorkerOptions.workerSrc = workerSrc;

export async function extractPdfText(file: Blob): Promise<{
  text: string;
  hasTextLayer: boolean;
  pages: number;
}> {
  try {
    const buf = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
    const parts: string[] = [];
    let totalChars = 0;
    
    // Limit to first 5 pages for performance
    const pageLimit = Math.min(5, pdf.numPages);
    
    for (let p = 1; p <= pageLimit; p++) {
      try {
        const page = await pdf.getPage(p);
        const tc = await page.getTextContent();
        const txt = tc.items
          .map((it) => ("str" in it && typeof it.str === "string" ? it.str : ""))
          .join(" ");
        totalChars += txt.length;
        parts.push(txt);
      } catch (pageError) {
        console.warn(`Failed to extract text from page ${p}:`, pageError);
        // Continue with next page
      }
    }
    
    const fullText = parts.join("\n").trim();
    return {
      text: fullText,
      hasTextLayer: totalChars > 50,
      pages: pdf.numPages,
    };
  } catch (err) {
    console.error("PDF extraction error:", err);
    throw new Error(`PDF extraction failed: ${err instanceof Error ? err.message : "Unknown error"}`);
  }
}

export async function renderPdfFirstPageToCanvas(
  file: Blob,
  scale = 2,
): Promise<HTMLCanvasElement> {
  try {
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
  } catch (err) {
    console.error("PDF render error:", err);
    throw new Error(`PDF rendering failed: ${err instanceof Error ? err.message : "Unknown error"}`);
  }
}