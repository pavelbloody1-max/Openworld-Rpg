// Trusted host dependencies only. No alternative world store or turn executor.
const OP_STATUSES = new Set(['idle','pending','confirmed','rejected','clarification','retryable','unknown']);
const OPEN_STATUSES = new Set(['pending','retryable','unknown']);
const ID_PATTERN = /^[A-Za-z0-9_:-]{1,100}$/;
const idOK = x => typeof x === 'string' && ID_PATTERN.test(x);
const textOK = x => typeof x === 'string' && x.length <= 6000;
const revOK = x => Number.isSafeInteger(x) && x >= 0 && x < Number.MAX_SAFE_INTEGER;
function contextOf(x) {
  if (!x || !idOK(x.campaignId) || !idOK(x.heroId) || !idOK(x.sceneId) || !revOK(x.revision)) throw new TypeError('Invalid action context');
  return Object.freeze({campaignId:x.campaignId,heroId:x.heroId,sceneId:x.sceneId,revision:x.revision});
}
const sameScope = (a,b) => !!a && !!b && a.campaignId===b.campaignId && a.heroId===b.heroId;
const sameContext = (a,b) => sameScope(a,b) && a.sceneId===b.sceneId && a.revision===b.revision;
const copy = x => JSON.parse(JSON.stringify(x));
function operationOf(x, context) {
  if (!x || !idOK(x.operationId) || x.turnId!==x.operationId || !textOK(x.text) || !x.text.trim() || !sameContext(x,context)) throw new TypeError('Invalid operation');
  return Object.freeze({...context,operationId:x.operationId,turnId:x.turnId,text:x.text});
}
function recordOf(x, scope) {
  if (!x || x.version!==1 || !OP_STATUSES.has(x.status) || !textOK(x.draft)) throw new TypeError('Invalid operation record');
  const context=contextOf(x.context);
  if (!sameScope(context,scope)) throw new TypeError('Invalid operation scope');
  const operation=x.operation===null ? null : operationOf(x.operation,context);
  if ((x.status==='idle') !== (operation===null) || (x.status==='confirmed' ? x.draft!=='' : operation && x.draft!==operation.text)) throw new TypeError('Invalid operation state');
  const question=x.question===null ? null : x.question;
  if (x.status==='clarification' ? !textOK(question)||!question.trim() : question!==null) throw new TypeError('Invalid clarification');
  return {version:1,context,draft:x.draft,operation,status:x.status,question};
}

// Envelope is issued by the trusted coordinator, NOT the model or the UI. Durable
// means the receipt was read from the atomic journal or committed transaction.
// A turnId identifies the full turn; proposal operation IDs are internal to that turn.
export function adaptNarrativeResult(operation, envelope, {reconciled=false}={}) {
  const unknown={status:'unknown',question:null};
  if (!envelope || !sameContext(operation,envelope) || envelope.turnId!==operation.turnId) return unknown;
  const result=envelope.result;
  if (!result || typeof result!=='object') return unknown;
  if (result.status==='committed') {
    if (envelope.durable!==true || result.turnId!==operation.turnId || result.revision!==operation.revision+1 || !Array.isArray(result.events) || result.events.length>1000) return unknown;
    for (let i=0;i<result.events.length;i++) if (!Object.hasOwn(result.events,i) || !textOK(result.events[i]?.text)) return unknown;
    return {status:'confirmed',question:null};
  }
  if (!Array.isArray(result.events) || result.events.length!==0) return unknown;
  if (result.status==='clarification' && envelope.noCommit===true && textOK(result.question) && result.question.trim()) return {status:'clarification',question:result.question};
  if (result.status==='rejected' && envelope.noCommit===true) return {status:'rejected',question:null};
  if ((['error','retryable'].includes(result.status)||result.status==='unknown'&&reconciled) && envelope.noCommit===true && envelope.safeToRetry===true) return {status:'retryable',question:null};
  return unknown;
}

