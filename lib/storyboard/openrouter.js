const routerOrigin="https://openrouter.ai";

export async function requestOpenRouter(path,body,{key,raw=false,server=false}) {
  const url=new URL(path,routerOrigin);
  if(url.origin!==routerOrigin || (!url.pathname.startsWith("/api/v1/")&&url.pathname!=="/api/alpha/decisions")) throw new Error("Invalid OpenRouter endpoint.");
  let response;
  try {
    const endpoint=server?"/api/openrouter?"+new URLSearchParams({path:url.pathname+url.search}):url;
    response=await fetch(endpoint,{method:body?"POST":"GET",headers:{...(server?{}:{Authorization:"Bearer "+key}),...(body?{"Content-Type":"application/json"}:{})},
      body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(raw?180000:150000),redirect:raw?"follow":"error"});
  } catch(error) {
    if(error.name==="TimeoutError") throw new Error("OpenRouter timed out. Try again or check the existing video job.");
    throw new Error("Could not reach OpenRouter. Check the connection and your browser’s network settings.");
  }
  if(raw&&response.ok) return response;
  const payload=await response.json().catch(()=>null);
  if(!response.ok||payload?.error) {
    const message=payload?.error?.message || (typeof payload?.error==="string"?payload.error:"");
    throw new Error("OpenRouter "+response.status+(message?" · "+message.slice(0,500):""));
  }
  if(!payload) throw new Error("OpenRouter returned an unreadable response.");
  return payload;
}
