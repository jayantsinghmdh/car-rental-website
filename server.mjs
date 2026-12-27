import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,readFileSync} from 'node:fs';
import worker from './worker/index.js';
import {authorized} from './lib/adapter.mjs';

mkdirSync(new URL('./data/',import.meta.url),{recursive:true});
const db=new DatabaseSync(new URL('./data/drivego.sqlite',import.meta.url));
db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS local_migrations (name TEXT PRIMARY KEY)');
const migration='0000_bookings.sql';
if(!db.prepare('SELECT name FROM local_migrations WHERE name=?').get(migration)){
  db.exec('BEGIN');
  try {
    db.exec(readFileSync(new URL('./drizzle/'+migration,import.meta.url),'utf8'));
    db.prepare('INSERT INTO local_migrations(name) VALUES(?)').run(migration);
    db.exec('COMMIT');
  } catch(error){ db.exec('ROLLBACK'); throw error; }
}
const DB={prepare(sql){return {bind(...args){return {
  all:async()=>({results:db.prepare(sql).all(...args)}),
  run:async()=>({meta:db.prepare(sql).run(...args)})
}},all:async()=>({results:db.prepare(sql).all()})}}};

const host='127.0.0.1',port=Number(process.env.PORT||3000);
createServer(async (req,res)=>{
  try{
    // Local-only demo. Not intended for public deployment.
    let chunks=[],length=0;
    for await(const chunk of req){length+=chunk.length;if(length>65536){res.writeHead(413);res.end('Request too large');return;}chunks.push(chunk)}
    const request=new Request('http://'+host+':'+port+req.url,{
      method:req.method,headers:req.headers,
      ...(req.method==='GET'||req.method==='HEAD'?{}:{body:Buffer.concat(chunks)})
    });
    const response=new URL(request.url).pathname.startsWith('/api/admin')&&!authorized(request,process.env.ADMIN_PASSWORD)?new Response(JSON.stringify({error:'Admin access denied. Enter the correct admin password.'}),{status:401,headers:{'content-type':'application/json'}}):await worker.fetch(request,{DB});
    res.writeHead(response.status,Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  }catch(error){console.error(error);res.writeHead(500);res.end('Server error')}
}).listen(port,host,()=>console.log('DriveGo running at http://'+host+':'+port));
