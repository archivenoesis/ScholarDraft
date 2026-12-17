import type {PaperDocumentState} from '../types/paper';

export type Version={project:string; id:string; time:number; name:string};
type Change={paper:PaperDocumentState;name:string}|{remove:string}|'clear';
function signature({lastSavedAt,...content}:PaperDocumentState){
  return JSON.stringify(content);
}

function openVersions(){
  return new Promise<IDBDatabase>((resolve,reject)=>{
    const open=indexedDB.open('scholardraft.versions',2);
    open.onupgradeneeded=event=>{
      const store=event.oldVersion===0
        ? open.result.createObjectStore('versions',{keyPath:'id'})
        : open.transaction!.objectStore('versions');
      store.createIndex('timeline',['project','time','name','id']);
    };
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>resolve(open.result);
  });
}

export async function readVersion(version:Version){
  const db=await openVersions();
  const request=db.transaction('versions').objectStore('versions').get(version.id);
  db.close();
  return new Promise<PaperDocumentState>((resolve,reject)=>{
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
      if(request.result?.project===version.project)resolve(request.result.paper);
      else reject(new Error('Version unavailable'));
    };
  });
}

// The index covers all fields shown in the picker. Never deserialize a whole
// project's images and attachments just to list, prune or delete snapshots.
export async function versions(project:string,change?:Change){
  const db=await openVersions();
  return new Promise<Version[]>((resolve,reject)=>{
    const tx=db.transaction('versions',change?'readwrite':'readonly');
    db.close();
    const store=tx.objectStore('versions');
    const range=IDBKeyRange.bound([project],[project,[]]);
    const read=store.index('timeline').openKeyCursor(range,'prev');
    let list:Version[]=[];
    tx.onabort=()=>reject(tx.error);
    tx.oncomplete=()=>resolve(list);
    read.onsuccess=()=>{
      const cursor=read.result;
      if(cursor){
        const [,time,name,id]=cursor.key as [string,number,string,string];
        if(change==='clear'||(change&&'remove' in change&&change.remove===id))store.delete(id);
        else list.push({project,time,name,id});
        cursor.continue();
        return;
      }
      if(!change||change==='clear'||!('paper' in change))return;
      const insert=()=>{
        const row={project,name:change.name,time:Math.max(Date.now(),(list[0]?.time??0)+1),id:crypto.randomUUID()};
        store.add({...row,paper:change.paper});
        list.unshift(row);
        let automatic=0;
        list=list.filter(item=>{
          if(item.name||++automatic<=10)return true;
          store.delete(item.id);
          return false;
        });
      };
      if(change.name||!list.length)return insert();
      const latest=store.get(list[0].id);
      latest.onsuccess=()=>{
        if(signature(latest.result.paper)!==signature(change.paper))insert();
      };
    };
  });
}
