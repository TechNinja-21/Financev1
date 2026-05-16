const fs = require('fs');
const path = require('path');

const distClient = path.join(__dirname, '..', 'dist', 'client');
const assetsDir = path.join(distClient, 'assets');

function findLargestFile(regex) {
  if (!fs.existsSync(assetsDir)) {
    console.error('Assets directory not found:', assetsDir);
    return null;
  }
  const files = fs.readdirSync(assetsDir).filter((f) => regex.test(f));
  if (!files.length) {
    console.error('No files matching pattern:', regex);
    return null;
  }
  return files.reduce((best, f) => {
    const size = fs.statSync(path.join(assetsDir, f)).size;
    const bestSize = best ? fs.statSync(path.join(assetsDir, best)).size : 0;
    return size > bestSize ? f : best;
  }, null);
}

const indexJs = findLargestFile(/^index-.*\.js$/);
const styles = findLargestFile(/\.css$/);

if (!indexJs) {
  console.error('ERROR: Could not find built index JS in', assetsDir);
  console.error('Please run: npm run build:electron');
  process.exitCode = 1;
  process.exit(1);
} else {
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Clinical Invoice Hub</title>
    ${styles ? `<link rel="stylesheet" href="./assets/${styles}">` : ''}
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="./assets/${indexJs}"></script>
  </body>
</html>`;

  if (!fs.existsSync(distClient)) fs.mkdirSync(distClient, { recursive: true });
  fs.writeFileSync(path.join(distClient, 'index.html'), html, 'utf8');
  console.log('✓ Generated dist/client/index.html');
  console.log('  - index JS  :', indexJs);
  console.log('  - styles    :', styles || '(none found)');
}

