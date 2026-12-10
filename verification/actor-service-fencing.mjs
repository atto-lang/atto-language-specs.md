// Bounded abstract exclusive-shard lifecycle, not runtime implementation.
// Run: node verification/actor-service-fencing.mjs
const MAX_EPOCH = 3, CAP = 2;
const initial = {epoch:0,owner:-1,drain:false,quorum:true,lease:[0,0],pending:[0,0],writes:0};
const key = s => JSON.stringify(s);
const copy = s => ({...s,lease:[...s.lease],pending:[...s.pending]});
const actions = [
  ...[0,1].flatMap(h => ["activate","admit","complete","cancel"].map(kind=>({kind,h}))),
  ...["drain","retire","revoke","lose","restore"].map(kind=>({kind,h:-1}))
];
function step(s,a,mutant="") {
  const t=copy(s), h=a.h;
  const authority=h>=0 && s.owner===h && s.lease[h]===s.epoch && s.epoch>0;
  switch(a.kind) {
    case "activate":
      if(!s.quorum || s.epoch>=MAX_EPOCH || s.pending[h]!==0 || (s.owner!==-1 && mutant!=="double-activation")) return null;
      t.epoch++; t.owner=h; t.lease[h]=t.epoch; t.drain=false; break;
    case "admit":
      if(!authority || !s.quorum || (s.drain && mutant!=="drain-admission") || (s.pending[h]>=CAP && mutant!=="overflow")) return null;
      t.pending[h]++; break;
    case "complete":
      if(!s.quorum || s.pending[h]===0 || (!authority && mutant!=="stale-commit")) return null;
      t.pending[h]--; t.writes++; break;
    case "cancel":
      if(s.pending[h]===0) return null;
      t.pending[h]--; break;
    case "drain":
      if(!s.quorum || s.owner===-1 || s.drain) return null;
      t.drain=true; break;
    case "retire":
      if(!s.quorum || s.owner===-1 || !s.drain || s.pending[s.owner]!==0) return null;
      t.owner=-1; t.drain=false; break;
    case "revoke":
      if((!s.quorum && mutant!=="partition-revoke") || s.owner===-1) return null;
      t.owner=-1; t.drain=false; break;
    case "lose":
      if(!s.quorum) return null; t.quorum=false; break;
    case "restore":
      if(s.quorum) return null; t.quorum=true; break;
    default: throw Error("unknown action");
  }
  return t;
}
function violation(s,a,t) {
  if(t.pending.some(n=>n<0||n>CAP)) return "mailbox capacity";
  if(t.epoch<s.epoch || t.epoch>MAX_EPOCH) return "epoch monotonicity";
  if(t.owner!==-1 && (t.epoch===0 || t.lease[t.owner]!==t.epoch)) return "owner epoch";
  if(t.drain && t.owner===-1) return "orphan drain";
  if(a.kind==="activate" && s.owner!==-1) return "activation without prior retirement/fence";
  if(a.kind==="admit" && (s.drain || s.owner!==a.h || !s.quorum)) return "admission during drain or no authority";
  if(t.writes!==s.writes && (a.kind!=="complete" || s.owner!==a.h || s.lease[a.h]!==s.epoch || !s.quorum)) return "stale or unfenced commit";
  if(!s.quorum && (s.owner!==t.owner || s.epoch!==t.epoch)) return "partition authority mutation";
  if(a.kind==="retire" && s.pending[s.owner]!==0) return "early retirement";
  return null;
}
// Normalize cumulative writes after checking each transition; total history is unbounded.
function explore(mutant="") {
  const todo=[initial], seen=new Set([key(initial)]); let transitions=0, rejected=0;
  for(let i=0;i<todo.length;i++) for(const a of actions) {
    const s=todo[i], t=step(s,a,mutant);
    if(t===null){rejected++;continue;}
    transitions++;
    const v=violation(s,a,t);
    if(v) return {violation:v,states:seen.size,transitions};
    t.writes=0;
    const k=key(t); if(!seen.has(k)){seen.add(k);todo.push(t);}
  }
  return {states:seen.size,transitions,rejected};
}
const result=explore();
if(result.violation || !result.states || !result.transitions) throw Error(JSON.stringify(result));
const controls={"double-activation":"activation without prior retirement/fence","drain-admission":"admission during drain or no authority","overflow":"mailbox capacity","stale-commit":"stale or unfenced commit","partition-revoke":"partition authority mutation"};
for(const [m,want] of Object.entries(controls)){
  const r=explore(m); if(r.violation!==want) throw Error(m+": "+JSON.stringify(r));
}
console.log(JSON.stringify({model:result,negativeControls:Object.keys(controls).length,bounds:{hosts:2,epoch:MAX_EPOCH,mailbox:CAP}}));
