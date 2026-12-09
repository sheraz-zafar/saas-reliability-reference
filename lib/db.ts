import pg from 'pg';
import type {PoolClient} from 'pg';
const {Pool}=pg;
let pool: InstanceType<typeof Pool>|undefined;
export function getPool(){return pool??=new Pool({connectionString:process.env.DATABASE_URL,max:8,connectionTimeoutMillis:3000,idleTimeoutMillis:10000,statement_timeout:10000});}
export async function transaction<T>(run:(db:PoolClient)=>Promise<T>):Promise<T>{
 const db=await getPool().connect();
 try {await db.query('BEGIN');const result=await run(db);await db.query('COMMIT');return result;}
 catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{db.release();}
}
