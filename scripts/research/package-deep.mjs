import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {zipSync} from 'fflate';
const spec = JSON.parse(readFileSync('src/research/deep-manifest.json'));
const sha = data => createHash('sha256').update(data).digest('hex');
const base = spec.upstream;
const runtime = 'https://raw.githubusercontent.com/microsoft/onnxruntime/v1.31.1/';
const files = {
  'model_quantized.onnx':base+'transformer/onnx/model_quantized.onnx',
  'tokenizer.json':base+'transformer/tokenizer.json',
  'tokenizer_config.json':base+'transformer/tokenizer_config.json',
  'ort-wasm-simd-threaded.wasm':'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm',
  'UPSTREAM.md':base+'README.md',
  'ORT-LICENSE.txt':runtime+'LICENSE',
  'ORT-NOTICES.txt':runtime+'ThirdPartyNotices.txt',
  'LICENSE-2.0.txt':'node_modules/@huggingface/tokenizers/LICENSE',
};
mkdirSync('coverage/deep',{recursive:true});
mkdirSync('release/models',{recursive:true});
const contents={};
for (const [name,src] of Object.entries(files)) {
  const path = src.startsWith('https:') ? 'coverage/deep/'+name : src;
  if(!existsSync(path) && src.startsWith('https:')){
    const r=await fetch(src);
    if(!r.ok)throw Error(name+' HTTP '+r.status);
    const bytes=Buffer.from(await r.arrayBuffer());
    if(sha(bytes)!==spec.assets[name]) throw Error('Unexpected download hash for '+name);
    writeFileSync(path,bytes);
  }
  contents[name]=readFileSync(path);
  if(sha(contents[name])!==spec.assets[name])throw Error('Integrity check failed for '+name);
}
contents['NOTICE.txt']=Buffer.from([
  'ScholarDraft Deep Check English '+spec.version,
  'Optional offline data package for a compatible ScholarDraft editor.',
  'Open AI Check, select Deep and import this ZIP without extracting it.',
  'The editor verifies the exact package before opening it.',
  '',
  'The English neural classifier and tokenizer files are unchanged from',
  'zikh/scholarly-detector-v3, revision '+base.split('/').at(-2)+' (Apache-2.0).',
  'https://huggingface.co/zikh/scholarly-detector-v3',
  'See UPSTREAM.md for the original model description. Its benchmark covers',
  'a different pipeline. ScholarDraft uses the transformer component only,',
  'with separate segmentation, scoring and calibration. No upstream endorsement.',
  'ONNX Runtime Web 1.31.1 by Microsoft Corporation is included under the MIT license.',
  'See the accompanying license and notice files.',
  '',
  'Scores measure similarity to example writing. They cannot establish authorship.',
  'False positives and missed AI usage are possible. Never use for disciplinary decisions.',
  '',
].join('\n'));
// Store entries verbatim and pin timestamps so every platform builds identical bytes.
const archive=zipSync(contents,{level:0,mtime:new Date(2000,0,1)});
console.log(spec.filename,archive.length,sha(archive));
if(spec.sha256!==sha(archive)||spec.bytes!==archive.length)throw Error('Unexpected package contents');
const output='release/models/'+spec.filename;
writeFileSync(output,archive);
writeFileSync(output+'.sha256',sha(archive)+'  '+spec.filename+'\n');
