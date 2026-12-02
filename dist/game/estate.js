import { itemIds } from './catalog.js';
import { dayOf, daysInYear } from './time.js';
import { byId } from './util.js';

const noEvent=()=>{};
const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const distinct=values=>new Set(values).size===values.length;
const integer=(value,min=0,max=Number.MAX_SAFE_INTEGER)=>
  Number.isSafeInteger(value)&&value>=min&&value<=max;
const requireThat=(valid,message)=>{if(!valid)throw Error(message);};
const sameValue=(left,right)=>Object.is(left,right)||
  (left!==null&&right!==null&&typeof left==='object'&&typeof right==='object'&&
    Array.isArray(left)===Array.isArray(right)&&(!Array.isArray(left)||left.length===right.length)&&
    Object.keys(left).length===Object.keys(right).length&&
    Object.keys(left).every(key=>Object.hasOwn(right,key)&&sameValue(left[key],right[key])));

export const estatePolicies=['equal','seniority','designated','lineage','custom','testament'];
export const obligationKinds=['personal','voluntary','debt','family','inheritable','office','property'];
const inheritableObligations=['debt','family','inheritable','property'];
export const estateKinships=['child','adopted-child','spouse','grandchild','descendant','parent','adoptive-parent',
  'sibling','grandparent','niece-nephew','aunt-uncle','cousin','non-kin'];
export const estateCustomCategories=[...estateKinships,'relative','adoptive','designated','other'];
export const estateCustomSplits=['equal','seniority','designated','lineage'];

const statutoryOrder=[
  ['child','adopted-child','spouse'],['grandchild','descendant'],['parent','adoptive-parent'],['sibling'],
  ['grandparent'],['niece-nephew'],['aunt-uncle'],['cousin']
];

function peopleIn(state) {
  const people=new Map((state.lineage??[]).map(entry=>[entry.id,entry.profile]));
  for(const person of state.npcs)people.set(person.id,person);
  people.set(state.hero.id,state.hero);
  return people;
}

function relativesOf(state, actor, people) {
  const registry=state.family?.people??{};
  const children=new Map();
  const parents=id=>{
    const person=registry[id];
    return [person?.mother,person?.father,...(person?.adoptive??[])].filter(Boolean);
  };
  for(const id of Object.keys(registry)){
    for(const parent of parents(id)){
      if(!children.has(parent))children.set(parent,[]);
      children.get(parent).push(id);
    }
  }
  const today=dayOf(state.time);
  const birthDay=id=>{
    const person=people.get(id);
    const lastDay=state.succession?.deaths?.[id]?.day??today;
    return person?.birth?.day??lastDay-(person?.age??0)*daysInYear;
  };
  const bySeniority=(a,b)=>birthDay(a)-birthDay(b)||a.localeCompare(b);
  for(const branch of children.values())branch.sort(bySeniority);
  const childrenOf=id=>children.get(id)??[];
  const siblingsOf=id=>[...new Set(parents(id).flatMap(childrenOf))].filter(sibling=>sibling!==id);
  const [mother,father]=[registry[actor.id]?.mother,registry[actor.id]?.father];
  const parentsOfActor=parents(actor.id);
  const siblings=siblingsOf(actor.id);
  const auntsUncles=parentsOfActor.flatMap(siblingsOf);
  const kinship=new Map();
  const assign=(ids,kind)=>{
    for(const id of ids)if(id&&id!==actor.id&&!kinship.has(id))kinship.set(id,kind);
  };
  const latestUnion=(state.family?.unions??[]).filter(union=>union.a===actor.id||union.b===actor.id)
    .sort((a,b)=>a.start-b.start||(a.end??Infinity)-(b.end??Infinity)).at(-1);
  const deathDay=state.succession?.deaths?.[actor.id]?.day??today;
  const spouse=latestUnion&&(latestUnion.end==null||
    (!actor.alive&&latestUnion.cause==='death'&&latestUnion.end===deathDay))?
    (latestUnion.a===actor.id?latestUnion.b:latestUnion.a):null;
  assign([spouse],'spouse');
  const descendants=new Map([[actor.id,0]]);
  const remaining=[actor.id];
  for(let index=0;index<remaining.length;index++){
    const parent=remaining[index];
    const distance=descendants.get(parent)+1;
    for(const id of childrenOf(parent)){
      if(descendants.has(id))continue;
      descendants.set(id,distance);
      remaining.push(id);
      const child=registry[id];
      if(distance===1)assign([id],child.mother===actor.id||child.father===actor.id?'child':'adopted-child');
      else assign([id],distance===2?'grandchild':'descendant');
    }
  }
  assign([mother,father],'parent');
  assign(registry[actor.id]?.adoptive??[],'adoptive-parent');
  assign(siblings,'sibling');
  assign(parentsOfActor.flatMap(parents),'grandparent');
  assign(siblings.flatMap(childrenOf),'niece-nephew');
  assign(auntsUncles,'aunt-uncle');
  assign(auntsUncles.flatMap(childrenOf),'cousin');
  return {kinship,spouse,childrenOf,descendants,bySeniority};
}

