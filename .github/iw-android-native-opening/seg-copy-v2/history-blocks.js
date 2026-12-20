// Layout v2 for the opt-in lab copy. Preserve the journal's exact order.
export const HISTORY_BLOCK_ROWS=128;
export const HISTORY_BLOCK_BYTES=1024*1024;
const encoder=new TextEncoder();
// UTF-8 bytes of {"rows":[]} plus commas between entries.
const overhead=11;
export function* historyBlocks(history){
 let rows=[],bytes=overhead;
 for(const entry of history){
  const row=encoder.encode(JSON.stringify(entry)).length;
  if(row+overhead>HISTORY_BLOCK_BYTES)throw Error('history row exceeds block limit');
  if(rows.length===HISTORY_BLOCK_ROWS||bytes+row+(rows.length?1:0)>HISTORY_BLOCK_BYTES){
   yield {rows};rows=[];bytes=overhead;
  }
  bytes+=row+(rows.length?1:0);
  rows.push(entry);
 }
 if(rows.length)yield {rows};
}
export function readHistoryBlock(block){
 if(!block||Object.keys(block).length!==1||!Object.hasOwn(block,'rows')||
    !Array.isArray(block.rows)||block.rows.length<1||block.rows.length>HISTORY_BLOCK_ROWS){
  throw Error('invalid history block');
 }
 return block.rows;
}
