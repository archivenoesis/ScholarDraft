# ScholarDraft

WYSIWYG academic research paper editor for **Windows, macOS, Linux**, and the web—supporting IEEE Two-Column, IMRaD, APA 7th, and Systematic Literature Review templates, KaTeX math, live references, `.docx` export, and direct device filesystem storage.

---

## Building the Desktop App (`release/` Folder) in VS Code

The `release/` folder does **not** exist until you run the build command locally (it is generated when packaging the app and ignored by Git).

Open the project folder in VS Code and run these commands in the terminal:

### 1. Pull latest code & install packages
```bash
git pull origin main
npm install
```

### 2. Build the installer into `release/`
Run the command for your operating system:
```bash
# Auto-detects your current OS (Windows, macOS, or Linux)
npm run desktop:build
```
Or target a specific OS:
- **Windows (`.exe` installer + portable):** `npm run desktop:win`
- **macOS (`.dmg` + `.zip`):** `npm run desktop:mac`
- **Linux (`.AppImage` + `.deb`):** `npm run desktop:linux`

When the build finishes, a new **`release/`** folder is created in your project root containing the ready-to-upload installer files.

### 3. Upload to GitHub Releases
1. Go to `https://github.com/archivenoesis/ScholarDraft/releases/new`
2. Create a tag (e.g. `v1.0.0`), attach the installer file(s) from the `release/` folder, and click **Publish release**.

*(Tip: To build **Windows, macOS, and Linux** installers all at once without owning all 3 computers, see `RELEASE_GUIDE.md` — pushing `git tag v1.0.0 && git push origin v1.0.0` builds all three in GitHub Actions automatically.)*
