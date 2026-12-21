# ScholarDraft

The browser editor builds from this public repository. [Download ScholarDraft Desktop](https://github.com/archivenoesis/ScholarDraft/releases/latest) for offline AI Check. See [release instructions](RELEASE_GUIDE.md).

WYSIWYG academic research paper editor for **Windows, macOS, Linux**, and the web—supporting IEEE Two-Column, IMRaD, APA 7th, and Systematic Literature Review templates, KaTeX math, live references, `.docx` export, and direct device filesystem storage.

---

## Previewing locally

Install dependencies with `npm ci --legacy-peer-deps` in the project folder.

- **During development**, run `npm run dev` and open the URL Vite prints. Changes to the source update the preview automatically.
- **With VS Code Live Server or Live Preview**, run `npm run build`, then open the project's `index.html` for the editor or `pages.html` for the overview. Both use the local build in `dist/`. Rebuild after editing source files, or leave `npm run build -- --watch` running.

GitHub Pages and the desktop app use their own build commands. The generated preview folders stay out of Git.

## Citation and reference checks

Open **References → Check citations & references**. Select a finding to jump to the citation or reference. Local checks cover linked citations, IEEE numbering, bracketed ranges, parenthetical author–year citations, possible duplicates, uncited entries and missing fields. Plain text can be ambiguous, particularly in equations and narrative citations. The checker leaves your paper unchanged.

**Verify DOIs** sends the paper's distinct DOIs to Crossref. **Search titles** sends eligible titles for entries without a DOI. It looks for a single exact match after normalization among the first five results. Both actions are optional. Review the returned title, first author, dates and venue against the original publication. A missing record or a metadata difference alone cannot establish fabrication. The checker does not evaluate whether a source supports a claim.

Run `npm run test:references` to test the checker with simulated registry responses and Chrome.

## In-app guide and picture layout

Open **FAQ** on Home or choose **File → FAQ** in the editor. Search across topics or browse the numbered instructions. Desktop-only topics are marked in the guide.

Choose **+ Insert → Figure** and load one or more pictures. **Free placement** lets you drag pictures independently on one canvas. Drag a blue corner to resize, use **Zoom** to crop, and use **Later** to bring a picture forward. Choose **Grid** to return to cells. The entire figure stays in the text flow with its caption. Select it on the paper to move it between paragraphs. Keep the project file to edit individual pictures after export.

## AI Check on desktop

Open **Writing checks** in the bottom bar for live English wording suggestions, abstract length and keyword counts. Right-click an underlined word or a warning in the left sidebar to reveal **Dismiss** for that rule. Use **Go to text** or **Next match** to find it in the paper. Choose **Restore dismissed** to bring rules back, or turn off **Live checks**. Settings apply to the current project on this device. Suggestions never block export.

[IEEE conference guidance](https://conferences.ieeeauthorcenter.ieee.org/write-your-paper/structure-your-paper/) and the [APA guide](https://apastyle.apa.org/instructional-aids/abstract-keywords-guide.pdf) inform the 250-word and 3–5 keyword defaults. Adjust these for your venue under **Writing settings**. They are suggested targets for IMRaD and systematic reviews. [ICMJE](https://www.icmje.org/recommendations/browse/manuscript-preparation/preparing-for-submission.html) informs the structured abstract check and [PRISMA](https://www.prisma-statement.org/s/PRISMA_2020_abstract_checklist-tg6j.pdf) the systematic review title check. The first-person check is optional. [APA allows first person](https://apastyle.apa.org/style-grammar-guidelines/grammar/first-person-pronouns) for describing your own work.

Open **AI Check** on the desktop Home screen for a PDF or in a project's sidebar for text. In the web editor, save your project to a file and open it on desktop. Browser check history stays in that browser.

| Mode | Installation | Use |
| --- | --- | --- |
| Standard | Included with the desktop app | Fast offline check with wording effects |
| Deep | **Download Deep** or **Import Deep ZIP** with the [separate model release](https://github.com/archivenoesis/ScholarDraft/releases/tag/model-deep-en-1.0.0) (101.3 MB) | Deep 1.2 checks passages and wording, with separate checks for conclusions and body text. Existing 1.0.0 packages work unchanged. |
| Hybrid | Add Deep | Compare both scores, their average and section agreement |

Choose **Check paper** or select body text and choose **Check selection**. Expand **Why this score?** for wording consistency, repeated phrases and other measurements. Jump to a section, highlight results temporarily, or **Export scores (.csv)** without including manuscript text. **Remove Deep** deletes the optional package. Standard is part of the application.

Choose **Show sentence highlights** under a fresh result. Gold marks sentences that raised a signal and mint marks sentences that lowered it. Underlined examples affected the paper pattern. Select a sentence to see which check changed and its scores with and without that sentence. **Show colors in paper** applies temporary highlights in the editor. **Export highlighted PDF** creates a separate reading copy with the full reviewed text and a color key. [How the sentence colors work](docs/research/overview.md#sentence-highlights).

Inside a project, **AI Check** reviews the current paper. Open **Check one section**, choose a heading, and click **Check section** to review just that section. You can also highlight text and use **Check selection**.

Use **Test a paragraph** or **Test a sentence** to try an edit. Checking starts after 1 second without typing, or 3 seconds for a passage over 1,200 words. **Check my edit** runs it immediately. The comparison covers the passage. **Apply changes** updates only the selected paragraph or sentence and clears the old results. Run a new check to update the overall score. In a project, use Undo to reverse the edit. For PDFs, changes apply to the extracted copy for this session. **Undo last edit** restores the previous copy. The source PDF stays unchanged.

For another document, return to **Home**. Drop a PDF onto **AI Check** or open it and click **Choose PDF**. The checker reads selectable text locally and keeps its own history separate from projects. Review **Preview extracted text** for column order and spacing, then choose **Check PDF**. Scanned pages need OCR first. **Remove PDF** clears the current input. Project and PDF checks, including excerpts, expire after one hour. Choose **Save** in **Check history** to keep a report on this device. To remove a report, click **Delete** and then **Click again** in the same row. History stays out of exported project files. Switch between **Sections** and **Paragraphs** for any source. Adjacent short paragraphs in the same section can share one score to reach 80 English words.

Choose **Export detailed PDF** after a check to save a searchable report. Reports include every passage, skipped items, model scores and writing measurements. **Include headings and excerpts in PDF** adds manuscript text and wording examples. It starts off. The CSV always excludes manuscript text. See [how often each mode flags generated and human writing](docs/research/overview.md).

Experimental comparisons show similarities to generated drafts, AI-polished human writing and rewritten AI text. When both draft checks support a match, their joint score can raise the result. The checks use the same words and can make the same mistake. Turn on **Stricter flags** to mark high results uncertain when support is weak or when only the joint check lifted them to 75. The numbers stay the same. See [detection rates and human false alarms](docs/research/overview.md). These signals cannot recover a passage’s editing history.

**Review possible rewriting** can show three examples of repeated openings or phrasing within sentences. For a paper pasted as one long passage, it can also describe a pattern across the passage. This can make a low result uncertain without adding points.

**Technical passages to review** appears in **Sections** mode with **Enhanced draft check** on. For body sections of 350–20,000 words, it looks for a technical writing pattern that persists when the sample shifts. Open **Read source passage** to see the original wording. This review can mark a low overall result **Uncertain**. It leaves scores and flags unchanged. Human technical writing can also match.

**GPTZero report PDFs** with a recognized report header and FAQ can be checked from Home. AI Check skips the external assessment and FAQ, then checks the enclosed text locally. Page numbers refer to the report. Check **Preview extracted text** before relying on section boundaries. Use the original paper when possible.

Under **Passage heatmap**, choose **Compare with an earlier draft** and paste the original. The comparison can find passages after sections move. For a much shorter draft, it can also show where measurements and related terms survived the rewrite. Check each example against the original claims and sources. The comparison leaves scores unchanged and keeps pasted text out of history and exports. [How draft review works](docs/research/overview.md#comparing-drafts).

Open **Benchmark** at the bottom of AI Check for the [30,667-passage development evaluation](docs/research/overview.md#desktop-passage-checks). With **Enhanced draft check** on, Standard flagged 90.14% of generated passages and 0.336% of pre-2022 human passages. These results cover abstracts, introductions and conclusions. Most mixed revisions went undetected.

For papers and PDFs with at least three distinct eligible sections, the overall score now combines a **whole-paper check** (75%) with the word-weighted passage average (25%). For 1,000–20,000 checked words an enhanced comparison can raise the combined score. Each section shows its standalone score alongside the overall paper score. When only the paper is flagged, the sidebar and PDF say so. **Review paper match** filters the list to passages that overlap a sustained match or whose removal brings the score below 75, when this information is available. [How paper context works](docs/research/overview.md). Individual passage flags stay separate. Selections, short papers and papers with duplicate sections keep the passage average. See [whole-paper results, false alarms and limitations](docs/research/overview.md).

With **Enhanced draft check** on, a whole-paper comparison looks for wording and sentence patterns that can survive extensive rewriting. It compares three distinct parts of the paper and can raise the overall score without changing individual section scores. Open **Score breakdown** to see the weighted score before the comparison. [See what the rewrite tests covered](docs/research/overview.md#heavily-rewritten-drafts).

When this comparison raises the score, open **Why the paper score rose** and choose **Show which sentences affected the score**. This optional analysis runs after the results appear. You can cancel it without losing the score. Completed examples stay with the report. Choose **Read in context** to see a highlighted example, **Show in paper** to find it in the editor, or **Test this sentence** to try a change. A sentence that affects the comparison can still be human-written.

A resemblance to a rewrite style alone no longer raises the paper score to 40. AI Check also treats compact inline LaTeX symbols such as `\(s_x\)` and `s_x` alike while scoring. Your manuscript and saved reports stay unchanged. Run **Check paper** again to get a new reading.

This experimental English checker runs locally on demand. Its 0–100 score measures similarity to generated examples. Human writing can trigger high scores, and generated writing can go undetected. See [mode comparison and offline setup](docs/research/overview.md) and [Standard results with original article links](docs/research/overview.md). Starting with ScholarDraft 1.7.0, AI Check runs exclusively on desktop.

## Charts, tables and fonts

Open **Tables & figures** to browse items in this paper. Removing an item from the text keeps its library copy available for reuse. Delete it from the library to remove the saved copy.

Select a figure and drag a bottom corner to resize it on the page. In **Crop & resize**, drag an edge or corner to trim the picture, or drag inside to move the crop. The width and height stay linked unless you turn off **Lock proportions**.

Import several pictures together to make one figure. Double-click the figure or choose **Edit panels** to change the layout and adjust each picture. **Fit** shows the full picture and **Fill** covers its box. Zoom, drag, rotate or reorder the pictures before saving. Projects keep the originals so you can edit them again, which can increase file size. Exports use the combined image. Older figures saved as a single flattened picture can only be cropped as a whole.

- Choose **Insert Chart** to paste spreadsheet cells or import CSV or TSV. Put headings in the first row, labels in the first column and measurements in the other columns. Scatter plots need numeric X values. Choose a single series when columns use different units.
- Pick a **Chart style** to change the appearance while keeping the chart type and data. Try **Hatched** with the **Mono** palette for print or **Midnight** for a dark slide. The thumbnails follow the selected type and palette. New charts start with **Minimal** and earlier charts open in **Classic**.
- Use values such as `24.1 ± 1.8` to draw symmetric error bars on column, bar, line, area or scatter charts. Describe what the uncertainty represents in the figure caption.
- Select a table and choose **Chart** to copy its current data into a new figure. Later table edits leave the figure unchanged. Double-click a chart to edit its data or design. ScholarDraft retains the data in the saved paper. PDF and Word exports include the rendered image.
- **Insert Table** shows ten designs. **Column Heatmap** compares numeric values within each column, skipping the row labels in the first column. Higher values get darker fills. The table toolbar lets you switch designs after insertion.
- Select the table, open **Design** and use **Table width** to change its overall size. Drag a column divider or focus it and use the arrow keys. **Make columns equal** resets the proportions. Cell text wraps automatically. Press Enter for a manual line break.
- Long tables continue in the next column or page. Headers repeat, and the footnote appears once at the end. Edit the original headers to update every copy. The editor keeps vertically merged rows together. A single row or merged group taller than the printable area still needs to be divided into smaller rows.
- Choose a font for selected text in the ribbon. EB Garamond, Libre Baskerville and STIX Two Text include offline Latin fonts. Word uses the fonts available on the reader's computer.

Run `npm run test:authoring` and `npm run test:pagination` with Chrome installed to check editing, exports and page layout. Set `BROWSER_CHANNEL=msedge` to use Edge.

## Desktop builds and releases

Use `npm run desktop:dev` for a live desktop preview. Run `npm run desktop:build` to package the app on your operating system. Local installers go into the ignored `release/` directory.

| Target | Command | Files |
| --- | --- | --- |
| Windows x64 | `npm run desktop:win` | Installer and portable EXE |
| macOS Intel and Apple silicon | `npm run desktop:mac` | DMG and ZIP for each architecture |
| Linux x64 | `npm run desktop:linux` | AppImage, DEB and tar.gz |

Pushing `main` deploys the overview and web editor. Pushing an app tag starts independent Windows, macOS and Linux releases. Each platform publishes its installers and update feed when ready. The [downloads page](https://archivenoesis.github.io/ScholarDraft/#downloads) shows the available version for each platform. See the [release guide](RELEASE_GUIDE.md) for checks and per-platform retries. The optional [Deep model](https://github.com/archivenoesis/ScholarDraft/releases/tag/model-deep-en-1.0.0) has its own release.
