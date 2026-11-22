export function openStorage() {
  return new Promise((resolve,reject)=>{
    const req = indexedDB.open("frameby-studio",1);
    req.onupgradeneeded = ()=>req.result.createObjectStore("board");
    req.onsuccess = ()=>resolve(req.result);
    req.onerror = ()=>reject(req.error);
    req.onblocked = ()=>reject(new Error("Close other Frameby tabs to enable local storage."));
  });
}
export function readStorage(storage) {
  return new Promise((resolve,reject)=>{
    const req=storage.transaction("board").objectStore("board").get("studio");
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
}

export function writeStorage(storage, data) {
  return new Promise((resolve,reject)=>{
    const transaction=storage.transaction("board","readwrite");
    transaction.oncomplete=()=>resolve();
    transaction.onabort=()=>reject(transaction.error??new Error("Local storage could not save the workspace."));
    transaction.objectStore("board").put(data,"studio");
  });
}
