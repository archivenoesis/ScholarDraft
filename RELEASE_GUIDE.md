# ScholarDraft — GitHub Pages & Multi-OS Release Guide

ScholarDraft includes:
1. **Desktop App (Electron)** for **Windows** (`.exe` installer + portable), **macOS** (Universal `.dmg` Apple Silicon + Intel), and **Linux** (`.AppImage` + `.deb`) with direct access to your device storage (`~/Documents/ScholarDraft`, native Save/Open dialogs, direct `Ctrl+S` overwrite on disk, and native PDF printing).
2. **GitHub Pages Site** featuring an **Overview**, **Interactive Template Preview**, **Windows/macOS/Linux Download buttons** wired to GitHub Releases, plus a live browser editor at `/editor/`.

---

## Fastest Way to Release (Automated via GitHub Actions)

You **do not** need a Mac or Linux PC to build installers for all three operating systems. Pushing a version tag triggers `.github/workflows/release.yml` in the cloud to compile Windows, macOS, and Linux installers and publish them to **GitHub Releases** automatically.

### Step 1 — Push code to GitHub & open in VS Code
```bash
git init
git add .
git commit -m "Initial ScholarDraft desktop and GitHub Pages setup"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO.git
git push -u origin main
```

### Step 2 — One-Time GitHub Repository Settings
1. Open your repository on GitHub → **Settings → Pages**:
   - Under **Build and deployment → Source**, select **GitHub Actions**.
2. Go to **Settings → Actions → General**:
   - Under **Workflow permissions**, select **Read and write permissions** and click **Save**.

Once enabled, `.github/workflows/pages.yml` automatically deploys your GitHub Pages site (`https://YOUR_USERNAME.github.io/YOUR_REPO/`).

### Step 3 — Publish a Multi-OS Release from VS Code Terminal
Whenever you are ready to release a new version (update `"version"` in `package.json` if desired):
```bash
git tag v1.0.0
git push origin v1.0.0
```
Wait ~3–5 minutes in the **Actions** tab on GitHub. It will create a GitHub Release containing:
- `ScholarDraft-1.0.0-Windows-x64.exe` & `Portable.exe`
- `ScholarDraft-1.0.0-macOS-arm64.dmg` & `x64.dmg`
- `ScholarDraft-1.0.0-Linux-x64.AppImage` & `.deb`

Your GitHub Pages download buttons automatically detect the latest release and link to these files!

---

## Running & Building Locally in VS Code

```bash
# Install dependencies (including Electron & electron-builder)
npm install

# Run the Electron Desktop App locally with live Vite dev server
npm run desktop:dev

# Package an installer for your current OS locally (outputs to release/)
npm run desktop:win    # Windows (.exe)
npm run desktop:mac    # macOS (.dmg)
npm run desktop:linux  # Linux (.AppImage / .deb)
```
