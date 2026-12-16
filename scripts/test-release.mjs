// Release checks run without a browser, manuscript samples or a model download.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import manifest from '../engine.json' with { type:'json' };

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
assert.equal(hash('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm'),
  spec.assets['ort-wasm-simd-threaded.wasm'],'Installed inference runtime differs from model release');

function checkOutput(root,desktop){
  assert.ok(existsSync(join(root,'index.html')));
  let included=false;
  for(const path of readdirSync(root,{recursive:true})) {
    assert.doesNotMatch(path,/(^|[\\/])models($|[\\/])|\.(onnx|sdmodel|wasm|zip|map|mjs)$/i);
    if(!/\.(html|js)$/i.test(path)) continue;
    const content=readFileSync(join(root,path),'utf8');
    const checker=content.includes('Research AI Check')||content.includes(manifest.standard.sha256);
    if(!desktop){
      assert.equal(checker,false,'AI Check payload in '+path);
      assert.doesNotMatch(content,/english-v2\.sdmodel|scholardraft-deep-en-|\.sdmodel\?inline|ResearchPanel-|Download Deep|Repeated evidence at different passage lengths/i);
    }
    if(checker&&content.includes('data:')&&content.includes('English v2 · On device')&&content.length>manifest.standard.bytes)included=true;
  }
  assert.equal(included,desktop,'Unexpected bundled model state for '+root);
}
if(process.argv.includes('--desktop')){
  checkOutput('dist-desktop',true);
  assert.ok(existsSync('electron/deep-model.cjs'));
  console.log('Verified integrated desktop bundle',tag);
}else if(process.argv.includes('--pages')){
  assert.ok(existsSync('dist-pages/editor/index.html'));
  checkOutput('dist-pages',false);
  console.log('Verified engine-free public pages and editor',tag);
}else{
  checkOutput('dist',false);
  console.log('Verified engine-free web editor',tag);
}
