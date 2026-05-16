// Tesseract.js worker configuration - handling initialization properly
let tesseractConfig: { corePath?: string } | null = null;

export function getTesseractConfig() {
  // If running in browser environment without custom paths,
  // let tesseract.js use its default CDN fallback
  if (!tesseractConfig) {
    tesseractConfig = {
      corePath: undefined,
    };
  }
  return tesseractConfig;
}

// Optional: reinitialize config if needed
export function resetTesseractConfig() {
  tesseractConfig = null;
}


