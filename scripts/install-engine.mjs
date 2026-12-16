// Install only the pinned distribution. Never run unverified downloaded code.
import {createHash} from 'node:crypto';
import {existsSync,readFileSync,mkdirSync,writeFileSync,renameSync} from 'node:fs';
import {dirname,join} from 'node:path';
import manifest from '../engine.json' with {type:'json'};

const url='https://github.com/archivenoesis/ScholarDraft/releases/download/'+manifest.tag+'/';
const valid=(bytes,asset)=>bytes.length===asset.bytes&&createHash('sha256').update(bytes).digest('hex')===asset.sha256;
for(const [folder,asset] of [['src/research',manifest.engine],['models',manifest.standard]]){
  const path=join(folder,asset.name);
  if(existsSync(path)&&valid(readFileSync(path),asset))continue;
  if(process.argv.includes('--check'))throw Error('Run npm run engine:install first. Missing or changed '+path);
  let bytes;
  if(process.env.SCHOLARDRAFT_ENGINE_DIR){
    bytes=readFileSync(join(process.env.SCHOLARDRAFT_ENGINE_DIR,asset.name));
  }else{
    const res=await fetch(url+asset.name,{signal:AbortSignal.timeout(120000)});
    if(!res.ok)throw Error('Cannot fetch '+asset.name+' ('+res.status+')');
    bytes=Buffer.from(await res.arrayBuffer());
  }
  if(!valid(bytes,asset))throw Error('Invalid engine asset '+asset.name);
  mkdirSync(dirname(path),{recursive:true});
  const tmp=path+'.'+process.pid+'.tmp';
  writeFileSync(tmp,bytes,{flag:'wx'});
  renameSync(tmp,path);
}
console.log('Verified offline AI Check package',manifest.tag);
