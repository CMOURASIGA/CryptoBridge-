export type OfflineIntent={id:string;pair:'BTC-BRL';side:'BUY'|'SELL';units:number;limitCents:number};
export type OfflineOrder={intent:OfflineIntent;state:'PENDING'|'UNCERTAIN'|'PARTIAL'|'FILLED'|'REJECTED';filled:number};
export type OfflineJournal={version:1;stopped:boolean;orders:OfflineOrder[];cycle?:unknown};
export class FictionalAdapter {
 constructor(scenario?:string);
 readonly submitCount:number;
}
export function openOfflineEngine(options:{dir:string;enabled?:boolean;adapter:FictionalAdapter}):Promise<{
 snapshot():OfflineJournal;
 checkpoint(cycle:unknown):Promise<void>;
 submit(intent:OfflineIntent):Promise<OfflineOrder>;
 reconcile():Promise<OfflineOrder|null>;
 stop():Promise<void>;
 close():Promise<void>;
}>;