function estateContext(state, actorId) {
  const people=peopleIn(state);
  const actor=people.get(actorId);
  requireThat(actor,'Неизвестный владелец наследства.');
  const policy=state.succession?.policy??'designated';
  const custom=state.succession?.custom??{};
  const {kinship,spouse,childrenOf,descendants,bySeniority}=relativesOf(state,actor,people);
  const residents=state.npcs.filter(person=>person.id!==actorId&&person.id!==state.hero.id);
  if(actorId!==state.hero.id)residents.push(state.hero);
  const candidates=residents.sort((a,b)=>bySeniority(a.id,b.id)).map(person=>{
    const relation=kinship.get(person.id)??'non-kin';
    const isMinor=person.age<18;
    const guardian=people.get(state.family?.people?.[person.id]?.guardian);
    return {id:person.id,name:person.name,age:person.age,alive:person.alive,kinship:relation,isMinor,
      guardianId:isMinor&&guardian?.alive&&guardian.age>=18?guardian.id:null,
      eligible:person.alive&&(relation!=='non-kin'||policy==='designated'||policy==='testament'||
        (policy==='custom'&&custom.allowNonKin===true))};
  });
  return {actor,policy,custom,candidates,spouse,childrenOf,descendants};
}

export function estateCandidates(state, actorId=state.hero.id) {
  return estateContext(state,actorId).candidates;
}

function willItems(value) {
  if(value===undefined)return {};
  if(Array.isArray(value)){
    requireThat(Array.from(value).every(id=>itemIds.includes(id)),'Неизвестный предмет в завещании.');
    const items={};
    for(const id of value)items[id]=(items[id]??0)+1;
    return items;
  }
  requireThat(record(value)&&Object.entries(value).every(([id,count])=>itemIds.includes(id)&&integer(count,1)),
    'Некорректный список предметов в завещании.');
  return {...value};
}

function storeWill(state, actor, heirs, fallback, wishes, emit) {
  const will={actorId:actor.id,revision:state.revision,time:state.time,heirs,fallback,wishes};
  (state.wills??={})[actor.id]=will;
  (state.willHistory??=[]).push(structuredClone(will));
  emit('will',actor.name+' обновляет завещание.',actor.location,[actor.id],'private');
  return structuredClone(will);
}

