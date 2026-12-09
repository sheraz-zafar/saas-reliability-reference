import {getPool} from '../../../lib/db.ts';
import {reply} from '../../../lib/http.ts';
export const runtime='nodejs';
export async function GET(){try{await getPool().query('SELECT 1');return reply({status:'ready'});}catch{return reply({status:'unavailable'},503);}}
