export type Status = 'active'|'idle'|'completed'|'failed'|'pending'|'interrupted'|'recovering'|'unavailable';
export interface Agent {id:string;name:string;responsibility:string;status:Status;currentTask:string|null;lastActivity:string|null;completed:number|null;failed:number|null;handoffs:string[]}
export interface Issue {id:string;number:number;title:string;repository:string;priority:'critical'|'high'|'medium'|'low';labels:string[];agent:string;status:Status;history:string[]}
export interface Log {id:string;timestamp:string;runId:string;agent:string;taskId:string;type:string;message:string;severity:'info'|'warning'|'error'}
export interface Step {id:string;label:string;status:Status;handoff?:string;attempts?:number}
export interface Quality {gate:string|null;lastAnalysis:string|null;bugs:number|null;smells:number|null;coverage:number|null;duplications:number|null;issues:number|null;url:string|null}
export interface Recovery {runId:string|null;checkpoint:string|null;completed:number|null;pending:number|null;interruptedTask:string|null;status:string|null;timestamp:string|null;events:string[]}
export interface Report {start:string|null;end:string|null;durationSeconds:number|null;completed:number|null;failed:number|null;pending:number|null;handoffs:string[];quality:string|null;recovery:string[];problems:string[];nextActions:string[]}
export interface Snapshot {runId:string|null;status:Status;startedAt:string|null;endedAt:string|null;durationSeconds:number|null;agents:Agent[];issues:Issue[];logs:Log[];steps:Step[];quality:Quality;recovery:Recovery;report:Report|null;activity:{label:string;completed:number;failed:number}[];timeline:{time:string;events:number}[];capabilities:{start:boolean;stop:boolean;resume:boolean;logExport:boolean;reportExport:boolean}}
