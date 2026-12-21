// Asterisks mark visible control names. Search includes steps, tips and aliases.
function question(title:string,steps:string[],result:string,tip:string,keywords=''){
  return {title,steps,result,tip,keywords};
}

type Topic={name:string;desktop?:boolean;questions:ReturnType<typeof question>[]};

export const topics:Topic[]=[
  {name:'Pictures & figures',questions:[
    question('add one image to my paper',[
      'Click in the body where the figure belongs. Choose *+ Insert → Figure*.',
      'Click the upload area or drop a PNG, JPG, SVG or WebP file there.',
      'Choose a width. In *Alt text*, describe what the picture shows. Write the explanation for readers in *Figure Caption*.',
      'Check the caption preview and choose *Insert Figure*.',
    ],'A numbered figure appears with its caption underneath.','Leave the figure number out of your caption. ScholarDraft supplies it.','photo picture graph diagram jpeg upload import insert images'),
    question('put several pictures in one figure',[
      'Choose *+ Insert → Figure* and select several files together. To extend a figure, double-click it and choose *Add pictures*.',
      'In *Grid*, set *Columns* and adjust *Gap*. Choose *Frame → Hug* to fit each whole picture at its own aspect ratio, or pick a fixed shape for cropping.',
      'Turn on *Panel labels* for (a), (b) and so on.',
      'Click a picture and use *Earlier* or *Later* to change the order.',
      'Describe all panels in one caption and choose *Insert Figure* or *Update Figure*.',
    ],'Up to 12 pictures share one figure number. Each picture occupies a panel you can edit separately.','If an old figure opens as one flattened image, its source panels are unavailable. Add the original files to rebuild it.','multiple multi panel photos images collage side by side group combined'),
    question('remove the frame and move pictures freely',[
      'Choose *+ Insert → Figure* and load one or more images, or double-click an existing figure. Choose *Free placement*.',
      'Choose a *Canvas* shape. Drag a picture across the white area. Drag a blue corner to resize it or adjust *Picture size*.',
      'Click another picture to move it independently. Use the arrow keys for small steps or hold Shift for larger steps.',
      'Choose *Insert Figure* or *Update Figure*. To use cells again, reopen the figure and choose *Grid*.',
    ],'The pictures stay inside one figure. They can overlap each other. Text flows above and below the whole figure.','If a picture fills the canvas, shrink it first. For a single picture, *Restore single image* removes the layout and crop and brings back the source image.','freeform frameless drag anywhere no border layout move image resize position unframe'),
    question('bring an overlapping picture to the front',[
      'In *Free placement*, choose the hidden picture by name in the list under *Picture*.',
      'Choose *Later* until it sits above the other pictures. Use *Earlier* to send it back.',
      'Adjust its position and check the panel letters before choosing *Update Figure*.',
    ],'The picture order controls both stacking and the letters in the caption area.','Leave room below each image so the next picture does not cover its label.','layers behind arrange order select hidden'),
    question('crop or rotate just one panel',[
      'Double-click the figure or select it and choose *Edit panels*. Click the picture to change.',
      'If the frame is set to *Hug*, choose a fixed shape first. Choose *Fit* to show the whole picture or *Fill* to cover its panel. Use *Zoom* for a closer crop.',
      'In *Grid*, drag inside the panel. In *Free placement*, use *Horizontal* and *Vertical* to shift the crop.',
      'Use the curved arrow to rotate 90 degrees. Choose *Update Figure*.',
    ],'The other panels keep their own settings.','A dimmed slider means there is no room to shift on that axis. Try zooming in. *Reset picture* restores that panel’s starting settings.','reframe tilt single image flip'),
    question('crop and resize the whole figure',[
      'Click the figure on the paper and choose *Crop & resize* in the selection tools.',
      'Drag an edge or corner of the crop. Drag inside to move the selection. For a square cut, choose *1:1*.',
      'Check *Size on page*. Keep *Lock proportions* on to avoid stretching. Set the width or height and choose *Apply*.',
    ],'The paper shows the selected area. For a quick proportional resize, select the figure and drag either lower corner on the paper.','Use *Reset crop* to undo trimming or *Restore original* to clear sizing too. A whole-figure crop can hide panels and labels.','trim cut edges aspect ratio scale smaller bigger enlarge shrink'),
    question('move a figure on the page or span two columns',[
      'Select the figure. Use *Move up* or *Move down* in the selection tools, or drag the dotted grip to the line between two blocks.',
      'Choose *50% Col* for half a column or *100% Col* for a column. Use *Full Span* to cross both columns in IEEE.',
      'For finer positioning of one image, double-click it, choose *Free placement* and drag it within the canvas.',
    ],'The figure and caption move together and follow the surrounding paragraphs when the paper reflows.','Figures stay in the text flow. There is no fixed page position or text wrapping around individual pictures.','anchor align center float standalone paper layout anywhere'),
    question('replace or remove an image and keep the caption',[
      'For a single image, click it and choose *Replace*. For a panel, double-click the figure and select the picture.',
      'Choose *Replace* and pick a new file, or choose *Remove* to drop a panel. Check the alt text and labels.',
      'Choose *Update Figure* if the dialog is open. For the last picture, select the figure on the page and use the trash icon to remove the whole figure.',
    ],'Replacing an image keeps the figure number and caption. Removing the entire figure also removes its caption from the page.','Choose *Cancel* before updating to discard edits. Afterward, use *Undo* or look in *Library* for a removed figure.','delete change picture switch file'),
    question('keep pictures sharp when I export',[
      'Start with a clear source image. For diagrams, try SVG or a large PNG with readable labels.',
      'Set the final figure width and review it at 100% paper zoom. Reduce the crop zoom if fine details look blurred.',
      'Export a PDF and inspect the smallest lettering at the intended print size.',
    ],'PDF and Word use the composed image. The editable project retains the individual picture sources.','Keep a project file for revisions. Many large source images can increase file size and use up local draft storage.','resolution blurry pixelated image quality printing compression'),
  ]},
  {name:'Paper Parts',questions:[
    question('add a title, authors and affiliations',[
      'Open *Paper Parts → Title & Authors*. Use *Insert* on an empty paper or *Go to* if the title is already there.',
      'Click the paper title and type yours. Open *Edit Authors & Affiliations* or click the author line.',
      'Fill in the name, superscript, affiliation and email. Choose *Add Author* for each co-author. Use the corresponding author control if needed.',
      'Click back in the paper to review the formatted author list.',
    ],'The title and byline appear at the start of the paper.','For a short title that repeats in the top margin, use *Paper Parts → Header & Footer*. Changing the project filename does not edit the paper title.','header institution university address name coauthor'),
    question('insert an abstract and keywords',[
      'Choose *Paper Parts → Abstract & Keywords*. Select the row to insert the block or go to it.',
      'Fill in the abstract. If the template divides it into labeled fields, complete each part.',
      'Enter the terms in *Keywords*. Open *Writing checks* to review any length or keyword targets.',
    ],'The abstract appears near the beginning of the paper, followed by the keywords.','Choose terms a reader might search for. Check the limits for your journal before relying on the template suggestions.','summary index terms'),
    question('add a references section at the end',[
      'Choose *Paper Parts → References*.',
      'Open *References* in the sidebar and add your sources there.',
      'Return to *Paper Parts → References* and use *Go to* to check the list.',
    ],'The bibliography uses the entries and citation style in the sidebar.','If the section is empty, check that you saved your sources in the reference manager. A heading typed by hand will not collect them.','bibliography works cited'),
    question('restore a missing title, abstract or references block',[
      'Open *Paper Parts* and find the missing item.',
      'Choose *Restore* to put back a removed part. *Insert* creates a new part. *Go to* takes you to an existing one.',
      'If the old content is unavailable, open *File → Version History* and compare an earlier snapshot.',
    ],'Each part returns to its usual position in the paper.','Removed parts are remembered for the current project session. Save a separate version before removing author details for anonymous review.','recover deleted authors keywords undo'),
    question('add a repeating header, footer and page numbers',[
      'Choose *Paper Parts → Header & Footer*. Click a left, center or right field in the header or footer.',
      'For “Page 2 of 5”, type “Page ”, choose *Page number*, type “ of ” and choose *Page count*.',
      'Check the sample preview. Select *Skip first page* if needed and choose *Apply*.',
      'Check a later page in the PDF or Word file. To remove the margins’ contents, choose *Clear all* and *Apply*.',
    ],'The counters update as the paper grows. The preview always uses page 2 of 5 as its example.','If a line is too long, shorten it or leave the center empty. In the browser print dialog, turn off the browser’s own headers and footers.','pagination numbering running head total pages page number'),
    question('add an appendix',[
      'Choose *Paper Parts → Appendix*.',
      'Complete the “Appendix A.” heading and press Enter to type the material below it.',
    ],'The heading is added at the end, or before the references in IEEE.','For another appendix, check and edit its letter so each appendix has a unique label.','appendices supplemental'),
    question('insert or edit a footnote',[
      'Click just after the word or sentence in a body paragraph.',
      'Choose *Paper Parts → Footnote*, type the note and choose *Insert*.',
      'To revise it, click its superscript marker, edit the text and choose *Save*.',
    ],'A numbered marker connects the text to the note on the page.','If Footnote is dimmed, return to a regular paragraph. Use a citation for a source that belongs in your bibliography.','notes superscript'),
    question('start a new page or remove a page break',[
      'Put the cursor immediately before the text that should start the next page.',
      'Choose *Paper Parts → Page break* or press Ctrl+Enter on Windows and Linux, or Command+Enter on Mac.',
      'To reverse the insertion, use *Undo*. For an older break, select the break marker and press Delete.',
    ],'Text after the break starts on a new page even as earlier paragraphs change.','A figure or a large table row can also move to the next page. Check its height before adding blank lines.','whitespace extra gap blank page pagination'),
  ]},
  {name:'Tables & insert tools',questions:[
    question('insert a table with a caption',[
      'Place the cursor in the paper and choose *+ Insert → Table*.',
      'Use the size grid or set *Body Rows* and *Columns*. Pick a *Header Layout* and a *Table Style Preset*.',
      'Fill in *Table Title / Caption* and, if needed, *Table Footnote*. Check the preview and choose *Insert Table*.',
      'Click the header and body cells to fill them in.',
    ],'The numbered table has its own title above the data.','Count only data rows in Body Rows. For a long table, check the repeated headings and page breaks in print preview.','create matrix data spreadsheet'),
    question('add, remove or resize table rows and columns',[
      'Click a cell. In the selection tools, open *Insert…* and choose *Row above*, *Row below*, *Column left* or *Column right*.',
      'To remove a row or column anywhere in the table, click a cell and open *Delete…*. Choose the row or column number. Drag across cells to remove several rows or columns together.',
      'Use the plus buttons to append a row or column. The minus buttons delete the last row or column.',
      'Drag a column divider to resize it. To start over, choose *Design → Make columns equal → Apply Table Design*.',
    ],'The cells reflow as their widths change. Row height follows the contents.','Check which data is in the last row or column before using a minus button. Use Undo if you removed the wrong data.','delete insert adjust width height'),
    question('merge or split cells and change table borders',[
      'Drag across neighboring cells or click the first cell and Shift-click the last one.',
      'Choose *Merge*. To reverse a merge, select the merged cell and choose *Split*.',
      'Use *Row and column separators* for individual rules. For the whole table, choose *Design*, change *Borders & Rules* or *Header Shading*, then *Apply Table Design*.',
    ],'The selection becomes one wider or taller cell while the rest of the table keeps its structure.','Choose a rectangle within the header or within the body. A selection across both areas can disable operations.','unmerge lines color style'),
    question('put a picture inside a table cell',[
      'Select one cell. Choose *Image* in the selection tools and pick a local picture.',
      'Select the cell again to use *Replace image* or *Remove image*.',
    ],'The picture uses the cell’s width.','For an independently numbered caption, insert a figure outside the table.','photo image row'),
    question('make a chart from a spreadsheet or table',[
      'Choose *+ Insert → Chart*. For an existing table, select a cell and choose *Chart this table*.',
      'Paste cells with headings into *Chart data* or choose *Import CSV / TSV*. Use labels in column one and numbers in the other columns. Scatter plots need numeric X values.',
      'Choose a chart type, check the series and axes, then add a caption and alternative text. Choose *Insert Chart*.',
      'To revise the chart later, double-click it, edit the data or design and choose *Update Chart*.',
    ],'The chart is a numbered figure. Data copied from a table can be edited independently.','If the table changes, update the chart data too. For supported error bars, enter a value such as 24.1 ± 1.8.','plot graph excel bar line pie'),
    question('write inline math or a numbered display equation',[
      'Place the cursor where the formula belongs. Choose *+ Insert → Equation* or press *Ctrl+=* on Windows.',
      'Choose *Inline Math* or *Display Equation*. Type an expression such as x^2 + y^2 = r^2 in *LaTeX Expression* or use a snippet.',
      'Check *Live KaTeX Preview* and choose *Insert Equation* or press *Ctrl+=* again. Double-click an equation to edit it.',
      'To move a display equation, select it and drag the grip or choose *Move up* or *Move down*.',
    ],'Inline math stays in the sentence. A display equation has its own line and number.','In the paper, type $$ (x) $$ for inline math. For display math, type $$ on its own line, the expression on the next, then $$ on a third line.','formula mathematical symbols fractions latex equations'),
    question('insert an algorithm with numbered steps',[
      'Choose *+ Insert → Algorithm*. Enter a caption and any input and output descriptions.',
      'Under *Pseudocode*, type one step per line. Indent nested steps with spaces.',
      'Check the live preview and choose *Insert algorithm*.',
      'To move the whole algorithm, select it and drag the grip or choose *Move up* or *Move down*.',
    ],'The paper shows a formatted algorithm with numbered steps.','Omit hand-typed line numbers so they stay correct when you add steps.','code pseudocode algorithm'),
    question('link to a figure, table, equation, algorithm or section',[
      'Insert the item or section heading first. Click in the sentence that should refer to it.',
      'Choose *Cross-reference* on the toolbar. Filter by type or search for a word in the target.',
      'For a specific picture, turn on *Panel labels* in the figure editor. Pick its letter in *Cross-reference* or type Fig. 1b and press Space. The letter updates when you reorder pictures.',
      'Select the matching entry. Click the inserted reference to jump to its target.',
    ],'The label follows the target when you reorder numbered items.','Use *File → Manuscript Readiness* to find broken links after removing an item. Numbers typed as plain text cannot follow a target.','hyperlink cross reference automatic numbering captions'),
    question('reuse a removed table or figure from the Library',[
      'Place the cursor where the item should go and choose *Library* on the toolbar.',
      'Turn on the needed category. Check *Tables*, *Figures*, *Charts*, *Equations* or *Algorithms*.',
      'For a *Stored only* item, choose *Insert at cursor*. For an item still in the paper, choose *Show in paper*.',
    ],'Stored items return with their saved contents. Save the project to keep the library in the file.','Use *Delete from storage* only when you are finished with that copy. Check the library before sharing an editable project.','tables and figures restore asset removed deleted recover'),
  ]},
  {name:'Start & import',questions:[
    question('start a blank paper or use a template',[
      'On Home choose *New Project*. In the editor, use *File → New Project*.',
      'Enter a *Project name*. Under *Start with*, choose *Empty Paper* or a style such as *IEEE Two-Column* or *APA 7th Edition*.',
      'Choose *Create Project*. In an empty paper, add the title and other sections with *Paper Parts*.',
    ],'The project opens with its own draft and undo history.','To explore a completed example, open the template menu at the top of the editor and choose *Sample Paper* under the style you want.','new document getting started blank template first project'),
    question('switch between one and two columns or change page size',[
      'Open the template menu at the top of the editor. Choose *IEEE Two-Column* for columns or a single-column template for one text area.',
      'Choose *Apply Style Only* to keep the manuscript. Review the citation style and page size because the template supplies new defaults.',
      'Select *A4* or *Letter* in the top bar. On smaller screens, open the template menu for those buttons.',
    ],'The paper reflows into the new layout.','Review wide tables, equations and page breaks after switching. *New Project* and *Sample Paper* open other content.','layout two column single columns format paper size margins'),
    question('save my own reusable template',[
      'Prepare a starter project with your preferred style, sections and references. Remove private data and check *Library*.',
      'Open the template menu and choose *Save as Custom Template*.',
      'Use the same menu’s *Load Custom* command when starting from that copy.',
    ],'The saved template includes manuscript content and references on this device.','Saving a new custom template replaces the previous one. Keep separate project files if you need several versions.','custom style preset reuse'),
    question('open a ScholarDraft project file',[
      'Choose *Open File* on Home or *File → Open File…* in the editor.',
      'Select the saved .scholardraft.json file. Check the paper title and references when it opens.',
    ],'The editable project reopens with its saved layout and content.','For a PDF, choose *Import PDF*. To bring text from Word into an empty project, paste it into the body and review formatting.','docx load json existing paper open file'),
    question('turn a PDF into an editable paper',[
      'Choose *Import PDF* on Home or under *File*. Choose or drop a PDF with selectable text, up to 50 MB.',
      'Check the detected columns and item counts. Choose *Copy PDF layout* to approximate the original or *Use a ScholarDraft template* to reflow it.',
      'Choose *Import as new project*. Compare the reading order, table cells, captions and equations with the original.',
    ],'The imported copy is editable. The PDF file stays unchanged.','Scanned pages need text recognition first. If columns look wrong, try the other layout option and compare the results.','ocr scan import conversion'),
    question('import a LaTeX manuscript',[
      'Choose *Import LaTeX* on Home, or open the template menu and choose *Paste LaTeX*.',
      'Paste the source from your .tex file. Review the detected sections, equations and tables. Choose whether to use a structured header and abstract.',
      'Choose *Open in Empty Paper (No Template)*. From the editor you can also choose *Insert into Current Paper*.',
    ],'ScholarDraft converts supported content into editable blocks.','Check complex macros, references and figure files against the original. Save a copy before inserting into an existing manuscript.','tex latex overleaf source paste'),
  ]},
  {name:'Writing & layout',questions:[
    question('create headings and navigate the outline',[
      'Click in the body and choose *Section* for a main heading or *Subsection* for a lower level.',
      'Type the heading and press Enter to continue with the text.',
      'Open *Outline & Check* in the sidebar. Click a heading in *Document Outline* to jump there.',
    ],'Headings organize the paper and provide targets for cross-references.','For automatic indentation below a section, switch on *H2 indent*. Shift+Tab removes an indent.','chapters title heading H2 H3 contents structure'),
    question('change the font, alignment or emphasis',[
      'Select a phrase. Choose *Font Family* and *Font Size* on the toolbar.',
      'Use bold, italic, underline, superscript or subscript. Click the same control again to turn it off.',
      'Click in a paragraph and choose left, center, right or justified alignment.',
    ],'Character formatting applies to the selection. Alignment affects the paragraph.','If a title or caption looks different from the body, check the template’s style. For a table, click inside the cell before formatting.','text formatting size typeface bold italics underline superscript subscript'),
    question('copy formatting without copying the words',[
      'Select an example of the formatting you want in the paper. Choose *Format Painter* on the toolbar or the paint roller in the selection tools.',
      'Drag across the destination text. To apply the style to a paragraph, click inside the paragraph.',
    ],'The destination takes the copied formatting and keeps its wording.','The painter switches off after one use. Choose *Cancel* if you picked the wrong example.','paste style font brush formatting'),
    question('make a bulleted or numbered list',[
      'Select the paragraphs or put the cursor on a fresh line. Choose *Bullet List* or *Numbered List*.',
      'Open the arrow beside that button to choose the marker style.',
      'Press Enter for the next item. Press Enter on an empty item to leave the list.',
    ],'Each item gets a marker that follows the selected style.','Use separate paragraphs for list items. Remove any numbers you typed before turning numbering on.','bullets numbering roman letters'),
    question('find and replace text',[
      'Press Ctrl+F or Command+F. Type the phrase, then use Enter for the next match or Shift+Enter for the previous one.',
      'Choose *Match case* or *Whole words* to narrow the matches.',
      'Choose *Replace*, enter the new wording and try one replacement before *Replace all*. Press Escape to close.',
    ],'The search bar reports the matches and highlights the current one.','Use Ctrl+H or Command+H where available to open the replacement fields directly. Save a version before large changes.','search edit all words'),
    question('count words and check writing suggestions',[
      'Select a passage if you want to count just that text. Click *Words* at the bottom of the editor.',
      'Review the paper and selection totals, characters, paragraphs and reading time.',
      'Open *Writing checks*. Choose a suggestion to find its text. Use the settings gear to manage *Live checks* and, in a template, change abstract and keyword limits.',
    ],'The paper word count excludes the bibliography. Writing suggestions point to passages you can revise.','Use *Apply limits* to save targets for this project on this device. Review your journal’s counting rules separately.','word count length reading time editor grammar checks'),
    question('dismiss a writing suggestion or bring it back',[
      'Open *Writing checks*. Choose *Go to text* or *Next match* to inspect a warning.',
      'Right-click a warning in the sidebar or its underlined word in the paper. Choose *Dismiss* to hide that rule.',
      'To see hidden rules again, choose *Restore dismissed* in the writing panel.',
    ],'The setting applies to the current paper on this device.','To pause all suggestions, turn off *Live checks* in *Writing settings*.','hide warning spellcheck disable grammar reset'),
    question('find missing controls or change the zoom',[
      'If you see *Edit Paper*, choose it to leave *View Paper*. Select an image or table to show its tools at the bottom.',
      'Use the arrow at the end of a toolbar row to reveal more tools. Open *Expand Sidebar* for references and the outline.',
      'Use *Fit* in the bottom bar, the zoom slider or the reset button to return to 100%.',
    ],'The controls adapt to the space available. Zoom changes the screen view only.','Hover over icons for names and shortcuts. On narrow screens, open *File → FAQ* to return to this guide.','hidden toolbar ribbon mobile small screen buttons disappeared view mode read only'),
    question('use keyboard shortcuts and undo a mistake',[
      'Click in the paper. Use Ctrl+Z to undo and Ctrl+Y to redo. On Mac use Command+Z and Command+Shift+Z.',
      'Use Ctrl+S to save, Ctrl+Shift+S for Save As, Ctrl+O to open a file and Ctrl+P for print or PDF. On Mac use Command in place of Ctrl.',
      'Open *+ Insert* or *Export* to see the shortcuts for your platform. Press Escape to close an open dialog.',
    ],'Undo steps back through recent edits in the active paper.','Close this guide before using the paper shortcuts. To recover older work after reopening, use *File → Version History*.','hotkeys shortcut keys redo windows linux mac'),
  ]},
  {name:'Citations & sources',questions:[
    question('add a reference and cite it in the text',[
      'Open *References* in the sidebar. Choose *Add*, pick the source type and fill in the author, year, title, venue and details.',
      'Choose *Save to Bibliography*. Place the cursor in the sentence where the citation belongs.',
      'Choose *Insert Citation*, find the entry by author, title or year and choose *Cite at Cursor*.',
      'Use *Paper Parts → References* to add or visit the bibliography.',
    ],'The inline citation is linked to the saved reference.','Adding a source and citing it are separate steps. Check that the marker appears where the reader needs it.','insert citations reference manager bibliography papers'),
    question('paste citations or import BibTeX entries',[
      'Open the *References* sidebar. Choose *Paste* for formatted citations or *BibTeX* for records such as @article.',
      'Paste one formatted citation per line. Select *Keep exact pasted wording* if you need to preserve it, then use the add button.',
      'For BibTeX, paste the entries and choose *Parse & Add BibTeX*. Review the resulting records.',
    ],'The imported sources appear in the reference list.','Use *Edit Citation → Fields* to correct parsing mistakes before switching citation styles.','bulk import references bib bibtex scholar'),
    question('change citation style, order or details',[
      'In *References*, choose *IEEE [1]* for numbered citations or *APA (Year)* for author and year.',
      'On a source card, use *Edit Citation*. Choose *Quick Text* or *Fields*, make your corrections and choose *Save*.',
      'Use the up and down arrows to change the list order. Check linked citations and the bibliography again.',
    ],'Linked citations follow changes to their source.','Plain text and entries kept in their exact pasted wording may need manual edits. Check for remaining citations before deleting a source.','reorder edit citation delete reference change format'),
    question('check for missing citations and verify sources',[
      'In *References*, open *Check citations & references* and inspect the local issues.',
      'Choose an issue to review the passage or record. Correct the source or insert the missing citation.',
      'For an optional online lookup, choose *Verify DOIs* or *Search titles* and compare the returned details with the source.',
    ],'The review shows citation groups, cited entries and issues to investigate.','Online checks send eligible DOIs or titles to Crossref. A missing match alone cannot establish that a source is fabricated.','audit bibliography duplicates broken references validation privacy'),
  ]},
  {name:'Save & recover',questions:[
    question('save my project or save a separate copy',[
      'Choose *Save* or *File → Save*. Pick a location when asked. Keep the .scholardraft.json file for editing.',
      'For a different name or location, choose *File → Save As…*. Check the linked filename in the File menu before the next save.',
      'To branch into another project with its own history, use *File → Duplicate Project*, then save the new copy.',
    ],'Save updates a linked file when available. Some browsers download a new copy each time.','Recent Projects autosaves a local draft. Keep a separate project file for backup or to move to another device.','save as download backup autosave copy duplicate file'),
    question('rename the project or set an academic filename',[
      'Click the filename beside *File*. Turn off *Auto-format* and enter a *Custom Document Filename*.',
      'For the automatic convention, turn *Auto-format* on and enter the track and first author details. Check the output and choose *Done*.',
      'Use *File → Save As…* to put a new filename on disk.',
    ],'The filename settings control the suggested export name.','Edit the actual title on the paper separately. A linked file retains its existing name until you save to a new one.','rename change title'),
    question('return Home and find recent projects',[
      'Choose *File → Save & Exit* or the Home logo. On Home, search for a title or filename under *Recent Projects*.',
      'Click a project to reopen it. Use the pin to keep it near the top. In another paper, use *File → Recent Projects*.',
      'Open the three-dot menu on Home for *Download project*, *Export Word* or *Delete local draft*.',
    ],'Recent projects are stored on this device. Deleting a local draft leaves separately saved files in place.','If a project is missing, check the original browser profile or desktop app and look for a saved project file.','open recent search pin remove delete drafts'),
    question('compare versions or recover an earlier draft',[
      'Open *File → Version History*. To mark a milestone, type a name such as “Before revisions” and choose *Save version*.',
      'Select *Earlier version* and *Compare with*. Review removed and added blocks against the current draft or another snapshot.',
      'Choose *Restore earlier version as new project* and save the restored copy.',
    ],'The original project stays separate. This device keeps up to ten automatic snapshots and the named versions.','A changed draft can be captured every five minutes while open. Save a named version before a large edit.','history revisions backup restore previous undo compare'),
    question('recover after a crash or a failed save',[
      'Reopen the same app or browser profile. Check *Recent Projects* for the most recent recovered draft.',
      'Open it and review the final paragraphs. Check *File → Version History* if any work is missing.',
      'Use *File → Save As…* in a writable folder. If local draft storage is full, save a project file before clearing any storage.',
    ],'Recovery uses available local snapshots. The last few edits may be missing.','Keep copies outside the app, especially for large, image-heavy papers. Check your Downloads folder when a browser saves without a prompt.','lost unsaved error storage power failure autosave crash backup'),
  ]},
  {name:'Review & export',questions:[
    question('check a paper before submission',[
      'Open *File → Manuscript Readiness* or *Outline & Check → Check manuscript*.',
      'Enter optional word and page maximums. Review the groups for missing captions, placeholders, numbering, links and references.',
      'Choose a finding to locate it, make corrections, then reopen the check. Choose *Export report* to keep a copy.',
    ],'The report lists issues for this draft.','Compare the result with the actual submission instructions. The score cannot predict acceptance.','proofread review audit readiness limits journal'),
    question('preview, print or export a PDF',[
      'Choose *View Paper* to review pages without editing tools. Select *Edit Paper* to return.',
      'Check *A4* or *Letter*. Choose *Export → Print / Export PDF*.',
      'On desktop, choose a destination for the PDF. In the browser print dialog, choose a printer or Save as PDF and match the paper size.',
    ],'The output shows the paper without the editing controls.','For duplicate dates or page numbers, turn off the browser’s headers and footers. Check the first and last pages and wide figures before sharing.','print preview pdf download save page breaks'),
    question('export an editable Word file or Markdown',[
      'Save the ScholarDraft project first. Open *Export* and choose *Export Word (.docx)* or *Export Markdown (.md)*.',
      'Open the result in the destination app. Check equations, figure captions, references, headers and page breaks.',
    ],'Word creates a document you can revise. Markdown carries the manuscript in a text-based format.','Word may reflow lines and pages. Keep the project for panel and chart edits, and use a PDF when fixed page layout matters.','docx ms word microsoft markdown convert download file'),
    question('fix unexpected page breaks or export layout changes',[
      'Use *View Paper* and inspect the content just before the gap. Look for a dashed manual break, tall figure or large table row.',
      'Return to *Edit Paper*. Remove an unwanted break or shrink the figure. For a wide table, open *Design* and adjust *Width Span* or *Table width*.',
      'Export again using the same page size. In the print dialog, check scaling and extra margins.',
    ],'The revised layout gives large objects room to fit and reduces avoidable gaps.','Check the exported file as well as the preview. Font availability and printer settings can change pagination.','blank space overflow print cropped clipped troubleshooting page breaks'),
  ]},
  {name:'AI Check',desktop:true,questions:[
    question('check my entire paper for AI writing patterns',[
      'If you started on the web, save your project and open the file in ScholarDraft Desktop.',
      'Open *AI Check* in the editor sidebar. Choose *Sections* and *Standard* for a first check.',
      'Choose *Check paper*. Review the overall signal, skipped passages and *Passage heatmap*. Select a passage heading to find it in the current paper.',
    ],'The report covers eligible English prose. A score describes writing patterns and cannot establish authorship.','Check the coverage before drawing conclusions. Human writing can score high, and generated writing can score low.','ai detector full scan desktop whole manuscript'),
    question('check only selected text, an abstract or one section',[
      'In the editor, select a passage of body text and choose *AI Check → Check selection*. For the abstract, choose *Check abstract*.',
      'For a named section, expand *Check one section*, choose its heading and click *Check section*.',
      'To separate lower-level headings, enable *Show subsections separately* before checking.',
    ],'The report identifies the scope you checked. A passage can score differently when surrounded by the rest of the paper.','If *Check selection* is missing, highlight text in the current paper again. Use at least 80 eligible English words.','highlight selection part paragraph analyze'),
    question('check an external PDF without importing a project',[
      'On desktop Home, drop a PDF on *AI Check* or open it and choose *Choose PDF*. Use a PDF with selectable text up to 50 MB.',
      'Open *Preview extracted text*. Check column order, missing pages and words filtered out.',
      'Choose *Check PDF*. Use *Replace PDF* for another file or *Remove PDF* when finished.',
    ],'The checker analyzes the extracted copy on this device. The original PDF stays unchanged.','If pages are missing, run text recognition on scanned pages first. Use *Import PDF* from Home when you want an editable project.','pdf external scan upload ocr'),
    question('understand skipped passages and low coverage',[
      'Select a gray tile in *Passage heatmap* and read the reason next to the passage.',
      'For short paragraphs, choose *Paragraphs* and enable *Combine adjacent short paragraphs*. Alternatively, use *Sections* and keep short subsections together.',
      'Run the check again. Review the word counts and any remaining skipped passages.',
    ],'A group needs at least 80 words of eligible English prose. Combined paragraphs share a score.','Skipped passages have no score. Check the source text and PDF extraction before treating the report as a review of the entire paper.','too short no score minimum grey not enough words'),
    question('choose Standard, Deep, Hybrid or Enhanced',[
      'Choose *Standard* to check wording and sentence patterns. Choose *Deep* for additional neural analysis. *Hybrid* averages the two scores.',
      'For Deep or Hybrid, use the model download button or *Import Deep ZIP*. Choose the original ZIP without extracting it and wait for verification.',
      'Set *Enhanced draft check* before running the check to include additional comparisons with newer and rewritten drafts.',
    ],'After installation, the models run on this device. Deep analysis may take longer.','For comparisons between drafts, keep settings consistent. *Remove Deep* frees model storage. Standard remains available.','install offline modes privacy'),
    question('interpret scores, uncertain results and flags',[
      'Open *How to read a check*. Below 20 is very low, 20 to below 40 is weak, 40 to below 75 is mixed and 75 to 100 is high.',
      'Open *Why this score?* on a passage to inspect its evidence. Compare the passage scores with the whole-paper calculation.',
      'Use *Stricter flags* to hold weak or conflicting findings for review. Use *Flagged only* to narrow the list.',
    ],'A score of 80 describes signal strength on a 100-point scale. It cannot tell you what fraction of a paper was written by AI. An uncertain result stays unflagged even above 75.','Passages are weighted by length. With at least three eligible sections, the whole paper also contributes. An enhanced match can raise the overall score while individual scores stay unchanged.','percentage probability false positive low high threshold overall score meaning limits'),
    question('review possible rewriting',[
      'Run a fresh check with *Enhanced draft check* on. If *Review possible rewriting* appears, read the examples of repeated openings or phrases within sentences.',
      'In a live paper, choose *Show opening in paper* or *Show phrase in paper* to inspect the context.',
      'Compare with earlier drafts and check whether a repeated structure is appropriate for the material.',
    ],'The review prompt may change a low headline to Uncertain. The prompt itself adds no points.','Routine academic phrasing and human revisions can share these patterns. Consider the drafting history and context.','rewritten paraphrase rewrite review repeated sentences'),
    question('compare reports or paste an earlier draft',[
      'Run a second check with matching mode, scope, grouping and Enhanced settings. Use *Compare reports* to select a compatible earlier report.',
      'For a wording comparison, open *Compare with an earlier draft*, paste the earlier text and choose *Compare drafts*.',
      'Open *Compare matching passages* to see words that stayed in order even when paragraphs moved.',
      'If the new version is at least 20% shorter, look for *Compare numbers in context* or *Compare terms and numbers in context*. Check whether the examples refer to the same claims, groups and units.',
      'Close the comparison to clear the pasted draft.',
    ],'The comparison requires 500 to 20,000 words on each side. It does not change either score.','The number comparison needs both full texts. Older editor reports may contain only excerpts. Pasted text stays out of history and exports. Two authors may use the same sources.','baseline compare revisions changes history previous draft shortened condensed numbers'),
    question('see which sentences raised the paper score',[
      'Check the paper again. Look for *Why the paper score rose* when the comparison across thirds raised the result.',
      'Choose *Show which sentences affected the score*. Use *Cancel analysis* if you want to stop early.',
      'Read the examples and the pattern score with each example omitted. In a live project choose *Show in paper* to inspect the wording.',
    ],'The optional analysis adds evidence to the report and leaves the original score intact.','This option appears for a specific paper-wide match. A result can depend on a pattern across the paper without any single decisive sentence.','explain contribution why score rose analysis'),
    question('highlight sentences and see them in the paper',[
      'In a fresh report, choose *Show sentence highlights*. Select a sentence to see how it affects the signal.',
      'In the editor, choose *Show colors in paper* to see the marks in context. Choose *Clear paper colors* to remove them.',
      'Use *Hide sentence highlights* when finished, or *Export highlighted PDF* for a marked copy.',
    ],'The colors show whether a sentence raises or lowers the measured signal. They do not identify its author.','Local sentence groups and the whole-paper comparison use different context. The highlighted PDF contains the reviewed text.','colour colors heatmap sentences evidence highlights'),
    question('test a sentence or paragraph and undo an edit',[
      'On a current report, choose *Test a paragraph*, *Test a sentence* or the numbered sentence button. Pick the passage you want to try.',
      'Edit the trial copy. Pause for the automatic recheck and read the passage score in context.',
      'Choose *Close test* to discard the trial or *Apply changes* to commit the active edit. Run the full check again after applying.',
      'Use the editor’s *Undo* for a paper edit. For an extracted PDF copy, choose *Undo last edit* before closing or replacing it.',
    ],'A trial stays separate until applied. PDF edits last only for that open copy.','If an edit cannot be matched safely, make it in the editor. Check facts and preserve meaning when trying a clarity suggestion.','rewrite changes trial recheck revisions undo apply'),
    question('keep a report private, bookmark it or export it',[
      'Expand *Check history*. Select a timestamp to reopen a report or use the bookmark icon to keep it on this device.',
      'For a summary choose *Export detailed PDF*. Leave *Include headings and excerpts in PDF* off to omit those details. *Export scores (.csv)* gives scores and metrics without manuscript text.',
      'Review any file before sharing it. To remove a history entry, choose *Delete* and then *Click again*.',
    ],'Unbookmarked reports expire after an hour. Saved reports can contain excerpts, and PDF reports in history can retain complete checked passages.','*Export highlighted PDF* includes reviewed text. Deleting a local history entry leaves any exported files in place.','privacy offline history reports save download bookmark stored data remove'),
  ]},
  {name:'App updates',desktop:true,questions:[
    question('check for updates and install a new desktop version',[
      'Save your work. On Home choose *Check for Updates* or use *File → Check for Updates* in the editor.',
      'If a version is available, choose *Download Update*. Wait for the ready message.',
      'Choose *Restart & Install* when you are ready to close the app.',
    ],'The desktop app restarts to complete the update.','If the updater is unavailable, use *Retry* or open *Releases* to get the installer for your platform.','version upgrade windows linux mac updates'),
  ]},
];