export function setWill(state, input, emit=noEvent) {
  const {actor,policy,custom,candidates}=estateContext(state,state.hero.id);
  requireThat(actor.alive&&actor.age>=18,'Завещание доступно живому совершеннолетнему герою.');
  requireThat(record(input),'Некорректное завещание.');
  const {heirs=[],fallback=[],wishes=''}=input;
  requireThat(Array.isArray(heirs)&&heirs.length<=candidates.length&&Array.isArray(fallback)&&fallback.length<=candidates.length&&
    typeof wishes==='string'&&wishes.length<=600,'Некорректное завещание.');
  const byCandidate=new Map(candidates.map(candidate=>[candidate.id,candidate]));
  const unique=new Set();
  const reserved={};
  const isHeir=id=>{
    const candidate=byCandidate.get(id);
    requireThat(candidate?.alive,'Неизвестный наследник или наследник умер.');
    requireThat(policy!=='custom'||custom.allowNonKin===true||candidate.kinship!=='non-kin',
      'Местные правила требуют родства с наследником.');
    requireThat(!unique.has(id),'Наследник повторяется в завещании.');
    unique.add(id);
    return id;
  };
  const currentHeirs=Array.from(heirs,heir=>{
    requireThat(record(heir),'Некорректный наследник.');
    const id=isHeir(heir.id);
    const weight=heir.weight??1;
    requireThat(integer(weight,1),'Некорректная доля в завещании.');
    const items=willItems(heir.items);
    for(const [item,count] of Object.entries(items)){
      reserved[item]=(reserved[item]??0)+count;
      requireThat(integer(reserved[item],1,actor.inventory[item]??0),'Недостаточно предметов для завещания.');
    }
    return {id,weight,items};
  });
  return storeWill(state,actor,currentHeirs,Array.from(fallback,isHeir),wishes.trim(),emit);
}

const heir=(id,weight=1,items={})=>({id,weight,items});

function statutoryHeirs(candidates, groups=statutoryOrder) {
  for(const group of groups){
    const heirs=candidates.filter(candidate=>group.includes(candidate.kinship)).map(candidate=>heir(candidate.id));
    if(heirs.length)return heirs;
  }
  return [];
}

export function planResidentWill(state, actorId, emit=noEvent) {
  const resident=byId(state.npcs,actorId);
  if(!resident?.alive||resident.age<18||actorId===state.hero.id||Object.hasOwn(state.wills??{},actorId))return null;
  const {candidates}=estateContext(state,actorId);
  const living=candidates.filter(candidate=>candidate.alive&&candidate.kinship!=='non-kin');
  const heirs=statutoryHeirs(living);
  if(!heirs.length)return null;
  const primary=new Set(heirs.map(item=>item.id));
  return storeWill(state,resident,heirs,living.filter(candidate=>!primary.has(candidate.id)).map(candidate=>candidate.id),'',emit);
}

function descendantBranches(context, available) {
  const visited=new Set([context.actor.id]);
  const childrenOf=id=>context.childrenOf(id).flatMap(child=>{
    if(visited.has(child)||context.descendants.get(child)!==context.descendants.get(id)+1)return [];
    visited.add(child);
    if(available.has(child))return [heir(child)];
    const children=childrenOf(child);
    return children.length?[{weight:1,children}]:[];
  });
  return childrenOf(context.actor.id);
}

function firstHeir(nodes) {
  const first=nodes[0];
  return first?.children?firstHeir(first.children):first;
}

function testamentHeirs(will, available) {
  const replacements=(will?.fallback??[]).filter(id=>available.has(id));
  if(!will?.heirs.length)return replacements.length?[heir(replacements[0])]:[];
  let replacement=0;
  return will.heirs.flatMap(item=>{
    if(available.has(item.id))return [heir(item.id,item.weight,item.items)];
    const id=replacements[replacement++];
    return id?[heir(id,item.weight,item.items)]:[];
  });
}

function customMembership(category, custom, appointed) {
  const ordered=custom.order;
  switch(category){
    case 'child':
      return candidate=>candidate.kinship==='child'||
        (!ordered.includes('adopted-child')&&!ordered.includes('adoptive')&&candidate.kinship==='adopted-child');
    case 'parent':
      return candidate=>candidate.kinship==='parent'||
        (!ordered.includes('adoptive-parent')&&!ordered.includes('adoptive')&&candidate.kinship==='adoptive-parent');
    case 'adoptive': return candidate=>['adopted-child','adoptive-parent'].includes(candidate.kinship);
    case 'relative': return candidate=>candidate.kinship!=='non-kin';
    case 'other': return candidate=>candidate.kinship==='non-kin';
    case 'designated': return candidate=>candidate.id===appointed;
    default: return candidate=>candidate.kinship===category;
  }
}

