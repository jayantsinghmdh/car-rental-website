import {createClient} from '@libsql/client/web';
import {makeDatabase} from './adapter.mjs';
let client;
export function getClient(){
  const url=process.env.TURSO_DATABASE_URL,authToken=process.env.TURSO_AUTH_TOKEN;
  if(!url||!authToken)throw Error('Turso environment variables required');
  if(!client)client=createClient({url,authToken});
  return client;
}
export const getDatabase=()=>makeDatabase(getClient());
