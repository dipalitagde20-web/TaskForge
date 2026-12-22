import type {Snapshot} from './types';
/** Adapter boundary: endpoint paths MUST be confirmed against docs/api-contract.md before enabling live mode. */
const base=import.meta.env.VITE_API_BASE_URL;
export async function loadSnapshot(signal?:AbortSignal):Promise<Snapshot>{
 if(!base) throw new Error('Set VITE_API_BASE_URL to connect to a backend.');
 throwIfUnconfigured();
 const response=await fetch(`${base.replace(/\/$/,'')}/api/dashboard/snapshot`,{signal,headers:{Accept:'application/json'}});
 if(!response.ok) throw new Error(`Backend returned HTTP ${response.status}`);
 const data:unknown=await response.json();
 if(!isSnapshot(data)) throw new Error('Unexpected backend response shape. Check the API contract.');
 return data;
}
function throwIfUnconfigured(){if(import.meta.env.VITE_API_CONTRACT_CONFIRMED!=='true')throw new Error('Live API adapter disabled until docs/api-contract.md is supplied and endpoint mapping is confirmed.');}
type Obj=Record<string,unknown>;
const isObj=(v:unknown):v is Obj=>!!v&&typeof v==='object'&&!Array.isArray(v);
const lists=(v:unknown,keys:string[])=>isObj(v)&&keys.every(k=>Array.isArray(v[k]));
/** Checks every collection the UI iterates, so a partial response shows an error instead of crashing. */
export function isSnapshot(v:unknown):v is Snapshot{
 if(!isObj(v)||!lists(v,['agents','issues','logs','steps','activity','timeline']))return false;
 return typeof v.status==='string'&&isObj(v.quality)&&isObj(v.capabilities)&&lists(v.recovery,['events'])
  &&(v.agents as unknown[]).every(a=>lists(a,['handoffs']))
  &&(v.issues as unknown[]).every(i=>lists(i,['labels','history']))
  &&(v.report===null||lists(v.report,['handoffs','recovery','problems','nextActions']));
}
