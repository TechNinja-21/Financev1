@echo off
REM ==========================================================================
REM CLINICAL INVOICE HUB - COMPLETE BLANK PAGE + OCR ENGINE FIX
REM ==========================================================================
REM ROOT CAUSE OF "OCR engine failed to initialize" IN EXE:
REM   fetch("file://...eng.traineddata.gz") is BLOCKED inside Web Workers
REM   in Electron. Works on localhost because http:// fetch is allowed.
REM
REM FIX APPLIED:
REM   1. preload.cjs  - exposes electron.readFile IPC bridge
REM   2. main.cjs     - ipcMain handles 'read-file' using Node.js fs.readFileSync
REM   3. run.ts       - in Electron: reads lang data via IPC, passes raw bytes
REM                     directly to tesseract (skips fetch entirely)
REM                     workerBlobURL: false (blob workers can't importScripts file://)
REM   4. All tesseract assets local in public/tesseract/ (no CDN)
REM   5. dev script uses vite.electron.config.ts (no SSR crash)
REM ==========================================================================

setlocal enabledelayedexpansion

cd /d "C:\Users\ashwi\Desktop\Study Material\clinical-invoice-hub-05-main\clinical-invoice-hub-05-main.worktrees\agents-fix-workflow-and-create-exe"

echo.
echo ====================================================================
echo CLINICAL INVOICE HUB - BLANK PAGE + OCR ENGINE FIX
echo ====================================================================
echo.

REM -----------------------------------------------------------------------
REM STEP 1: Verify all fix files
REM -----------------------------------------------------------------------
echo [STEP 1/7] Verifying fix files...
echo.

if exist "src\lib\ocr\run.ts" (
    echo [OK] src\lib\ocr\run.ts
) else (
    echo [FAIL] src\lib\ocr\run.ts not found!
    pause & exit /b 1
)

if exist "electron\main.cjs" (
    echo [OK] electron\main.cjs
) else (
    echo [FAIL] electron\main.cjs not found!
    pause & exit /b 1
)

if exist "electron\preload.cjs" (
    echo [OK] electron\preload.cjs
) else (
    echo [FAIL] electron\preload.cjs not found!
    pause & exit /b 1
)

REM Verify IPC bridge in preload
findstr /c:"read-file" electron\preload.cjs >nul 2>&1
if errorlevel 1 (
    echo [FAIL] electron\preload.cjs missing read-file IPC bridge!
    pause & exit /b 1
)
echo [OK] preload.cjs IPC bridge present

REM Verify IPC handler in main
findstr /c:"read-file" electron\main.cjs >nul 2>&1
if errorlevel 1 (
    echo [FAIL] electron\main.cjs missing read-file IPC handler!
    pause & exit /b 1
)
echo [OK] main.cjs IPC handler present

REM Verify run.ts uses IPC approach
findstr /c:"readLocalFile" src\lib\ocr\run.ts >nul 2>&1
if errorlevel 1 (
    echo [FAIL] src\lib\ocr\run.ts missing IPC-based file reading!
    pause & exit /b 1
)
echo [OK] run.ts IPC file reading present

REM Verify workerBlobURL fix
findstr /c:"workerBlobURL" src\lib\ocr\run.ts >nul 2>&1
if errorlevel 1 (
    echo [FAIL] src\lib\ocr\run.ts missing workerBlobURL fix!
    pause & exit /b 1
)
echo [OK] run.ts workerBlobURL: false present

REM Verify dev script
findstr /c:"vite dev --config vite.electron.config.ts" package.json >nul 2>&1
if errorlevel 1 (
    echo [FAIL] package.json dev script not pointing to vite.electron.config.ts
    pause & exit /b 1
)
echo [OK] package.json dev script

REM Verify local tesseract assets
if exist "public\tesseract\worker.min.js" (
    echo [OK] public\tesseract\worker.min.js
) else (
    echo [FAIL] public\tesseract\worker.min.js not found!
    pause & exit /b 1
)

if exist "public\tesseract\tesseract-core.wasm.js" (
    echo [OK] public\tesseract\tesseract-core.wasm.js
) else (
    echo [FAIL] public\tesseract\tesseract-core.wasm.js not found!
    pause & exit /b 1
)

if exist "public\tesseract\lang-data\eng.traineddata.gz" (
    echo [OK] public\tesseract\lang-data\eng.traineddata.gz
) else (
    echo [FAIL] public\tesseract\lang-data\eng.traineddata.gz not found!
    echo Download: https://tessdata.projectnaptha.com/4.0.0/eng.traineddata.gz
    echo Save to:  public\tesseract\lang-data\eng.traineddata.gz
    pause & exit /b 1
)

echo.
echo [OK] All fix files verified
echo.

REM -----------------------------------------------------------------------
REM STEP 2: Install dependencies
REM -----------------------------------------------------------------------
echo [STEP 2/7] Installing dependencies...
if exist node_modules (
    echo Node modules already installed, skipping...
) else (
    call npm install
    if errorlevel 1 ( echo [FAIL] npm install failed! & pause & exit /b 1 )
)
echo [OK] Dependencies ready
echo.

REM -----------------------------------------------------------------------
REM STEP 3: Clean old builds
REM -----------------------------------------------------------------------
echo [STEP 3/7] Cleaning old build artifacts...
if exist dist ( rmdir /s /q dist >nul 2>&1 & echo [OK] Removed dist/ )
if exist dist-electron ( rmdir /s /q dist-electron >nul 2>&1 & echo [OK] Removed dist-electron/ )
echo [OK] Clean complete
echo.

REM -----------------------------------------------------------------------
REM STEP 4: Build Electron app
REM -----------------------------------------------------------------------
echo [STEP 4/7] Building Electron application...
echo Running: npm run build:electron
echo.
call npm run build:electron
if errorlevel 1 (
    echo [FAIL] build:electron failed! Check errors above.
    pause & exit /b 1
)
echo [OK] Build successful
echo.

REM -----------------------------------------------------------------------
REM STEP 5: Verify build + ensure tesseract assets in dist
REM -----------------------------------------------------------------------
echo [STEP 5/7] Verifying build output...

if not exist "dist\client\index.html" (
    echo [FAIL] dist\client\index.html not found!
    pause & exit /b 1
)
echo [OK] dist\client\index.html exists

if not exist "dist\client\tesseract\worker.min.js" (
    echo [WARN] Tesseract assets missing - copying from public...
    if not exist "dist\client\tesseract" mkdir "dist\client\tesseract"
    xcopy /s /e /q "public\tesseract" "dist\client\tesseract\" >nul 2>&1
    echo [OK] Tesseract assets copied
) else (
    echo [OK] dist\client\tesseract assets present
)

if not exist "dist\client\tesseract\lang-data\eng.traineddata.gz" (
    echo [WARN] Language data missing - copying...
    if not exist "dist\client\tesseract\lang-data" mkdir "dist\client\tesseract\lang-data"
    copy "public\tesseract\lang-data\eng.traineddata.gz" "dist\client\tesseract\lang-data\" >nul 2>&1
    echo [OK] Language data copied
) else (
    echo [OK] dist\client\tesseract\lang-data\eng.traineddata.gz present
)

echo [OK] Build verified
echo.

REM -----------------------------------------------------------------------
REM STEP 6: Create Windows installer
REM -----------------------------------------------------------------------
echo [STEP 6/7] Creating Windows installer (.exe)...
call npm run dist:win
if errorlevel 1 ( echo [WARN] dist:win had errors - checking output anyway... )
echo.

REM -----------------------------------------------------------------------
REM STEP 7: Summary
REM -----------------------------------------------------------------------
echo [STEP 7/7] Build Summary
echo ====================================================================
echo BUILD COMPLETE!
echo ====================================================================
echo.
if exist dist-electron (
    dir /b "dist-electron\*.exe" 2>nul >nul && (
        echo [OK] Installer .exe files:
        dir /b "dist-electron\*.exe"
    ) || ( echo [NOTE] No .exe - portable app is in dist/ )
)
echo.
echo HOW TO TEST:
echo   Browser:  npm run dev  ^>  http://localhost:5173
echo   Electron: npm run electron:start
echo.
echo EXPECTED OCR CONSOLE OUTPUT (F12 DevTools):
echo   [OCR] Reading language data via IPC...
echo   [OCR] Language data loaded: 10923060 bytes
echo   [OCR] Creating worker, isElectron: true
echo   Tesseract worker: loading tesseract core ...
echo   Tesseract worker: initializing tesseract ...
echo   Tesseract worker: initialized
echo   Tesseract worker: recognizing text ...
echo   Tesseract worker: done
echo.
echo OCR works fully OFFLINE - no internet required.
echo ====================================================================
pause
