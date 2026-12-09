'use client';
import {useState} from 'react';
import type {FormEvent} from 'react';
type Project={id:string;name:string};
export function Workspace(){
 const [tenant,setTenant]=useState('alpha'),[projects,setProjects]=useState<Project[]>([]),[status,setStatus]=useState('Sign in to view a workspace.'),[role,setRole]=useState(''),[busy,setBusy]=useState(false);
 async function request(path:string,options?:RequestInit){
  const r=await fetch(path,options);const p=await r.json();if(!r.ok)throw new Error(p.error??'request_failed');return p;
 }
 async function run(fn:()=>Promise<void>){setBusy(true);try{await fn();}catch(e){setStatus(e instanceof Error?e.message:'request_failed');}finally{setBusy(false);}}
 const json=(data:unknown)=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
 async function load(){
  setProjects([]);setRole('');
  const r=await request('/api/projects?tenant='+encodeURIComponent(tenant));setProjects(r.projects);setRole(r.role);setStatus(`${r.tenant}: ${r.role} · billing ${r.subscription}`);
 }
 async function login(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=new FormData(e.currentTarget);await run(async()=>{await request('/api/login',json({email:f.get('email'),password:f.get('password')}));await load();});}
 async function add(e:FormEvent<HTMLFormElement>){e.preventDefault();const form=e.currentTarget;const f=new FormData(form);await run(async()=>{await request('/api/projects',json({tenant,name:f.get('project')}));form.reset();await load();});}
 return <section aria-labelledby="sandbox"><h2 id="sandbox">Workspace sandbox</h2>
  <div className="columns"><form onSubmit={login}><label>Email<input name="email" type="email" autoComplete="username" required /></label><label>Password<input name="password" type="password" autoComplete="current-password" required /></label><button disabled={busy}>Sign in</button></form>
  <div><label>Workspace<select value={tenant} disabled={busy} onChange={e=>{setTenant(e.target.value);setProjects([]);setRole('');setStatus('Load the selected workspace.');}}><option value="alpha">Alpha</option><option value="beta">Beta</option></select></label><div className="actions"><button disabled={busy} onClick={()=>void run(load)}>Load workspace</button><button className="secondary" disabled={busy} onClick={()=>void run(async()=>{await request('/api/login',{method:'DELETE'});setProjects([]);setRole('');setStatus('Signed out.');})}>Sign out</button></div></div></div>
  <p className="live" role="status">{status}</p>
  <h3>Projects</h3><ul>{projects.map(p=><li key={p.id}>{p.name}</li>)}</ul>
  {role!=='viewer'&&role&&<form onSubmit={add}><label>Project name<input name="project" maxLength={120} required /></label><button disabled={busy}>Create project</button></form>}
  {role==='owner'&&<button className="secondary" disabled={busy} onClick={()=>void run(async()=>{const r=await request('/api/billing/checkout',json({tenant}));window.location.assign(r.url);})}>Open Stripe test checkout</button>}
 </section>;
}
