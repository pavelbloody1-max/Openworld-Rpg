// Settings belong to the caller, never to the world state or model input.
const error=(code,message)=>Object.assign(new Error(message),{code});
export function createNarrativeProvider(settings,fetcher=globalThis.fetch){
  const {mode,model,key,url}=settings;
  if(!['ollama','llama','cloud'].includes(mode)||typeof model!=='string'||!model.trim()||typeof fetcher!=='function')throw error('configuration','Invalid provider configuration');
  let endpoint;try{endpoint=new URL(url||(mode==='ollama'?'http://127.0.0.1:11434':mode==='llama'?'http://127.0.0.1:8081/v1':''))}catch{throw error('configuration','Invalid provider URL')}
  const local=['localhost','127.0.0.1','[::1]'].includes(endpoint.hostname);
  if(endpoint.username||endpoint.password||endpoint.search||endpoint.hash||(endpoint.protocol!=='https:'&&!(mode!=='cloud'&&local&&endpoint.protocol==='http:')))throw error('configuration','Unsafe provider URL');
  const suffix=mode==='ollama'?'/api/chat':'/chat/completions';const base=endpoint.href.replace(/\/+$/,'');const address=base.endsWith(suffix)?base:base+suffix;
  return async function provider(request,{signal}={}){
    const headers={'Content-Type':'application/json'};if(mode==='cloud'&&key)headers.Authorization='Bearer '+key;
    const body=mode==='ollama'?{model,messages:request.messages,stream:false,think:false,format:'json',options:{num_ctx:8192,num_predict:2000}}:{model,messages:request.messages,stream:false,temperature:0.4,max_tokens:2000,response_format:{type:'json_object'},...(mode==='llama'?{chat_template_kwargs:{enable_thinking:false}}:{})};
    let response;try{response=await fetcher(address,{method:'POST',headers,body:JSON.stringify(body),redirect:'error',signal})}catch{throw error('unavailable','Model unavailable')}
    if(!response.ok)throw error(response.status===429?'rate_limit':'http_error','Model request failed');
    const reader=response.body?.getReader();if(!reader)throw error('invalid_response','Missing model response');
    const decoder=new TextDecoder('utf-8',{fatal:true});let total=0,raw='';
    try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>192000){await reader.cancel();throw error('oversize','Model response too large')}raw+=decoder.decode(value,{stream:true})}raw+=decoder.decode()}finally{reader.releaseLock()}
    let data;try{data=JSON.parse(raw)}catch{throw error('invalid_response','Invalid model envelope')}
    const answer=mode==='ollama'?data.message?.content:data.choices?.[0]?.message?.content;
    if(typeof answer!=='string'||new TextEncoder().encode(answer).length>48000)throw error('invalid_response','Invalid model answer');
    return answer;
  };
}
