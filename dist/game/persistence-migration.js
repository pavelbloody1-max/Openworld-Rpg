import {canonicalPersistenceBytes} from './persistence-serializer.js';
const validVersion=v=>Number.isSafeInteger(v)&&v>0;
// Trusted, explicit component migrations only. This does not invent legacy data
// or register identity migrations for unknown historical schemas.
export function createPersistenceMigrations({steps=[],validate,maxBytes=128*1024*1024}={}){
  if(typeof validate!=='function')throw new TypeError('validate required');const byVersion=new Map();
  for(const s of steps){if(!validVersion(s.from)||s.to!==s.from+1||!validVersion(s.to)||typeof s.transform!=='function'||byVersion.has(s.from))throw Error('invalid migration step');byVersion.set(s.from,s.transform);}
  const check=(p,v)=>{const result=validate(p,v);if(result===false)throw Error('migration validation rejected');if(result&&typeof result.then==='function'){Promise.resolve(result).catch(()=>{});throw Error('synchronous migration validator required');}};
  const clone=p=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(canonicalPersistenceBytes(p,{maxBytes})));
  return {migrate(source,target){if(!validVersion(source?.version)||!validVersion(target))throw Error('unsupported migration version');if(target<source.version)throw Error('downgrade unsupported');
    let version=source.version,payload=clone(source.payload);check(payload,version);
    while(version<target){const step=byVersion.get(version);if(!step)throw Error('missing migration step');payload=clone(step(payload));version++;check(payload,version);}
    return {version,payload};}};
}
