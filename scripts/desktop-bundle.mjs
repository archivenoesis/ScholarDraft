// Stage a complete, prebuilt desktop renderer for native packaging. No raw
// engine, model files, source, signing material or training data are staged.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync, lstatSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {zipSync,unzipSync} from 'fflate';
import targets from '../electron/desktop-assets.json' with {type:'json'};

const read=p=>readFileSync(p);
const json=p=>JSON.parse(read(p));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const mode=process.argv[2];
const tag='v'+json('package.json').version;
assert.match(tag,/^v\d+\.\d+\.\d+$/);
assert.equal(process.env.RELEASE_TAG || tag,tag);
const repo='archivenoesis/ScholarDraft';
assert.equal(process.env.GITHUB_REPOSITORY || repo,repo);
// A maintainer can keep the entire desktop build outside the public
// checkout. Always use the manifests from this checkout for verification.
const outputRoot=process.env.SCHOLARDRAFT_DESKTOP_BUILD||'.';
const dir=mode==='restore'?'dist-desktop':join(outputRoot,'dist-desktop'), pin='desktop-build.json';
const file='desktop-renderer-'+tag+'.zip';
const stage='staging-desktop-'+tag;
const archive=join(outputRoot,'build',file);
const allowed=name=>/^(?:index\.html|(?:ai-check-notices|chart-and-font-licenses)\.txt|assets\/aistudio\/image_[a-f0-9]+\.png|assets\/[\w.-]+\.(?:js|css|svg|png|jpg|woff2?|ttf))$/.test(name);
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',windowsHide:true}).trim();
function packed(){
  const entries=Object.create(null);
  for(const relative of readdirSync(dir,{recursive:true}).sort()){
    const path=join(dir,relative);
    const stat=lstatSync(path);
    if(stat.isDirectory())continue;
    const name=relative.replaceAll('\\','/');
    assert.ok(allowed(name)&&stat.isFile(),'Unexpected desktop output '+name);
    entries[name]=read(path);
  }
  assert.ok(entries['index.html']&&entries['ai-check-notices.txt']);
  assert.ok(Object.keys(entries).some(k=>/^assets\/ResearchPanel-.*\.js$/.test(k)));
  return Buffer.from(zipSync(entries,{level:6,mtime:new Date(2020,0,1)}));
}
function verify(bytes){
  const expected=json(pin);
  assert.equal(expected.tag,tag);
  assert.equal(expected.engine,json('engine.json').engine.sha256);
  assert.equal(expected.standard,json('engine.json').standard.sha256);
  assert.equal(bytes.length,expected.bytes,'Unexpected desktop archive size');
  assert.equal(hash(bytes),expected.sha256,'Desktop archive digest mismatch');
}
function unpack(bytes,root){
  verify(bytes);
  assert.ok(!existsSync(root),'Use a clean output directory for the desktop application');
  for(const [name,data] of Object.entries(unzipSync(bytes))){
    assert.ok(allowed(name),'Unexpected path in renderer archive');
    const path=join(root,name);
    mkdirSync(dirname(path),{recursive:true});
    writeFileSync(path,data,{flag:'wx'});
  }
}
if(mode==='prepare'){
  const bytes=packed();
  const {engine,standard}=json('engine.json');
  mkdirSync(dirname(archive),{recursive:true});
  writeFileSync(archive,bytes);
  writeFileSync(pin,JSON.stringify({tag,engine:engine.sha256,standard:standard.sha256,bytes:bytes.length,sha256:hash(bytes)},null,2)+'\n');
  verify(read(archive));
  console.log('Prepared desktop renderer for',tag,'and pinned its digest. Keep build/ local.');
}else if(mode==='verify'){
  verify(read(archive));
  verify(packed());
  console.log('Verified desktop renderer and archive');
}else{
  assert.ok(['stage','restore','finish'].includes(mode),'Expected prepare, verify, stage, restore or finish');
  const token=process.env.GH_TOKEN || execFileSync('gh',['auth','token','--hostname','github.com'],{encoding:'utf8',windowsHide:true}).trim();
  const api='https://api.github.com/repos/'+repo+'/releases';
  async function request(suffix,method='GET',body,raw=false){
    const upload=Buffer.isBuffer(body);
    const url=(upload?api.replace('api.github.com','uploads.github.com'):api)+suffix;
    const res=await fetch(url,{method,headers:{
      'User-Agent':'ScholarDraft-desktop',
      'Authorization':'Bearer '+token,
      'Accept':raw?'application/octet-stream':'application/vnd.github+json',
      ...(body?{'Content-Type':upload?'application/zip':'application/json'}:{})
    },body:upload?body:JSON.stringify(body)});
    if(!res.ok)throw Error(method+' '+suffix+' failed with HTTP '+res.status);
    if(res.status===204)return;
    return raw?Buffer.from(await res.arrayBuffer()):res.json();
  }
  const releases=await request('?per_page=100');
  let draft=releases.find(r=>r.tag_name===stage);
  if(draft)assert.ok(draft.draft&&draft.prerelease&&draft.name===stage,'Refusing to touch an existing release');
  if(mode==='stage'){
    assert.equal(git('status','--porcelain'),'','Commit and push the reviewed editor first');
    assert.equal(git('ls-remote','origin','refs/heads/main').split(/\s/)[0],git('rev-parse','HEAD'),'Push main before staging');
    const bytes=read(archive);
    verify(bytes);
    verify(packed());
    assert.ok(!draft,'A staging draft already exists. Verify or finish it before staging again.');
    draft=await request('','POST',{name:stage,tag_name:stage,target_commitish:git('rev-parse','HEAD'),draft:true,prerelease:true,
      body:'Temporary input for native packaging. Never publish this draft.'});
    assert.ok(draft.draft&&draft.prerelease);
    const asset=await request('/'+draft.id+'/assets?name='+file,'POST',bytes);
    assert.equal(asset.size,bytes.length);
    verify(await request('/assets/'+asset.id,'GET',undefined,true));
    console.log('Verified temporary packaging draft',draft.id,'for',tag);
  }else{
    assert.ok(draft,'Missing staging draft. Run the maintainer staging step first.');
    assert.equal(draft.assets.length,1);
    const [asset]=draft.assets;
    assert.ok(asset.name===file&&asset.state==='uploaded'&&asset.size===json(pin).bytes);
    if(mode==='restore'){
      assert.equal(draft.target_commitish,git('rev-parse','HEAD'),'App tag differs from the staged source commit');
      unpack(await request('/assets/'+asset.id,'GET',undefined,true),dir);
      console.log('Verified desktop renderer for',tag);
    }else{
      const release=releases.find(r=>r.tag_name===tag&&!r.draft&&!r.prerelease);
      assert.ok(release,'Official release missing');
      const published=new Set(release.assets.filter(a=>a.state==='uploaded'&&a.size>0).map(a=>a.name));
      for(const {feed,files} of Object.values(targets)){
        assert.ok(published.has(feed)&&Object.values(files).every(group=>group.some(v=>published.has(v))),'Incomplete desktop release');
      }
      const current=await request('/'+draft.id);
      assert.ok(current.draft&&current.prerelease&&current.tag_name===stage&&current.assets.length===1&&current.assets[0].id===asset.id);
      await request('/'+draft.id,'DELETE');
      console.log('Removed the temporary draft for',tag);
    }
  }
}
