import {execFileSync} from 'node:child_process';
const files=execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0');
const blocked=/^(?:models\/|coverage\/|output\/|release\/|dist(?:-pages)?\/|scripts\/research\/(?!(?:mirror|package-deep)\.mjs$)|HANDOFF\.md|src\/research\/(?:offline\.mjs|(?:scoring|metrics|resilience|enhancedReading|review|rewriteProfile|paperContext|documentFeatures)\.ts|contrast\.mjs|.*(?:calibration|comparison|resilience)\.json))|\.(?:onnx|sdmodel|wasm|safetensors|parquet|jsonl|bundle)$/i;
const bad=files.filter(f=>blocked.test(f));
if(bad.length)throw Error('Remove private or generated files from Git: '+bad.join(', '));
console.log('Public source boundary checked.');
