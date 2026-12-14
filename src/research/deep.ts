import spec from './deep-manifest.json';
import type { NeuralResult } from './neural';
import InferenceWorker from './inference.worker?worker&inline';

export const deepURL='https://github.com/'+spec.repo+'/releases/download/'+spec.tag+'/'+spec.filename;
const invalid='The package does not match Deep English '+spec.version+'. Import the original ZIP without extracting it.';

export async function verifyDeep(bytes:ArrayBuffer) {
  if (bytes.byteLength!==spec.bytes) throw Error(invalid);
  if (!globalThis.crypto?.subtle) throw Error('Use localhost, HTTPS or the desktop app for verified model installation.');
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  if (Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('')!==spec.sha256) throw Error(invalid);
}

export async function downloadDeep(file:File|undefined,signal:AbortSignal,progress:(n:number)=>void) {
  if (file) {
    if (file.size!==spec.bytes) throw Error(invalid);
    return file.arrayBuffer();
  }
  if (window.scholarDesktop?.downloadDeepModel) {
    const cancel=()=>window.scholarDesktop?.cancelDeepModel?.();
    signal.addEventListener('abort',cancel,{once:true});
    try {return await window.scholarDesktop.downloadDeepModel(progress);}
    finally {signal.removeEventListener('abort',cancel);}
  }
  // GitHub's release redirect doesn't allow browser cross-origin fetches.
  // The web deployment mirrors the pinned ZIP under its own editor path.
  const request={credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',signal} as const;
  const response=await fetch(new URL('./models/'+spec.filename,location.href),request);
  if (!response.ok || !response.body) throw Error('Model download unavailable. Import the ZIP below.');
  const reader=response.body.getReader();
  const buffer=new Uint8Array(spec.bytes);
  let offset=0, last=0;
  while(true) {
    const {done,value}=await reader.read();
    if(done)break;
    if(offset+value.length>spec.bytes) { await reader.cancel(); throw Error(invalid); }
    buffer.set(value,offset);
    offset+=value.length;
    const percent=Math.floor(offset*100/spec.bytes);
    if(percent!==last){progress(percent);last=percent;}
  }
  if(offset!==spec.bytes)throw Error(invalid);
  return buffer.buffer;
}

// Keep the large model on disk until Deep or Hybrid is explicitly run.
export function deepStore(action:'has'|'read'|'remove'|ArrayBuffer):Promise<ArrayBuffer|boolean|undefined>{
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('scholardraft_deep',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('weights');
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
      const db=request.result;
      try {
        const tx=db.transaction('weights',action==='read'||action==='has'?'readonly':'readwrite');
        const store=tx.objectStore('weights');
        const result=action==='has'?store.count('english'):action==='read'?store.get('english')
          :action==='remove'?store.delete('english'):store.put(action,'english');
        tx.oncomplete=()=>resolve(action==='has'?!!result.result:action==='read'?result.result:undefined);
        tx.onabort=()=>reject(tx.error);
      }catch(e){reject(e);}finally{db.close();}
    };
  });
}

export async function startDeep(bytes:ArrayBuffer,signal:AbortSignal){
  await verifyDeep(bytes);
  signal.throwIfAborted();
  const worker=new InferenceWorker();
  const stop=()=>worker.terminate();
  signal.addEventListener('abort',stop,{once:true});
  const run=(message:{bytes:ArrayBuffer}|{text:string},progress?:(n:number,total:number)=>void)=>
    new Promise<NeuralResult>((resolve,reject)=>{
      signal.throwIfAborted();
      const abort=()=>reject(new DOMException('Check cancelled','AbortError'));
      const cleanup=()=>signal.removeEventListener('abort',abort);
      signal.addEventListener('abort',abort,{once:true});
      worker.onmessage=({data})=>{
        if (data.progress) {progress?.(...data.progress as [number,number]);return;}
        cleanup();
        if(data.error)reject(Error(data.error));
        else resolve(data.result);
      };
      worker.onerror=e=>{cleanup();reject(Error(e.message||'Deep Check could not start. Try the desktop app.'));};
      worker.postMessage(message,'bytes' in message?[message.bytes]:[]);
    });
  try {await run({bytes});}catch(e){stop();throw e;}
  return {analyze:(text:string,progress:(n:number,total:number)=>void)=>run({text},progress),
    close:()=>{stop();signal.removeEventListener('abort',stop);}};
}
