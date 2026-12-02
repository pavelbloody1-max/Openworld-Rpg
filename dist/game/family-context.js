import { familyOf, pairKey } from './kinship.js';
import { byId } from './util.js';

export const familyEventTypes=[
  'household-formed','household-move','household-split','family-care','family-loss',
  'adoption','guardianship','friendship','couple','separation','marriage','divorce','widowhood','family-conflict'
];

export function canSeeEvent(state,event) {
  if(event.scope==='private')return event.witnessed===true;
  if(event.scope==='local')return event.location===state.hero.location||state.hero.visited.includes(event.location);
  return true;
}

export function familyContextFor(state,npcId,history=[]) {
  const personal=state.family?.people[npcId];
  if(!personal)return null;
  const family=familyOf(state,npcId);
  const describe=id=>{
    const npc=byId(state.npcs,id);
    return npc?{id:npc.id,name:npc.name,alive:npc.alive}:null;
  };
  const relevant=[family.mother,family.father,family.spouse,family.guardian,...family.children,...family.adoptiveParents,
    ...family.adoptiveChildren,...family.wards,...family.siblings.map(item=>item.id),...family.formerSpouses];
  const relationships=[...new Set(relevant.filter(Boolean))].slice(0,12).map(id=>({
    ...describe(id),metrics:state.family.bonds[pairKey(npcId,id)]?.metrics??null
  }));
  const events=[];
  for(let i=history.length-1;i>=0&&events.length<6;i--){
    for(const event of history[i].events.filter(item=>item.actors.includes(npcId)&&canSeeEvent(state,item)&&
      (familyEventTypes.includes(item.type)||['birth','growth','coming-of-age','death'].includes(item.type))).reverse()){
      events.push({time:event.time,type:event.type,text:event.text.slice(0,240)});
    }
  }
  return {
    mother:describe(family.mother),father:describe(family.father),spouse:describe(family.spouse),
    children:family.children.slice(0,8).map(describe), adopted:family.adoptiveChildren.slice(0,8).map(describe),
    guardian:describe(family.guardian),maritalStatus:family.maritalStatus,
    home:family.household?byId(state.locations,family.household.location)?.name:null,
    tradition:personal.profile.tradition,culture:personal.profile.culture,relationships,
    obligations:{wards:family.wards.slice(0,8).map(describe),household:family.household?.members.length??0},
    recent:events.slice(0,6)
  };
}

export function knownFamilySummary(state,npcId) {
  if(!state.family)return '';
  const relatives=familyOf(state,npcId);
  const names=ids=>ids.filter(Boolean).map(id=>byId(state.npcs,id)?.name).filter(Boolean).join(', ');
  const details=[
    ['Родители',names([relatives.mother,relatives.father])],
    ['Супруг или супруга',names([relatives.spouse])],
    ['Дети',names([...relatives.children,...relatives.adoptiveChildren])],
    ['Опекун',names([relatives.guardian])]
  ];
  return details.filter(([,value])=>value).map(([label,value])=>label+' — '+value+'.').join(' ');
}
