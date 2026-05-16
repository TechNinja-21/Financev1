const { app, BrowserWindow, session, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

app.disableHardwareAcceleration();

// ─── OCR in Node.js main process ────────────────────────────────────────────
// This completely avoids the Web Worker + file:// fetch problem.
// Tesseract.js runs natively in Node.js with no browser restrictions.

let tesseractWorker = null;

async function getTesseractWorker() {
  if (tesseractWorker) return tesseractWorker;

  const { createWorker } = require('tesseract.js');

  // Resolve the lang data path — works both in dev and in packaged asar.unpacked
  const appDir = app.isPackaged
    ? path.join(process.resourcesPath, 'app.asar.unpacked')
    : path.join(__dirname, '..');

  const langPath = path.join(appDir, 'dist', 'client', 'tesseract', 'lang-data');
  const corePath = path.join(appDir, 'dist', 'client', 'tesseract');

  console.log('[OCR-MAIN] langPath:', langPath);
  console.log('[OCR-MAIN] corePath:', corePath);
  console.log('[OCR-MAIN] lang file exists:', fs.existsSync(path.join(langPath, 'eng.traineddata.gz')));

  tesseractWorker = await createWorker('eng', 1, {
    langPath,
    corePath,
    cachePath: langPath,
    cacheMethod: 'readWrite',
    gzip: true,
    logger: (m) => console.log('[OCR-MAIN] Tesseract:', m.status, m.progress),
  });

  console.log('[OCR-MAIN] Worker ready');
  return tesseractWorker;
}

// IPC: renderer sends raw PNG/JPEG buffer, main runs OCR and returns text
ipcMain.handle('ocr-recognize', async (_event, imageBuffer) => {
  try {
    const worker = await getTesseractWorker();
    const buf = Buffer.from(imageBuffer);
    const { data } = await worker.recognize(buf);
    return {
      ok: true,
      text: data.text || '',
      confidence: typeof data.confidence === 'number' ? data.confidence : 60,
    };
  } catch (err) {
    console.error('[OCR-MAIN] OCR failed:', err);
    return { ok: false, error: err.message };
  }
});

// IPC: renderer sends PDF buffer, main extracts text using pdfjs-dist (Node build)
ipcMain.handle('pdf-extract', async (_event, pdfBuffer) => {
  try {
    const pdfjsLib = require('pdfjs-dist/legacy/build/pdf.js');
    pdfjsLib.GlobalWorkerOptions.workerSrc = false; // disable worker in Node
    const buf = Buffer.from(pdfBuffer);
    const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
    const parts = [];
    let totalChars = 0;
    const pageLimit = Math.min(5, pdf.numPages);
    for (let p = 1; p <= pageLimit; p++) {
      const page = await pdf.getPage(p);
      const tc = await page.getTextContent();
      const txt = tc.items.map(it => (it.str || '')).join(' ');
      totalChars += txt.length;
      parts.push(txt);
    }
    return { ok: true, text: parts.join('\n').trim(), hasTextLayer: totalChars > 50, pages: pdf.numPages };
  } catch (err) {
    console.error('[OCR-MAIN] PDF extract failed:', err);
    return { ok: false, error: err.message };
  }
});

// ─── Window ──────────────────────────────────────────────────────────────────

function createWindow() {
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          "default-src 'self' 'unsafe-inline' 'unsafe-eval' file: blob: data:; " +
          "script-src 'self' 'unsafe-inline' 'unsafe-eval' file: blob:; " +
          "worker-src 'self' file: blob:; " +
          "connect-src 'self' file: blob: data:;"
        ],
      },
    });
  });

  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      webSecurity: false,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const indexPath = path.join(__dirname, '..', 'dist', 'client', 'index.html');
  if (!fs.existsSync(indexPath)) {
    console.error('index.html not found at:', indexPath);
    win.loadURL('data:text/html,<h1>Error: Application files not found. Please rebuild.</h1>');
    return;
  }

  win.loadFile(indexPath).catch((err) => {
    console.error('Failed to load file:', err);
    win.loadURL('file://' + indexPath.replace(/\\/g, '/'));
  });
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', async () => {
  if (tesseractWorker) {
    await tesseractWorker.terminate().catch(() => {});
    tesseractWorker = null;
  }
});
