// Finite abstract request-attempt fencing; no runtime refinement claim.
// Two request IDs, two payloads, two epochs, two non-reused attempt numbers.
const N=2, MAX=2, END=2;
const init={epoch:1,active:true,quorum:true,now:0,req:Array.from({length:N},()=>({bound:-1,seq:0,p:null,committed:false}))};
const actions=[...Array.from({length:N},(_,id)=>id).flatMap(id=>[
 ...[0,1].flatMap(payload=>[1,2].map(deadline=>({kind:"start",id,payload,deadline}))),
 ...[1,2].flatMap(epoch=>[1,2].flatMap(seq=>["finish","cancel"].map(kind=>({kind,id,epoch,seq})))),
 {kind:"expire",id}
]),...["tick","crash","restart","lose","restore"].map(kind=>({kind}))];
function step(s,a,m=""){
 const t={...s,req:s.req.map(r=>({...r,p:r.p&&{...r.p}}))};
 const r=s.req[a.id], u=t.req[a.id], p=r?.p;
 const authority=s.active&&s.quorum;
 const match=p&&p.epoch===a.epoch&&a.epoch===s.epoch&&p.seq===a.seq;
 switch(a.kind){
 case "start":
  if(!authority||p||r.committed||a.deadline<=s.now||
    (r.bound!==-1&&r.bound!==a.payload&&m!=="rebind")||
    (r.seq===MAX&&m!=="reuse"))return null;
  u.bound=a.payload;u.seq=r.seq===MAX?1:r.seq+1;
  u.p={epoch:s.epoch,seq:u.seq,deadline:a.deadline};break;
 case "finish":
  if(!authority||!p||r.committed||(!match&&m!=="stale-finish")||
    (s.now>=p.deadline&&m!=="late-finish"))return null;
  u.committed=true;u.p=null;break;
 case "cancel":
  if(!authority||!p||(!match&&m!=="stale-cancel"))return null;
  u.p=null;break;
 case "expire":
  if(!authority||!p||s.now<p.deadline)return null;
  u.p=null;break;
 case "tick":if(s.now===END)return null;t.now++;break;
 case "crash":if(!s.active)return null;t.active=false;for(const x of t.req)x.p=null;break;
 case "restart":if(s.active||!s.quorum||s.epoch===MAX)return null;t.active=true;t.epoch++;break;
 case "lose":if(!s.quorum)return null;t.quorum=false;break;
 case "restore":if(s.quorum)return null;t.quorum=true;break;
 default:throw Error("unknown action");
 }
 return t;
}
function check(s,a,t){
 for(let i=0;i<N;i++){
  const r=s.req[i],u=t.req[i],p=r.p;
  if(r.bound!==-1&&u.bound!==r.bound)return "identity rebound";
  if(u.seq<r.seq||u.seq>MAX)return "attempt reused";
  if(r.committed&&!u.committed)return "commit lost";
  if(u.p&&(u.p.epoch!==t.epoch||u.p.seq!==u.seq||u.committed||!t.active))return "bad live attempt";
  if(a.id!==undefined&&a.id!==i&&JSON.stringify(r)!==JSON.stringify(u))return "request interference";
  if(!r.committed&&u.committed){
   if(!s.active||!s.quorum||a.kind!=="finish"||!p||a.epoch!==p.epoch||a.seq!==p.seq||a.epoch!==s.epoch)return "stale completion";
   if(s.now>=p.deadline)return "expired completion";
  }
  if(a.kind==="cancel"&&a.id===i&&p&&!u.p&&(!s.active||!s.quorum||a.epoch!==p.epoch||a.seq!==p.seq||a.epoch!==s.epoch))return "stale cancellation";
 }
 if(t.now<s.now||t.epoch<s.epoch||(!s.quorum&&t.epoch!==s.epoch))return "clock/authority monotonicity";
 return null;
}
function explore(m=""){
 const q=[init],seen=new Set([JSON.stringify(init)]);let enabled=0,rejected=0;
 for(let k=0;k<q.length;k++)for(const a of actions){
  const s=q[k],t=step(s,a,m);
  if(!t){rejected++;continue;}
  enabled++;const v=check(s,a,t);if(v)return {violation:v,states:seen.size,enabled};
  const key=JSON.stringify(t);if(!seen.has(key)){seen.add(key);q.push(t);}
 }
 return {states:seen.size,enabled,rejected};
}
const good=explore();if(good.violation||!good.enabled)throw Error(JSON.stringify(good));
const controls={"rebind":"identity rebound","reuse":"attempt reused","stale-finish":"stale completion","stale-cancel":"stale cancellation","late-finish":"expired completion"};
for(const [m,want] of Object.entries(controls)){const actual=explore(m);if(actual.violation!==want)throw Error(m+" "+JSON.stringify(actual));}
console.log(JSON.stringify({good,negativeControls:Object.keys(controls).length,bounds:{requestIds:N,payloads:2,epochs:MAX,attempts:MAX,clock:END}}));