function customHeirs(context, living, appointed, available) {
  const {custom}=context;
  for(const category of custom.order){
    if(custom.split==='lineage'&&category==='child'){
      const branches=descendantBranches(context,available);
      if(branches.length)return branches;
    }
    const members=living.filter(customMembership(category,custom,appointed));
    if(!members.length)continue;
    if(custom.split==='designated')return [heir((members.find(candidate=>candidate.id===appointed)??members[0]).id)];
    if(custom.split==='seniority')return [heir(members[0].id)];
    return members.map(candidate=>heir(candidate.id));
  }
  return [];
}

function allocationPlan(context, living, will, appointed) {
  const {policy,custom,spouse}=context;
  const available=new Set(living.map(candidate=>candidate.id));
  if(policy==='testament'||(policy==='custom'&&custom.testament!==false)){
    const planned=testamentHeirs(will,available);
    if(planned.length)return planned;
  }
  if(policy==='designated'){
    if(available.has(appointed))return [heir(appointed)];
    return statutoryHeirs(living);
  }
  if(policy==='custom'&&custom.order?.length)return customHeirs(context,living,appointed,available);
  if(policy==='lineage'||policy==='seniority'){
    const descendants=descendantBranches(context,available);
    if(policy==='seniority'){
      const eldest=firstHeir(descendants);
      return eldest?[eldest]:statutoryHeirs(living).slice(0,1);
    }
    if(available.has(spouse))descendants.push(heir(spouse));
    if(descendants.length)return descendants;
  }
  return statutoryHeirs(living);
}

function weightedAmounts(total, nodes) {
  const count=BigInt(total);
  const divisor=nodes.reduce((sum,node)=>sum+BigInt(node.weight),0n);
  const shares=nodes.map((node,index)=>{
    const weighted=count*BigInt(node.weight);
    return {index,amount:Number(weighted/divisor),remainder:weighted%divisor};
  });
  const left=total-shares.reduce((sum,share)=>sum+share.amount,0);
  const byRemainder=[...shares].sort((a,b)=>a.remainder===b.remainder?a.index-b.index:a.remainder>b.remainder?-1:1);
  for(const share of byRemainder.slice(0,left))share.amount++;
  return shares.map(share=>share.amount);
}

function distribute(total, nodes, credit) {
  if(!total||!nodes.length)return;
  const quantities=weightedAmounts(total,nodes);
  for(const [index,node] of nodes.entries()){
    const amount=quantities[index];
    if(!amount)continue;
    if(node.children)distribute(amount,node.children,credit);
    else credit(node.id,amount);
  }
}

function allocateAssets(owner, plan, candidates) {
  const unallocated={money:owner.money,inventory:{...owner.inventory},equipment:[...(owner.equipment??[])]};
  const shares=new Map();
  function collect(nodes) {
    for(const node of nodes){
      if(node.children)collect(node.children);
      else shares.set(node.id,{id:node.id,money:0,inventory:{},equipment:[],guardianId:candidates.get(node.id).guardianId});
    }
  }
  collect(plan);
  function bequests(nodes) {
    for(const node of nodes){
      if(node.children){
        bequests(node.children);
        continue;
      }
      for(const [item,count] of Object.entries(node.items)){
        const amount=Math.min(count,unallocated.inventory[item]??0);
        if(!amount)continue;
        shares.get(node.id).inventory[item]=amount;
        unallocated.inventory[item]-=amount;
      }
    }
  }
  if(plan.length){
    bequests(plan);
    distribute(unallocated.money,plan,(id,amount)=>{shares.get(id).money=amount;});
    unallocated.money=0;
    for(const [item,count] of Object.entries(unallocated.inventory)){
      distribute(count,plan,(id,amount)=>{
        const inventory=shares.get(id).inventory;
        inventory[item]=(inventory[item]??0)+amount;
      });
    }
    unallocated.inventory={};
    unallocated.equipment=unallocated.equipment.filter(item=>{
      const recipient=[...shares.values()].find(share=>share.inventory[item]);
      if(!recipient)return true;
      recipient.equipment.push(item);
      return false;
    });
  }
  return {shares:[...shares.values()],unallocated};
}

