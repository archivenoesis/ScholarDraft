import spec from './deep-manifest.json';

export const invalid='The package does not match Deep English '+spec.version+'. Import the original ZIP without extracting it.';

export async function verifyDeep(bytes:ArrayBuffer) {
  if (bytes.byteLength!==spec.bytes) throw Error(invalid);
  if (!globalThis.crypto?.subtle) throw Error('Use localhost, HTTPS or the desktop app for verified model installation.');
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  if (Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('')!==spec.sha256) throw Error(invalid);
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
