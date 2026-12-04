// Deliberately limited serial transactional model. NOT a browser IndexedDB implementation.
// Models request completion, shared writer ordering, rollback and persisted data across reopens.
const clone=x=>x===undefined?undefined:structuredClone(x);
const cmp=(a,b)=>{if(Array.isArray(a)&&Array.isArray(b)){for(let i=0;i<Math.min(a.length,b.length);i++){const n=cmp(a[i],b[i]);if(n)return n;}return a.length-b.length;}return a<b?-1:a>b?1:0;};
export const keyRange={bound:(lo,hi,openLo=false,openHi=false)=>({matches:k=>(openLo?cmp(k,lo)>0:cmp(k,lo)>=0)&&(openHi?cmp(k,hi)<0:cmp(k,hi)<=0)}),lowerBound:(lo,open=false)=>({matches:k=>open?cmp(k,lo)>0:cmp(k,lo)>=0})};
export function controlledIndexedDB(){
  const databases=new Map();let fault=null;
  function failNext(store,method,error=Error('injected failure'),skip=0){fault={store,method,error,skip};}
  function connect(data){let closed=false;
    return {get objectStoreNames(){return {contains:k=>data.stores.has(k)};},createObjectStore(k){if(data.stores.has(k))throw Error('duplicate store');data.stores.set(k,new Map());},close(){closed=true;},transaction(names,mode){if(closed)throw Error('closed DB');return makeTransaction(data,names,mode);}};
  }
  function makeTransaction(data,names,mode){let local=null,done=false,aborted=false,active=false,error,queue=[],release;
    const predecessor=data.tail;data.tail=new Promise(r=>release=r);
    function abort(e=Error('transaction aborted')){if(done)return;aborted=true;error=e;tx.error=e;}
    function settle(){if(done)return;done=true;if(!aborted&&mode==='readwrite')for(const [k,v] of local)data.stores.set(k,v);if(aborted)tx.onabort?.();else tx.oncomplete?.();release();}
    function step(){if(done||!active)return;if(aborted){for(const [r] of queue){r.error=error;r.onerror?.();}queue=[];settle();return;}
      if(!queue.length){settle();return;}const [r,fn,store,method]=queue.shift();try{if(fault&&fault.store===store&&fault.method===method){if(fault.skip===0){const e=fault.error;fault=null;throw e;}fault.skip--;}
        r.result=method==='cursor'?fn():clone(fn());r.onsuccess?.();}catch(e){r.error=e;abort(e);r.onerror?.();tx.onerror?.();}setImmediate(step);
    }
    function req(store,method,fn){if(done||aborted)throw Error('inactive transaction');const r={};queue.push([r,fn,store,method]);return r;}
    const tx={error:null,abort,objectStore(name){if(!names.includes(name))throw Error('unknown transaction store');const map=()=>local.get(name),key=k=>JSON.stringify(k);
      const entries=r=>[...map().values()].filter(e=>!r||r.matches(e.key)).sort((a,b)=>cmp(a.key,b.key));
      const write=(method,value,k,add=false)=>req(name,method,()=>{if(mode!=='readwrite')throw Error('readonly');if(add&&map().has(key(k)))throw Error('ConstraintError');map().set(key(k),{key:clone(k),value:clone(value)});return k;});
      return {openCursor:range=>{const r={};let rows,index=0;function next(){queue.push([r,()=>{rows??=entries(range);const e=rows[index++];return e?{key:clone(e.key),value:clone(e.value),continue:next}:null;},name,'cursor']);}next();return r;},get:k=>req(name,'get',()=>map().get(key(k))?.value),getKey:k=>req(name,'getKey',()=>map().get(key(k))?.key),add:(v,k)=>write('add',v,k,true),put:(v,k)=>write('put',v,k),delete:k=>req(name,'delete',()=>{if(mode!=='readwrite')throw Error('readonly');map().delete(key(k));}),count:r=>req(name,'count',()=>entries(r).length),getAll:(r,n)=>req(name,'getAll',()=>entries(r).slice(0,n).map(e=>e.value)),getAllKeys:(r,n)=>req(name,'getAllKeys',()=>entries(r).slice(0,n).map(e=>e.key))};
    }};
    predecessor.then(()=>{local=new Map(names.map(k=>[k,clone(data.stores.get(k))]));active=true;setImmediate(step);});return tx;
  }
  return {failNext,databases,open(name,version){const req={};queueMicrotask(()=>{let data=databases.get(name);if(!data){data={version:0,stores:new Map(),tail:Promise.resolve()};databases.set(name,data);}if(version<data.version){req.error=Error('VersionError');req.onerror?.();return;}req.result=connect(data);if(version>data.version){const oldVersion=data.version;req.onupgradeneeded?.({oldVersion});data.version=version;}req.onsuccess?.();});return req;}};
}
