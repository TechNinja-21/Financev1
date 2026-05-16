#!/usr/bin/env python3
"""
Clinical Invoice Hub - Build & EXE Creator
Removes markdown files, cleans old builds, and creates .exe
"""

import os
import shutil
import subprocess
import sys

project_dir = r"C:\Users\ashwi\Desktop\Study Material\clinical-invoice-hub-05-main\clinical-invoice-hub-05-main.worktrees\agents-fix-workflow-and-create-exe"

# List of markdown files to remove
md_files = [
    "YOU_ARE_DONE.md",
    "VISUAL_COMPARISON.md",
    "TECHNICAL_ARCHITECTURE.md",
    "FINAL_COMPLETION_SUMMARY.md",
    "FINAL_CHECKLIST.md",
    "ELECTRON_BUILD_GUIDE.md",
    "BUILD_AND_TEST_INSTRUCTIONS.md",
    "00_START_HERE.md",
    "COMPLETE_FIX_SUMMARY.md",
    "DOCUMENTATION_INDEX.md",
    "QUICK_START.md",
    "PROJECT_COMPLETE.md",
    "MANUAL_BUILD_TEST_GUIDE.md",
    "FIX_SUMMARY.md",
    "README_ELECTRON_FIX.md",
    "README.md",
    "READY_TO_BUILD.md",
    "RUN_BUILD_NOW.md",
    "BUILD_EXE.bat",
    "CLEAN_AND_BUILD.bat",
    "build-and-exe.bat",
]

def run_command(cmd, description):
    """Run a shell command"""
    print(f"\n{'='*50}")
    print(f"{description}")
    print(f"{'='*50}")
    try:
        result = subprocess.run(cmd, shell=True, cwd=project_dir)
        if result.returncode != 0:
            print(f"❌ {description} failed!")
            return False
        print(f"✅ {description} completed!")
        return True
    except Exception as e:
        print(f"❌ Error: {e}")
        return False

def main():
    os.chdir(project_dir)
    
    # Step 1: Remove markdown files
    print("\n" + "="*50)
    print("STEP 1: Removing markdown files")
    print("="*50)
    for md_file in md_files:
        filepath = os.path.join(project_dir, md_file)
        if os.path.exists(filepath):
            try:
                os.remove(filepath)
                print(f"✓ Removed: {md_file}")
            except Exception as e:
                print(f"✗ Failed to remove {md_file}: {e}")
    
    # Step 2: Clean old builds
    print("\n" + "="*50)
    print("STEP 2: Cleaning old build artifacts")
    print("="*50)
    folders_to_remove = ["dist", "dist-electron", "node_modules"]
    for folder in folders_to_remove:
        folder_path = os.path.join(project_dir, folder)
        if os.path.exists(folder_path):
            try:
                shutil.rmtree(folder_path)
                print(f"✓ Removed: {folder}/")
            except Exception as e:
                print(f"✗ Failed to remove {folder}: {e}")
    
    # Step 3: Install dependencies
    if not run_command("npm install", "STEP 3: Installing npm dependencies"):
        sys.exit(1)
    
    # Step 4: Build Electron app
    if not run_command("npm run build:electron", "STEP 4: Building Electron app"):
        sys.exit(1)
    
    # Step 5: Create .exe
    if not run_command("npm run dist:win", "STEP 5: Creating Windows installer (.exe)"):
        print("⚠ Warning: dist:win had issues, but your app may still be built")
    
    # Step 6: List output
    print("\n" + "="*50)
    print("STEP 6: Build Complete!")
    print("="*50)
    
    dist_electron_path = os.path.join(project_dir, "dist-electron")
    if os.path.exists(dist_electron_path):
        print(f"\n✓ Output files in: {dist_electron_path}")
        files = os.listdir(dist_electron_path)
        exe_files = [f for f in files if f.endswith('.exe')]
        if exe_files:
            print("\n✅ .EXE FILES FOUND:")
            for exe in exe_files:
                print(f"   • {exe}")
        else:
            print("\n⚠ No .exe files found, but build artifacts may be available:")
            for f in files[:10]:
                print(f"   • {f}")
    
    print("\n" + "="*50)
    print("NEXT STEPS:")
    print("="*50)
    print("1. Test the app: npm run electron:start")
    print("2. Find .exe in: dist-electron\\")
    print("="*50)

if __name__ == "__main__":
    main()
