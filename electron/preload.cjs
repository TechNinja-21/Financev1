const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electron', {
  platform: process.platform,
  // Run OCR in main process (Node.js) — avoids all Web Worker + file:// issues
  ocrRecognize: (imageBuffer) => ipcRenderer.invoke('ocr-recognize', imageBuffer),
  // Extract text from PDF in main process
  pdfExtract: (pdfBuffer) => ipcRenderer.invoke('pdf-extract', pdfBuffer),
});
