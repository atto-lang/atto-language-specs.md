// Finite abstract durable request ledger; no transport or runtime refinement claim.
// Two request IDs (sender-scoped), two payload values, two activations.
const N=2, MAX=2;
const initial={epoch:1,active:true,quorum:true,ledger:[-1,-1],effects:[0,0],pending:[null,null]};
const clone=s=>({...s,ledger:[...s.ledger],effects:[...s.effects],pending:s.pending.map(x=>x&&{...x})});
const actions=[...Array.from({length:N},(_,id)=>id).flatMap(id=>[
 ...[0,1].flatMap(payload=>[1,2].map(epoch=>({kind:"receive",id,payload,epoch}))),
 ...[1,2].map(epoch=>({kind:"commit",id,epoch})),{kind:"cancel",id}
]),...["crash","restart","lose","restore"].map(kind=>({kind}))];
function step(s,a,m=""){
 const t=clone(s),i=a.id,p=s.pending[i];
 switch(a.kind){
 case "receive":
  if(!s.active||!s.quorum||a.epoch!==s.epoch)return null;
  if(s.ledger[i]!==-1 && m!=="forget-dedup")return null;
  if(p && m!=="replace-pending")return null;
  t.pending[i]={payload:a.payload,epoch:a.epoch};break;
 case "commit":
  if(!s.active||!s.quorum||!p||((a.epoch!==s.epoch||p.epoch!==a.epoch)&&m!=="stale-token"))return null;
  if(s.ledger[i]!==-1 && m!=="forget-dedup")return null;
  t.effects[i]++; t.ledger[i]=p.payload;t.pending[i]=null;break;
 case "cancel":
  if(!p)return null;t.pending[i]=null;break;
 case "crash":
  if(!s.active)return null;t.active=false;t.pending=[null,null];
  if(m==="volatile-ledger")t.ledger=[-1,-1];break;
 case "restart":
  if(s.active||!s.quorum||s.epoch>=MAX)return null;t.active=true;t.epoch++;break;
 case "lose":if(!s.quorum)return null;t.quorum=false;break;
 case "restore":if(s.quorum)return null;t.quorum=true;break;
 default:throw Error("unknown action");
 }
 return t;
}
function violation(s,a,t){
 for(let i=0;i<N;i++){
  if(s.ledger[i]!==-1&&t.ledger[i]!==s.ledger[i])return "durable identity changed";
  if(t.effects[i]>1)return "duplicate effect";
  if((t.ledger[i]===-1)!==(t.effects[i]===0))return "effect/ledger atomicity";
  if(t.effects[i]!==s.effects[i]&&(!s.quorum||!s.active||a.kind!=="commit"||a.epoch!==s.epoch||s.pending[i]?.epoch!==s.epoch))return "stale commit";
 }
 if(a.kind==="receive"&&s.pending[a.id])return "pending identity overwritten";
 if(!s.quorum&&t.epoch!==s.epoch)return "partition activation";
 return null;
}
function explore(m=""){
 const q=[initial],seen=new Set([JSON.stringify(initial)]);let enabled=0,rejected=0;
 for(let k=0;k<q.length;k++)for(const a of actions){
  const s=q[k],t=step(s,a,m);
  if(!t){rejected++;continue;}
  enabled++;const v=violation(s,a,t);if(v)return {violation:v,states:seen.size,enabled};
  const key=JSON.stringify(t);if(!seen.has(key)){seen.add(key);q.push(t);}
 }
 return {states:seen.size,enabled,rejected};
}
const good=explore();if(good.violation||!good.enabled)throw Error(JSON.stringify(good));
const controls={"forget-dedup":"duplicate effect","volatile-ledger":"durable identity changed","stale-token":"stale commit","replace-pending":"pending identity overwritten"};
for(const [m,want] of Object.entries(controls)){
 const actual=explore(m);if(actual.violation!==want)throw Error(m+" "+JSON.stringify(actual));
}
console.log(JSON.stringify({good,negativeControls:Object.keys(controls).length,bounds:{requestIds:N,payloadValues:2,epochs:MAX}}));
