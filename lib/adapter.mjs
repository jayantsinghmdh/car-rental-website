import {createHash,timingSafeEqual} from 'node:crypto';
import worker from '../worker/index.js';

export function makeDatabase(client) {
  function prepared(sql,args=[]) {
    return {
      bind(...values){return prepared(sql,values)},
      all:async()=>({results:(await client.execute({sql,args})).rows}),
      run:async()=>({meta:{changes:Number((await client.execute({sql,args})).rowsAffected)}})
    };
  }
  return {prepare:sql=>prepared(sql)};
}
const reply=(error,status)=>new Response(JSON.stringify({error}),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
const digest=s=>createHash('sha256').update(s).digest();
export function authorized(req,password){
  if(typeof password!=='string'||password.length<24)return false;
  const h=req.headers.get('authorization')||'';
  return h.startsWith('Bearer ')&&timingSafeEqual(digest(h.slice(7)),digest(password));
}
export function makeHandler(path,getDatabase,getPassword){
  return async req=>{
    const url=new URL(req.url);
    if(path.startsWith('/api/admin')&&!authorized(req,getPassword())) return reply('Admin access denied. Enter the correct admin password.',401);
    if(req.method!=='GET'&&req.headers.get('origin')&&req.headers.get('origin')!==url.origin)return reply('Invalid origin',403);
    try {
      if(req.method!=='GET'&&req.headers.has('content-length')&&Number(req.headers.get('content-length'))>16384)return reply('Request too large',413);
      url.pathname=path;
      const method=req.method;
      let body;
      if(method!=='GET'&&method!=='HEAD'){body=await req.text();if(body.length>16384)return reply('Request too large',413);}
      return await worker.fetch(new Request(url,{method,headers:req.headers,...(body!==undefined?{body}:{})}),{DB:await getDatabase()});
    } catch(e){console.error('DriveGo API configuration or database operation failed:',e?.name);return reply('Database not configured or unavailable. Check the deployment setup.',503)}
  };
}
