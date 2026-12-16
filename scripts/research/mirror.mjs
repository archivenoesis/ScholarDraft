import {mkdirSync,writeFileSync} from 'node:fs';
import {downloadModel} from '../../electron/deep-model.cjs';
import spec from '../../src/research/deep-manifest.json' with {type:'json'};

// Keep distribution independent. The site hosts a verified copy of the exact
// model release so browsers can install it without cross-origin redirects.
const bytes=await downloadModel(AbortSignal.timeout(600000));
mkdirSync('release/models',{recursive:true});
writeFileSync('release/models/'+spec.filename,new Uint8Array(bytes));
console.log('Verified',spec.filename,spec.sha256);