function previewFor(state, context, {recipientId=null,reason=context.actor.alive?'choice':'death',declined=[]}={}) {
  const {actor,policy,custom,candidates}=context;
  const byCandidate=new Map(candidates.map(candidate=>[candidate.id,candidate]));
  requireThat(['death','transfer','retirement','choice','story'].includes(reason),'Неизвестная причина передачи наследства.');
  requireThat(reason!=='death'||!actor.alive,'Герой ещё жив.');
  requireThat(reason!=='transfer'||actor.alive,'Добровольная передача доступна живому герою.');
  requireThat(recipientId===null||byCandidate.get(recipientId)?.alive,'Неизвестный получатель наследства.');
  requireThat(Array.isArray(declined)&&distinct(declined)&&Array.from(declined).every(id=>byCandidate.has(id)),
    'Неизвестный наследник в списке отказавшихся.');
  const exclusions=new Set(declined);
  const living=candidates.filter(candidate=>candidate.eligible&&!exclusions.has(candidate.id));
  const will=state.wills?.[actor.id];
  const transfer=reason==='death'||reason==='transfer';
  const settings=actor.id===state.hero.id?state.succession:undefined;
  const appointed=settings?.designated??settings?.designatedId??recipientId;
  const plan=transfer?allocationPlan(context,living,will,appointed):[];
  const {shares,unallocated}=allocateAssets(actor,plan,byCandidate);
  const holders=shares.slice().sort((a,b)=>Number(b.id===recipientId)-Number(a.id===recipientId));
  const obligations=transfer?state.obligations.filter(item=>(item.actorId??'hero')===actor.id&&item.status==='open').map(item=>{
    const kind=item.kind??'personal';
    const holder=holders.find(share=>share.id!==item.npc&&!byCandidate.get(share.id).isMinor);
    return {id:item.id,kind,npc:item.npc,detail:item.detail,
      recipientId:inheritableObligations.includes(kind)?holder?.id??null:null};
  }):[];
  const acceptsWill=policy==='testament'||(policy==='custom'&&custom.testament!==false);
  return {actorId:actor.id,revision:state.revision,time:state.time,policy,recipientId,reason,
    declined:[...declined],transfer,shares,unallocated,obligations,
    wishes:transfer&&acceptsWill?will?.wishes??'':''};
}

export function estatePreview(state, options) {
  return previewFor(state,estateContext(state,state.hero.id),options);
}

function commitEstate(state, testator, current, emit) {
  if(!current.transfer||!current.shares.length)return current;
  const credits=current.shares.map(share=>{
    const owner=share.id===state.hero.id?state.hero:byId(state.npcs,share.id);
    const money=owner.money+share.money;
    const inventory={...owner.inventory};
    for(const [item,count] of Object.entries(share.inventory))inventory[item]=(inventory[item]??0)+count;
    requireThat(integer(money)&&Object.values(inventory).every(amount=>integer(amount,1)),
      'Начисление превышает предел имущества наследника.');
    const equipment=share.equipment.length?[...new Set([...(owner.equipment??[]),...share.equipment])]:owner.equipment;
    return {owner,money,inventory,equipment};
  });
  for(const {owner,money,inventory,equipment} of credits){
    Object.assign(owner,{money,inventory});
    if(equipment!==undefined)owner.equipment=equipment;
  }
  Object.assign(testator,structuredClone(current.unallocated));
  const obligations=new Map(state.obligations.map(item=>[item.id,item]));
  for(const {id,recipientId} of current.obligations){
    if(!recipientId)continue;
    const item=obligations.get(id);
    (item.transfers??=[]).push({from:testator.id,to:recipientId,revision:state.revision,time:state.time});
    item.actorId=recipientId;
  }
  const paid=current.shares.filter(share=>share.money||Object.keys(share.inventory).length);
  const recipients=[...new Set([...paid.map(share=>share.id),...current.obligations.map(item=>item.recipientId).filter(Boolean)])];
  if(recipients.length){
    const text='Урегулировано наследство персонажа «'+testator.name+'».';
    emit('inheritance',text,testator.location,[testator.id,...recipients.slice(0,9)],'local');
  }
  return current;
}

