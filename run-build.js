#!/usr/bin/env node

const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const workDir = __dirname;
process.chdir(workDir);

console.log('Starting Electron build process...');
console.log('Working directory:', workDir);

try {
  console.log('\n=== Step 1: Running vite build ===');
  execSync('npm run build:electron', { stdio: 'inherit' });
  
  console.log('\n=== Build completed ===');
  
  // Verify output files
  console.log('\nVerifying output files...');
  const distClient = path.join(workDir, 'dist', 'client');
  const assetsDir = path.join(distClient, 'assets');
  const indexHtml = path.join(distClient, 'index.html');
  
  if (fs.existsSync(indexHtml)) {
    console.log('✓ dist/client/index.html exists');
  } else {
    console.error('✗ dist/client/index.html NOT found');
  }
  
  if (fs.existsSync(assetsDir)) {
    const files = fs.readdirSync(assetsDir);
    console.log(`✓ dist/client/assets/ exists with ${files.length} files`);
    if (files.length > 0) {
      console.log('  Files:', files.slice(0, 5).join(', ') + (files.length > 5 ? '...' : ''));
    }
  } else {
    console.error('✗ dist/client/assets/ NOT found');
  }
  
  console.log('\nBuild successful!');
  process.exit(0);
} catch (error) {
  console.error('\nBuild failed with error:');
  console.error(error.message);
  process.exit(1);
}