// store.read(scope) -> null or {version,record}; store.write(scope,expectedVersion,record)
// -> {version:expectedVersion+1} only after durable CAS. 0 denotes absent record.
// No operation is dispatched before its original text/identity has been durably recorded.
export async function openScopedActionController({context,submit,newId,store,lookup,getContext}) {
  const current=contextOf(context), scope=Object.freeze({campaignId:current.campaignId,heroId:current.heroId});
  if ([submit,newId,store?.read,store?.write,lookup,getContext].some(x=>typeof x!=='function')) throw new TypeError('Trusted dependencies required');
  let version=0, busy=false, attached=true, storageError=false, previousConfirmed=false;
  let record={version:1,context:current,draft:'',operation:null,status:'idle',question:null};
  function isCurrent() { try {return attached && sameContext(current,getContext());} catch {return false;} }
  function snapshot() {
    const displayable=isCurrent() && sameContext(current,record.context);
    // Do not hand old hero/scene text or questions to a newly mounted view.
    return Object.freeze({status:record.status,operationId:record.operation?.operationId??null,draft:displayable?record.draft:'',question:displayable?record.question:null,displayable,busy,storageError,previousConfirmed,context:record.context});
  }
  async function persist(next) {
    record=next;
    try {
      const saved=await store.write(scope,version,copy(record));
      if (!saved || saved.version!==version+1 || !revOK(saved.version)) throw Error('CAS not confirmed');
      version=saved.version;return true;
    } catch { storageError=true; if(record.operation) record={...record,status:'unknown',draft:record.operation.text,question:null}; return false; }
  }
  function apply(outcome) {
    const status=outcome.status==='retryable' && !sameContext(current,record.context) ? 'unknown' : outcome.status;
    return {...record,status,question:status==='clarification'?outcome.question:null,draft:status==='confirmed'?'':record.draft};
  }
  async function advanceConfirmed() {
    if (!storageError && record.status==='confirmed' && !sameContext(current,record.context)) {
      previousConfirmed=true;
      await persist({version:1,context:current,draft:'',operation:null,status:'idle',question:null});
    }
  }
  async function recover() {
    if (busy || storageError || !record.operation || !OPEN_STATUSES.has(record.status)) return snapshot();
    busy=true;
    try {
      let outcome={status:'unknown',question:null};
      try {outcome=adaptNarrativeResult(record.operation,await lookup(record.operation),{reconciled:true});}catch{}
      await persist(apply(outcome));
      await advanceConfirmed();
    } finally {busy=false;}
    return snapshot();
  }
  try {
    const loaded=await store.read(scope);
    if (loaded!==null) {
      if (!loaded || !revOK(loaded.version) || loaded.version===0) throw Error('Invalid technical record');
      record=recordOf(loaded.record,scope);version=loaded.version;
    }
  } catch {storageError=true;record={...record,status:'unknown'};}
  if (OPEN_STATUSES.has(record.status) && !storageError) await recover();
  await advanceConfirmed();
  async function edit(value) {
    if (busy || storageError || !isCurrent() || OPEN_STATUSES.has(record.status)) return snapshot();
    if (!textOK(value)) throw new RangeError('Action exceeds 6000 UTF-16 units');
    previousConfirmed=false;busy=true;
    try {await persist({version:1,context:current,draft:value,operation:null,status:'idle',question:null});}finally{busy=false;}
    return snapshot();
  }
  async function send({retry=false}={}) {
    if (busy || storageError || !isCurrent() || !sameContext(current,record.context)) return snapshot();
    if (retry ? record.status!=='retryable' : record.status!=='idle' || !record.draft.trim()) return snapshot();
    busy=true;
    try {
      const operationId=retry?record.operation.operationId:newId();
      const next=retry?record.operation:operationOf({...current,operationId,turnId:operationId,text:record.draft},current);
      if (await persist({...record,operation:next,status:'pending',question:null})) {
        // A context change while the technical record was being written must not dispatch a new turn.
        if (!isCurrent()) await persist({...record,status:'unknown'});
        else {
          let outcome={status:'unknown',question:null};
          try {outcome=adaptNarrativeResult(next,await submit(next));}catch{}
          await persist(apply(outcome));
        }
      }
    } finally {busy=false;}
    return snapshot();
  }
  // Explicitly start a new draft after a previous non-committed terminal record.
  // Pending/unknown/retryable records remain locked until trusted reconciliation.
  async function startNewDraft({usePrevious=false}={}) {
    if (busy||storageError||!isCurrent()||OPEN_STATUSES.has(record.status)) return snapshot();
    const text=usePrevious?record.draft:'';busy=true;
    try {await persist({version:1,context:current,draft:text,operation:null,status:'idle',question:null});}finally{busy=false;}
    return snapshot();
  }
  // Detachment affects only presentation. An in-flight host transaction continues.
  function detach(){attached=false;}
  return Object.freeze({edit,send,recover,startNewDraft,detach,snapshot});
}
