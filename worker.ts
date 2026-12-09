import {getPool} from './lib/db.ts';
import {runOne} from './lib/jobs.ts';
let stopping=false;
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{stopping=true;});
async function cycle(){
 while(!stopping){
  try{
   const r=await runOne();
   if(r.result!=='idle')console.log(JSON.stringify({component:'billing-worker',at:new Date().toISOString(),...r}));
   if(r.result==='idle')await new Promise(r=>setTimeout(r,1000));
  } catch {
   console.error(JSON.stringify({component:'billing-worker',at:new Date().toISOString(),result:'database_error'}));
   await new Promise(r=>setTimeout(r,3000));
  }
 }
 await getPool().end();
}
await cycle();
