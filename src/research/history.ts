import type { Review } from '../components/ResearchResults';

export type HistoryItem = Review & { saved?: boolean; unsavedAt?: number };
export type HistoryChange = Review | string | {save:string;saved:boolean} | {attach:string;evidence:NonNullable<Review['evidence']>};
const hour = 60 * 60 * 1000;
const expires = (item:HistoryItem) => item.saved ? Infinity : (item.unsavedAt ?? Date.parse(item.checkedAt)) + hour;
const timers = new Map<string,number>();

// Keep expiring checks even if the user closes the panel or switches projects.
function schedule(project:string, reports:HistoryItem[]) {
  window.clearTimeout(timers.get(project));
  timers.delete(project);
  const next=reports.reduce((time,item)=>Math.min(time,expires(item)),Infinity);
  if(!Number.isFinite(next))return;
  timers.set(project,window.setTimeout(()=>{
    void reviewHistory(project).then(items=>{
      window.dispatchEvent(new CustomEvent('checks-expired',{detail:{project,items}}));
    }).catch(()=>{});
  },Math.min(hour,Math.max(0,next-Date.now()))));
}

// Local only. Reports can include extracts of private documents.
let database: Promise<IDBDatabase> | undefined;
function openHistory() {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('scholardraft_checks', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('reports');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
  return database;
}

// On launch, resume expiry for every project, including checks made before shutdown.
export async function resumeCheckExpiry() {
  const db=await openHistory();
  const read=db.transaction('reports').objectStore('reports').openCursor();
  read.onsuccess=()=>{
    const cursor=read.result;
    if(!cursor)return;
    schedule(String(cursor.key),cursor.value);
    cursor.continue();
  };
}

export async function reviewHistory(project: string, change?: HistoryChange) {
  const db = await openHistory();
  return new Promise<HistoryItem[]>((resolve, reject) => {
    const tx = db.transaction('reports', 'readwrite');
    const store = tx.objectStore('reports');
    const read = store.get(project);
    let reports: HistoryItem[];
    read.onsuccess = () => {
      const stored:HistoryItem[] = read.result ?? [];
      const now = Date.now();
      reports = stored.filter(item=>expires(item)>now);
      if (!change && reports.length===stored.length) return;
      if (change === 'clear') reports = [];
      else if (typeof change === 'string') reports = reports.filter(r => r.checkedAt !== change);
      else if (change && 'attach' in change) {
        // Do not recreate an expired/deleted report or change its bookmark.
        const item=reports.find(r=>r.checkedAt===change.attach);
        if(item)item.evidence=change.evidence;
      } else if (change && 'save' in change) {
        const item=reports.find(r=>r.checkedAt===change.save);
        if(item && !!item.saved!==change.saved){
          item.saved=change.saved;
          if(item.saved)delete item.unsavedAt;
          else item.unsavedAt=now;
        }
      } else if(change) reports.unshift(change);
      if (reports.length) store.put(reports, project);
      else store.delete(project);
    };
    tx.oncomplete = () => { schedule(project,reports); resolve(reports); };
    tx.onabort = () => reject(tx.error);
  });
}
