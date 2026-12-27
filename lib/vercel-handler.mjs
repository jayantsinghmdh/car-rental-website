import {makeHandler} from './adapter.mjs';
import {getDatabase} from './database.mjs';
export const handler=path=>({fetch:makeHandler(path,getDatabase,()=>process.env.ADMIN_PASSWORD)});