export function applyEstate(state, preview, emit=noEvent) {
  const stale='Наследство изменилось. Проверьте доли ещё раз.';
  requireThat(record(preview)&&preview.actorId===state.hero.id&&preview.revision===state.revision&&preview.time===state.time,stale);
  let current;
  try {
    current=estatePreview(state,preview);
  } catch(cause) {
    throw Error(stale,{cause});
  }
  requireThat(sameValue(current,preview),stale);
  return commitEstate(state,state.hero,current,emit);
}

export function settleResidentEstate(state, id, emit=noEvent) {
  if(!state.succession||id===state.hero.id)return null;
  const testator=byId(state.npcs,id);
  if(!testator||testator.alive)return null;
  const preview=previewFor(state,estateContext(state,id),{reason:'death'});
  return commitEstate(state,testator,preview,emit);
}

export function setObligationKind(state, id, kind) {
  const promise=byId(state.obligations,id);
  requireThat(promise?.status==='open'&&(promise.actorId??'hero')===state.hero.id,
    'Изменить вид можно только у открытого обещания текущего героя.');
  requireThat(obligationKinds.includes(kind),'Неизвестный вид обещания.');
  promise.kind=kind;
  return promise;
}

export function validateEstateState(state) {
  const people=peopleIn(state);
  const {wills,willHistory}=state;
  if(wills!==undefined||willHistory!==undefined){
    requireThat(record(wills)&&Array.isArray(willHistory),'Некорректная история завещаний.');
    const latest=new Map();
    let revision=0, time=0;
    for(const will of willHistory){
      requireThat(record(will)&&people.has(will.actorId)&&integer(will.revision,revision,state.revision)&&
        integer(will.time,time,state.time)&&typeof will.wishes==='string'&&will.wishes.length<=600&&
        Array.isArray(will.heirs)&&Array.isArray(will.fallback),'Некорректная запись завещания.');
      const ids=[...will.heirs.map(item=>item?.id),...will.fallback];
      requireThat(distinct(ids)&&ids.every(id=>id!==will.actorId&&people.has(id))&&will.heirs.every(item=>
        record(item)&&integer(item.weight,1)&&record(item.items)&&
        Object.entries(item.items).every(([id,count])=>itemIds.includes(id)&&integer(count,1))),
        'Некорректные наследники в истории завещаний.');
      latest.set(will.actorId,will);
      ({revision,time}=will);
    }
    requireThat(Object.keys(wills).length===latest.size&&
      Object.entries(wills).every(([id,will])=>sameValue(latest.get(id),will)),
      'Действующее завещание расходится с историей.');
  }
  for(const promise of state.obligations){
    const {kind,transfers}=promise;
    requireThat(kind===undefined||obligationKinds.includes(kind),'Некорректный вид обещания.');
    if(transfers===undefined)continue;
    requireThat(Array.isArray(transfers)&&transfers.length>0,'Некорректная передача обещания.');
    let actor=transfers[0]?.from, revision=0, time=promise.time;
    for(const transfer of transfers){
      requireThat(record(transfer)&&people.has(transfer.from)&&people.has(transfer.to)&&transfer.from===actor&&
        transfer.from!==transfer.to&&integer(transfer.revision,revision,state.revision)&&
        integer(transfer.time,time,state.time),'Некорректная история передачи обещания.');
      ({to:actor,revision,time}=transfer);
    }
    requireThat(actor===(promise.actorId??'hero'),'Автор обещания расходится с историей передачи.');
  }
  return true;
}
