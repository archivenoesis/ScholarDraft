const { app, Menu } = require('electron');

function enableSpelling(win) {
  const contents = win.webContents;
  const session = contents.session;
  // macOS detects spelling languages automatically.
  if (process.platform !== 'darwin') {
    const supported = session.availableSpellCheckerLanguages;
    const languages = session.getSpellCheckerLanguages();
    if (!languages.length) {
      const preferred = app.getPreferredSystemLanguages().find(code => supported.includes(code));
      if (preferred) languages.push(preferred);
    }
    if (!languages.some(code => /^en(-|$)/i.test(code)) && supported.includes('en-US')) {
      languages.push('en-US');
    }
    if (languages.length) session.setSpellCheckerLanguages(languages);
  }

  contents.on('context-menu', (_event, params) => {
    const { isEditable, editFlags, misspelledWord, dictionarySuggestions = [] } = params;
    if (!isEditable && !params.selectionText) return;
    const items = [];
    if (isEditable && misspelledWord) {
      for (const word of dictionarySuggestions.slice(0, 5)) {
        items.push({
          label: word.replaceAll('&', '&&'),
          click: () => contents.replaceMisspelling(word),
        });
      }
      if (!dictionarySuggestions.length) items.push({ label: 'No spelling suggestions', enabled: false });
      items.push(
        { label: 'Add to Dictionary', click: () => session.addWordToSpellCheckerDictionary(misspelledWord) },
        { type: 'separator' },
      );
    }
    if (isEditable) {
      items.push(
        { role: 'undo', enabled: editFlags.canUndo },
        { role: 'redo', enabled: editFlags.canRedo },
        { type: 'separator' },
        { role: 'cut', enabled: editFlags.canCut },
      );
    }
    items.push({ role: 'copy', enabled: editFlags.canCopy });
    if (isEditable) items.push({ role: 'paste', enabled: editFlags.canPaste });
    items.push({ role: 'selectAll', enabled: editFlags.canSelectAll });
    Menu.buildFromTemplate(items).popup({ window: win });
  });
}

module.exports = { enableSpelling };
