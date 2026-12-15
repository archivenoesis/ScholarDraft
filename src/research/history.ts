import type { Review } from '../components/ResearchResults';

// Local only. Reports can include extracts of private documents.
let database: Promise<IDBDatabase> | undefined;
export async function reviewHistory(project: string, change?: Review | 'clear' | string) {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('scholardraft_checks', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('reports');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
  const db = await database;
  return new Promise<Review[]>((resolve, reject) => {
    const tx = db.transaction('reports', change ? 'readwrite' : 'readonly');
    const store = tx.objectStore('reports');
    const read = store.get(project);
    let reports: Review[];
    read.onsuccess = () => {
      reports = read.result ?? [];
      if (!change) return;
      if (change === 'clear') reports = [];
      else if (typeof change === 'string') reports = reports.filter(r => r.checkedAt !== change);
      else reports.unshift(change);
      if (reports.length) store.put(reports, project);
      else store.delete(project);
    };
    tx.oncomplete = () => resolve(reports);
    tx.onabort = () => reject(tx.error);
  });
}
