// Release checks run without a browser, manuscript samples or a model download.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import './install-engine.mjs';
import {MODEL_FILE,MODEL_HASH,MODEL_BYTES} from '../src/research/install.ts';

const json=path=>JSON.parse(readFileSync(path,'utf8'));
const hash=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
const pkg=json('package.json');
const tag='v'+pkg.version;
const lock=json('package-lock.json');
assert.equal(lock.version,pkg.version,'Update the npm lockfile version');
assert.equal(lock.packages[''].version,pkg.version);
assert.deepEqual(lock.packages[''].dependencies,pkg.dependencies);
assert.deepEqual(lock.packages[''].devDependencies,pkg.devDependencies);
if(process.env.RELEASE_TAG)assert.equal(process.env.RELEASE_TAG,tag,'App tag must match package version');
const spec=json('src/research/deep-manifest.json');
assert.equal(spec.tag,'model-deep-en-'+spec.version);
assert.equal(hash('models/'+MODEL_FILE),MODEL_HASH,'Unexpected Standard model');
assert.equal(readFileSync('models/'+MODEL_FILE).length,MODEL_BYTES);
assert.equal(hash('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm'),
  spec.assets['ort-wasm-simd-threaded.wasm'],'Installed inference runtime differs from model release');

console.log('Verified',tag,'and pinned offline engine.');
if(process.argv.includes('--desktop')){
  assert.ok(existsSync('dist/index.html'));
  assert.ok(existsSync('electron/deep-model.cjs'));
  assert.ok(!existsSync('dist/models'),'Desktop must exclude optional model downloads');
  assert.ok(!readdirSync('dist',{recursive:true}).some(f=>/\.(onnx|wasm|zip)$/i.test(f)),
    'Desktop build contains a downloadable model or WebAssembly file');
  console.log('Verified lightweight Electron build.');
}
if(process.argv.includes('--pages')){
  const folder='dist-pages/editor';
  assert.ok(existsSync('dist-pages/index.html')&&existsSync(join(folder,'index.html')));
  assert.equal(hash(join(folder,'models',MODEL_FILE)),MODEL_HASH);
  const zip=join(folder,'models',spec.filename);
  if(existsSync(zip))assert.equal(hash(zip),spec.sha256);
  else console.warn('Deep mirror unavailable. Manual ZIP import remains available.');
  console.log('Verified Pages overview, editor and available optional downloads.');
}
