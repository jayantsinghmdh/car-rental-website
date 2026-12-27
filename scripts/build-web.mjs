import {mkdir,writeFile} from 'node:fs/promises';
import worker from '../worker/index.js';
const response=await worker.fetch(new Request('https://drivego.example/'),{});
if(!response.ok)throw Error('Frontend build failed');
await mkdir(new URL('../public/',import.meta.url),{recursive:true});
await writeFile(new URL('../public/index.html',import.meta.url),await response.text());
console.log('DriveGo frontend built.');
