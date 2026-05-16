#!/bin/bash
cd "$(dirname "$0")" || exit 1
rm -rf dist dist-electron
npm run build:electron
