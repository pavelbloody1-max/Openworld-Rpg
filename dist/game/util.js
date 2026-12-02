export const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
export const cleanText = (value, limit = 180, fallback = '') =>
  typeof value === 'string' ? value.trim().slice(0,limit) || fallback : fallback;
export const normalize = value => String(value ?? '').toLowerCase().replaceAll('ё','е').trim();
export const listText = (values, max = 8, limit = 180) => Array.isArray(values)
  ? values.slice(0,max).map(value=>cleanText(value,limit)).filter(Boolean)
  : cleanText(values, max*limit).split(/[,\n]+/).map(x=>x.trim().slice(0,limit)).filter(Boolean).slice(0,max);
export const byId = (list,id) => list.find(item=>item.id===id);
export function hash(text) {
  let n = 2166136261;
  for (const letter of String(text)) n = Math.imul(n ^ letter.charCodeAt(0), 16777619);
  return n >>> 0;
}
export function random(state) {
  state.rng = (Math.imul(1664525, state.rng) + 1013904223) >>> 0;
  return state.rng / 4294967296;
}

export function textMatches(input, name) {
  const tokens = value => normalize(value).match(/[\p{L}\p{N}-]+/gu) ?? [];
  const query = tokens(input);
  const target = tokens(name);
  return target.length > 0 && target.every(word => query.some(part =>
    part === word || (Math.min(part.length,word.length) >= 4 &&
      part.slice(0,Math.min(part.length,word.length)-1) === word.slice(0,Math.min(part.length,word.length)-1))));
}
