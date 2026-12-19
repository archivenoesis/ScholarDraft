import {execFileSync} from 'node:child_process';
const files=execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0');
// Explicitly allow editor integration files so newly added engine modules and
// classifier tables cannot slip through just because they have new names.
const editorFiles=new Set([
  'applyTrial.ts','deep-manifest.json','deep.ts','deepStore.ts','history.ts','inference.worker.ts','install.ts',
  'neural.ts','offline.d.mts','passageHighlights.ts','pdf.ts','pdfText.ts','reportPdf.ts',
  'paperEvidence.ts','revisionAdvice.ts','scoreGuide.ts','sections.ts','sentenceImpact.ts','styleSummary.ts',
].map(name=>'src/research/'+name));
const blocked=/^(?:models\/|build\/|coverage\/|output\/|release\/|dist(?:-pages|-desktop)?\/|scripts\/research\/(?!(?:mirror|package-deep)\.mjs$)|HANDOFF\.md|(?:compile|runtime|feature-key)\.mjs$|core\.c$|entry\.ts$)|\.(?:onnx|sdmodel|wasm|safetensors|parquet|jsonl|bundle|zip|map)$/i;
const bad=files.filter(f=>blocked.test(f)||(/^src\/research\//i.test(f)&&!editorFiles.has(f)));
if(bad.length)throw Error('Remove private or generated files from Git: '+bad.join(', '));
console.log('Public source boundary checked.');
