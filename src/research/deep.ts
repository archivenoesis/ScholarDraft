import spec from './deep-manifest.json';
import type { NeuralResult } from './neural';
import InferenceWorker from './inference.worker?worker&inline';
import {invalid,verifyDeep} from './deepStore';
export {verifyDeep,deepStore} from './deepStore';

export const deepURL='https://github.com/'+spec.repo+'/releases/download/'+spec.tag+'/'+spec.filename;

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
  throw Error('Open the desktop app to download Deep, or import a verified ZIP.');
}

export async function startDeep(bytes:ArrayBuffer|undefined,signal:AbortSignal){
  // Trial edits load the installed package inside the worker so the editor
  // need not handle a 100 MB buffer each time the user pauses.
  if(bytes)await verifyDeep(bytes);
  signal.throwIfAborted();
  const worker=new InferenceWorker();
  const stop=()=>worker.terminate();
  signal.addEventListener('abort',stop,{once:true});
  const run=(message:{bytes:ArrayBuffer}|{loadStored:true}|{text:string},progress?:(n:number,total:number)=>void)=>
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
  try {await run(bytes?{bytes}:{loadStored:true});}catch(e){stop();throw e;}
  return {analyze:(text:string,progress:(n:number,total:number)=>void)=>run({text},progress),
    close:()=>{stop();signal.removeEventListener('abort',stop);}};
}
