let database;
function connect() {
  database ||= new Promise((resolve, reject) => {
    const request = indexedDB.open('athletic_director_dynasty', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('career');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return database;
}

export async function load() {
  const db = await connect();
  return new Promise((resolve, reject) => {
    const request = db.transaction('career').objectStore('career').get('active');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function save(state) {
  const db = await connect();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('career', 'readwrite');
    transaction.objectStore('career').put(state, 'active');
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}
