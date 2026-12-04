// Pure, explicit projection to NPC Registry contract 1.0; no allocation or mutations.
const require=(ok,code)=>{if(!ok)throw Object.assign(Error(code),{code})};
const own=(x,k)=>Object.hasOwn(x,k);
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
export const isRegistryId=x=>typeof x==='string'&&/^[a-zA-Z0-9-]{1,80}$/.test(x);
const text=(x,max=400)=>typeof x==='string'&&x.trim().length>0&&x.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(x);
const norm=x=>x.normalize('NFKC').toLowerCase().replaceAll('ё','е').trim().replace(/\s+/gu,' ');
const direct=new Set(['name','race','appearance','occupation','personality','biography','motivation','status','temperament']);
const lists=new Set(['goals','beliefs','fears','preferences']);
const ambiguous={gender:'sex',profession:'occupation',speech:'voice',role:'roleKey',socialPosition:'position'};
// Policy fields are approved by HQ/world, never by the model. Unmapped data is an error, not dropped.
export function toRegistryCandidate(data,policy={}){
  require(obj(data)&&obj(policy),'INCOMPATIBLE_PROFILE');
  require(isRegistryId(data.location),'INCOMPATIBLE_LOCATION');
  const profile={},out={profile,locationId:data.location};
  const assign=(key,value)=>{require(!own(profile,key)||profile[key]===value,'CONFLICTING_PROFILE_FIELDS');profile[key]=value};
  for(const [key,value] of Object.entries(data)){
    if(key==='location')continue;
    if(key==='age'){require(Number.isSafeInteger(value)&&value>=0&&value<=100000,'INCOMPATIBLE_AGE');out.initialAge=value;continue}
    if(key==='significance'){
      const level=typeof value==='number'?value:policy.significance?.[value];
      require(Number.isInteger(level)&&level>=1&&level<=3,'INCOMPATIBLE_SIGNIFICANCE');out.significance=level;continue;
    }
    if(lists.has(key)){
      const values=Array.isArray(value)?value:policy.singleListEntry===true&&typeof value==='string'?[value]:null;
      require(values&&values.length<=40&&Array.from(values).every(v=>text(v))&&new Set(values.map(norm)).size===values.length,'INCOMPATIBLE_LIST');assign(key,[...values]);continue;
    }
    const field=direct.has(key)?key:own(ambiguous,key)&&policy.fields?.[key]===ambiguous[key]?ambiguous[key]:null;
    require(field,'UNMAPPED_PROFILE_FIELD');require(text(value,field==='biography'?2400:400)&&(field!=='name'||!/[\r\n\t]/u.test(value)),'INCOMPATIBLE_TEXT');assign(field,value);
  }
  require(own(profile,'name'),'NAME_REQUIRED');return out;
}
// Caller supplies authoritative lifecycle fields and previously authorized profile projection.
export function fromRegistryView(view,{alive,location,profilePolicy={}}={}){
  require(obj(view)&&isRegistryId(view.id)&&obj(view.profile)&&typeof alive==='boolean'&&isRegistryId(location),'INCOMPATIBLE_VIEW');
  require(view.locationId===undefined||view.locationId===location,'LOCATION_CONFLICT');
  const result={id:view.id,name:view.profile.name,alive,location};require(text(result.name,400),'INCOMPATIBLE_NAME');
  for(const [key,value] of Object.entries(view.profile)){
    if(key==='name')continue;
    if(lists.has(key)){require(Array.isArray(value)&&value.length<=12&&Array.from(value).every(v=>text(v,500)),'INCOMPATIBLE_LIST');result[key]=structuredClone(value);continue}
    if(direct.has(key)){require(text(value,1000),'INCOMPATIBLE_TEXT');result[key]=value;continue}
    const field=Object.keys(ambiguous).find(k=>ambiguous[k]===key&&profilePolicy.fields?.[k]===key);
    if(field){require(text(value,1000),'INCOMPATIBLE_TEXT');result[field]=value}
  }
  if(view.age!==undefined){require(Number.isSafeInteger(view.age)&&view.age>=0&&view.age<=100000,'INCOMPATIBLE_AGE');result.age=view.age}
  if(view.significance!==undefined){require(Number.isInteger(view.significance)&&view.significance>=1&&view.significance<=3,'INCOMPATIBLE_SIGNIFICANCE');const label=profilePolicy.significanceLabels?.[view.significance];if(label!==undefined){require(text(label),'INCOMPATIBLE_SIGNIFICANCE');result.significance=label}else result.significance=view.significance}
  return result;
}
