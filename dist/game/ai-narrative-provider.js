// Settings belong to the caller, never to the world state or model input.
const error=(code,message)=>Object.assign(new Error(message),{code});
const cancelBody=body=>{try{Promise.resolve(body?.cancel()).catch(()=>{})}catch{}};
export function createNarrativeProvider(settings,fetcher=globalThis.fetch){
  const {mode,model,key,url,timeoutMs=90000}=settings;
  if(!['ollama','llama','cloud'].includes(mode)||typeof model!=='string'||!model.trim()||typeof fetcher!=='function'||!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>90000)throw error('configuration','Invalid provider configuration');
  let endpoint;try{endpoint=new URL(url||(mode==='ollama'?'http://127.0.0.1:11434':mode==='llama'?'http://127.0.0.1:8081/v1':''))}catch{throw error('configuration','Invalid provider URL')}
  const local=['localhost','127.0.0.1','[::1]'].includes(endpoint.hostname);
  if(endpoint.username||endpoint.password||endpoint.search||endpoint.hash||(endpoint.protocol!=='https:'&&!(mode!=='cloud'&&local&&endpoint.protocol==='http:')))throw error('configuration','Unsafe provider URL');
  const suffix=mode==='ollama'?'/api/chat':'/chat/completions';const base=endpoint.href.replace(/\/+$/,'');const address=base.endsWith(suffix)?base:base+suffix;
  return async function provider(request,{signal}={}){
    const headers={'Content-Type':'application/json'};if(mode==='cloud'&&key)headers.Authorization='Bearer '+key;
    const body=mode==='ollama'?{model,messages:request.messages,stream:false,think:false,format:'json',options:{num_ctx:8192,num_predict:2000}}:{model,messages:request.messages,stream:false,temperature:0.4,max_tokens:2000,response_format:{type:'json_object'},...(mode==='llama'?{chat_template_kwargs:{enable_thinking:false}}:{})};
    const abort=new AbortController();let reader,response,timer,aborted,completed=false;
    const onCancel=()=>abort.abort('cancelled');
    const abortCode=()=>abort.signal.reason==='timeout'?'timeout':'cancelled';
    const abortError=()=>error(abortCode(),'Model request interrupted');
    const interrupt=new Promise((_,reject)=>{aborted=()=>{try{Promise.resolve(reader?.cancel()).catch(()=>{})}catch{}reject(abortError())};abort.signal.addEventListener('abort',aborted,{once:true})});
    // Observe rejection even if already aborted before the first fetch.
    interrupt.catch(()=>{});
    try{
      if(signal?.aborted)onCancel();else signal?.addEventListener('abort',onCancel,{once:true});
      timer=setTimeout(()=>abort.abort('timeout'),timeoutMs);
      if(abort.signal.aborted)throw abortError();
      try{
        const pending=Promise.resolve().then(()=>fetcher(address,{method:'POST',headers,body:JSON.stringify(body),redirect:'error',signal:abort.signal}));
        pending.then(r=>{if(abort.signal.aborted)cancelBody(r?.body)},()=>{});
        response=await Promise.race([pending,interrupt]);
      }catch{throw abort.signal.aborted?abortError():error('unavailable','Model unavailable')}
      if(!response||response.redirected)throw error('invalid_response','Invalid model response');
      if(!response.ok)throw error(response.status===429?'rate_limit':'http_error','Model request failed');
      reader=response.body?.getReader();if(!reader)throw error('invalid_response','Missing model response');
      const decoder=new TextDecoder('utf-8',{fatal:true});let total=0,raw='';
      try{
        while(true){const {done,value}=await Promise.race([reader.read(),interrupt]);if(abort.signal.aborted)throw abortError();if(done)break;total+=value.byteLength;if(total>192000)throw error('oversize','Model response too large');raw+=decoder.decode(value,{stream:true})}
        raw+=decoder.decode();completed=true;
      }catch(e){if(abort.signal.aborted)throw abortError();if(e?.code==='oversize')throw e;throw error('invalid_response','Invalid model response stream')}
      let data;try{data=JSON.parse(raw)}catch{throw error('invalid_response','Invalid model envelope')}
      const answer=mode==='ollama'?data?.message?.content:data?.choices?.[0]?.message?.content;
      if(typeof answer!=='string')throw error('invalid_response','Invalid model answer');
      if(new TextEncoder().encode(answer).length>48000)throw error('oversize','Model answer too large');
      try{JSON.parse(answer)}catch{throw error('invalid_response','Invalid model JSON')}
      return answer;
    }finally{
      clearTimeout(timer);signal?.removeEventListener('abort',onCancel);abort.signal.removeEventListener('abort',aborted);
      if(reader){if(!completed){try{Promise.resolve(reader.cancel()).catch(()=>{})}catch{}}reader.releaseLock()}
      else if(response)cancelBody(response.body);
    }
  };
}
