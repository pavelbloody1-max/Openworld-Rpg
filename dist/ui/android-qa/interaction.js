import {openScopedActionController} from './scoped-action.js';
import {boundedItems,boundedCursor,boundedQuery,boundedContext,boundedJSON,inspectPage} from './data-budget.js';
// Proposed UI-only contract. No engine, storage, network or secret access.
const kinds = Object.freeze({narration:'Повествование', hero:'Герой', npc:'Персонаж', event:'Событие', notice:'Уведомление'});
const states = Object.freeze({idle:'Готово к вводу', pending:'Обработка…', confirmed:'Ход подтверждён', rejected:'Действие отклонено', retryable:'Можно повторить запрос', unknown:'Результат не подтверждён. Требуется проверка.'});
export const MAX_PAGE_SIZE = 50;

// submit receives the same operationId on explicit, backend-authorized retry.
// A thrown exception is ambiguous, not evidence that the operation was rejected.
export function createActionController(options) {
  if (options?.context !== undefined) return openScopedActionController(options);
  // Legacy isolated contract retained for the original regression suite only.
  // Production wiring must supply context, store, lookup and getContext.
  const {submit,newId}=options;
  if (typeof submit !== 'function' || typeof newId !== 'function') throw new TypeError('Dependencies required');
  let draft = '', operation = null, status = 'idle';
  function snapshot() { return Object.freeze({draft, status, message:states[status], operationId:operation?.operationId ?? null}); }
  function edit(value) {
    if (!['pending','unknown','retryable'].includes(status)) {
      draft = String(value); status = 'idle'; operation = null;
    }
    return snapshot();
  }
  async function send({retry = false} = {}) {
    if (status === 'pending' || status === 'unknown') return snapshot();
    if (retry ? status !== 'retryable' : status === 'retryable' || !draft.trim() || status === 'confirmed') return snapshot();
    if (!retry) {
      const operationId = newId();
      if (typeof operationId !== 'string' || !operationId.trim()) throw new TypeError('Invalid operation ID');
      operation = Object.freeze({operationId, text:draft});
    }
    status = 'pending';
    try {
      const result = await submit(operation);
      if (!result || result.operationId !== operation.operationId) status = 'unknown';
      else if (result.status === 'confirmed') { status = 'confirmed'; draft = ''; }
      else if (result.status === 'rejected') status = 'rejected';
      else if (result.status === 'retryable' && result.safeToRetry === true) status = 'retryable';
      else status = 'unknown';
    } catch { status = 'unknown'; }
    return snapshot();
  }
  // Only a trusted backend reconciliation may unlock an ambiguous operation.
  function reconcile(result) {
    if (status !== 'unknown' || result?.operationId !== operation?.operationId) return snapshot();
    if (result.status === 'confirmed') { status = 'confirmed'; draft = ''; }
    else if (result.status === 'rejected') status = 'rejected';
    else if (result.status === 'retryable' && result.safeToRetry === true) status = 'retryable';
    return snapshot();
  }
  return Object.freeze({edit, send, reconcile, snapshot});
}

// The caller must pass already-authorized records. This is not an authorization layer.
// Only explicit confirmed records, allowlisted kinds and public fields are rendered.
export function renderNarrativePage(container, items, {openDetail}={}) {
  if (!boundedItems(items)) throw new RangeError('Invalid page size or data budget');
  const doc = container.ownerDocument;
  const fragment = doc.createDocumentFragment();
  let rendered = 0;
  for (const item of items) {
    if (!item || item.status !== 'confirmed' || !Object.hasOwn(kinds,item.kind) || typeof item.text !== 'string') continue;
    const article = doc.createElement('article');
    article.className = 'iw-narrative-item';
    article.dataset.kind = item.kind;
    const label = doc.createElement('strong');
    label.textContent = item.kind === 'npc' && typeof item.speaker === 'string' && item.speaker ? item.speaker : kinds[item.kind];
    const body = doc.createElement('p');
    body.className = 'iw-narrative-text';
    body.textContent = item.text;
    article.append(label,body);
    if (item.detailAvailable===true && typeof item.id==='string' && /^[A-Za-z0-9_:-]{1,100}$/.test(item.id) && typeof openDetail==='function') {
      const button=doc.createElement('button');button.type='button';button.className='iw-qa-button';button.textContent='Открыть текст по частям';button.addEventListener('click',()=>openDetail(item.id));article.append(button);
    }
    fragment.append(article);
    rendered++;
  }
  container.replaceChildren(fragment);
  return rendered;
}

// Opaque cursor pagination. Discard out-of-order results after screen/hero changes.
export function createPageReader({read, limit = MAX_PAGE_SIZE}) {
  if (typeof read !== 'function' || !Number.isInteger(limit) || limit < 1 || limit > MAX_PAGE_SIZE) throw new TypeError('Invalid reader');
  let generation = 0;
  function invalidate() { generation++; }
  async function load({cursor = null, contextId, query = '', revision, filters} = {}) {
    if (!boundedContext(contextId)) throw new TypeError('Context required');
    const ticket = ++generation;
    if (!boundedCursor(cursor)||!boundedQuery(query)||revision!==undefined&&(!Number.isSafeInteger(revision)||revision<0)||filters!==undefined&&!boundedJSON(filters,{maxBytes:4096})) return {status:'error'};
    try {
      const result = await read({cursor,contextId,query,limit,...(revision===undefined?{}:{revision}),...(filters===undefined?{}:{filters})});
      if (ticket !== generation) return {status:'stale'};
      return inspectPage(result,{contextId,limit,revision});
    } catch { return {status:ticket === generation ? 'error' : 'stale'}; }
  }
  return Object.freeze({load,invalidate});
}
