// Offline maintainer step. No public source or URL for the private build.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import expected from '../engine.json' with { type:'json' };

const source = process.env.SCHOLARDRAFT_ENGINE_DIR;
const verifyOnly = process.argv.includes('--check');
if (!verifyOnly && !source) throw Error('Set SCHOLARDRAFT_ENGINE_DIR to the verified private build directory.');
const inputs = [['src/research',expected.engine,'offline.mjs'],['models',expected.standard,'english-v2.sdmodel']];
const files = inputs.map(([folder,asset,name])=>{
  if (asset.name !== name) throw Error('Unexpected asset name');
  const path = join(folder,name);
  const input = verifyOnly ? path : join(source,name);
  if (!existsSync(input)) throw Error('Missing desktop file '+name+'. See RELEASE_GUIDE.md for desktop builds.');
  const bytes = readFileSync(input);
  if (bytes.length!==asset.bytes || createHash('sha256').update(bytes).digest('hex')!==asset.sha256)
    throw Error('Wrong desktop engine version for '+name+'. Check engine.json and your private build.');
  return {path,folder,bytes};
});
if (!verifyOnly) for(const {path,folder,bytes} of files) {
  mkdirSync(folder,{recursive:true});
  const tmp=path+'.'+process.pid+'.tmp';
  writeFileSync(tmp,bytes,{flag:'wx'});
  renameSync(tmp,path);
}
console.log('Verified desktop AI Check',expected.engine.sha256.slice(0,12));
