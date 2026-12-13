# ScholarDraft

WYSIWYG academic research paper editor for **Windows, macOS, Linux**, and the web—supporting IEEE Two-Column, IMRaD, APA 7th, and Systematic Literature Review templates, KaTeX math, live references, `.docx` export, and direct device filesystem storage.

---

## Previewing locally

Run `npm install` once in the project folder.

- **During development**, run `npm run dev` and open the URL Vite prints. Changes to the source update the preview automatically.
- **With VS Code Live Server or Live Preview**, run `npm run build`, then open the project's `index.html` for the editor or `pages.html` for the overview. Both use the local build in `dist/`. Rebuild after editing source files, or leave `npm run build -- --watch` running.

GitHub Pages and the desktop app use their own build commands. The generated preview folders stay out of Git.

## Charts, tables and fonts

- Choose **Insert Chart** to paste spreadsheet cells or import CSV or TSV. Put headings in the first row, labels in the first column and measurements in the other columns. Scatter plots need numeric X values. Choose a single series when columns use different units.
- Pick a **Chart style** to change the appearance while keeping the chart type and data. Try **Hatched** with the **Mono** palette for print or **Midnight** for a dark slide. The thumbnails follow the selected type and palette. New charts start with **Minimal** and earlier charts open in **Classic**.
- Use values such as `24.1 ± 1.8` to draw symmetric error bars on column, bar, line, area or scatter charts. Describe what the uncertainty represents in the figure caption.
- Select a table and choose **Chart** to copy its current data into a new figure. Later table edits leave the figure unchanged. Double-click a chart to edit its data or design. ScholarDraft retains the data in the saved paper. PDF and Word exports include the rendered image.
- **Insert Table** shows ten designs. **Column Heatmap** compares numeric values within each column, skipping the row labels in the first column. Higher values get darker fills. The table toolbar lets you switch designs after insertion.
- Choose a font for selected text in the ribbon. EB Garamond, Libre Baskerville and STIX Two Text include offline Latin fonts. Word uses the fonts available on the reader's computer.

Run `npm run test:authoring` and `npm run test:pagination` with Chrome installed to check editing, exports and page layout. Set `BROWSER_CHANNEL=msedge` to use Edge.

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
