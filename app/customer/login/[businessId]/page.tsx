"use client";
import { useState } from "react";
import { useParams } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Reward = { id:string; reward_name:string; description:string|null; visits_required:number; progress:number; eligible:boolean; redeemed_count:number };
type BusinessData = { business_id:string; business_name:string; logo_url:string|null; total_visits:number; last_visit:string|null; visit_history:string[]; rewards:Reward[] };
type PortalData = { phone:string; business:BusinessData|null };

function prettyDate(value:string|null) {
  if(!value) return "Abhi Koi Visit Nahi";
  const date=new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
}

function GiftProgress({reward}:{reward:Reward}) {
  const total=Math.max(1,reward.visits_required);
  const progress=Math.min(total,Math.max(0,reward.progress));
  return <div className="gift-progress">
    <div className="gift-progress-top"><span>Reward Progress</span><strong>{progress}/{total} Visits</strong></div>
    <div className="gift-box-grid">
      {Array.from({length:total},(_,i)=>{
        const opened=i<progress;
        return <div className={`gift-slot ${opened?"opened":"locked"}`} key={i} style={{background:opened?"linear-gradient(145deg,#e8ddff,#fff8e9)":"linear-gradient(145deg,#f0eef5,#fff)",border:opened?"1px solid #bca6f3":"1px solid #e2deeb",borderRadius:16,minHeight:82,boxShadow:opened?"0 3px 10px rgba(80,55,145,.08)":"none"}}>
          <span className="gift-emoji">{opened?"🎉":"🎁"}</span>
          <small>{opened?"Done":`Visit ${i+1}`}</small>
        </div>;
      })}
    </div>
    <div className="gift-progress-track" style={{background:"#e7e0f1",borderRadius:20,height:10}}><span style={{width:(progress/total*100)+"%",background:"linear-gradient(90deg,#5930c4,#9b78ee)",borderRadius:20}}/></div>
    <p className="gift-hint" style={{background:"#eee5ff",color:"#4e2ba7",border:"1px solid #d9c9ff",borderRadius:13,padding:11,textAlign:"center"}}>{reward.eligible?"🎊 Mubarak Ho! Aapka Reward Ready Hai.":"Bas "+(total-progress)+" Aur Visit, Phir Gift Unlock Hoga!"}</p>
  </div>;
}

export default function CustomerPinLogin() {
  const { businessId } = useParams<{businessId:string}>();
  const [phone,setPhone]=useState("");
  const [pin,setPin]=useState("");
  const [data,setData]=useState<PortalData|null>(null);
  const [message,setMessage]=useState("");
  const [loading,setLoading]=useState(false);

  async function login(e:React.FormEvent) {
    e.preventDefault();
    if(!supabase) return;
    if(!/^[0-9]{4}$/.test(pin)){setMessage("Apna 4-Digit PIN Dalein.");return;}
    setLoading(true);setMessage("");
    const {data:portal,error}=await supabase.rpc("giftora_customer_pin_login",{p_business_id:businessId,p_phone:phone.trim(),p_pin:pin});
    setLoading(false);
    if(error){setMessage(error.message);return;}
    setData(portal as PortalData);
  }
  const business=data?.business;
  return <main className="shell customer-shell">
    <nav className="nav"><b className="brand">GIFTORA</b>{data&&<button className="ghost" onClick={()=>{setData(null);setPin("");setMessage("");}}>Logout</button>}</nav>
    {!data ? <section className="panel customer-login-panel" style={{maxWidth:480,margin:"40px auto"}}>
      <span className="tag">GIFTORA CUSTOMER</span><h1>Customer Login</h1>
      <p>Apna Mobile Number Aur Staff Se Mila 4-Digit PIN Dalein.</p>
      <form onSubmit={login} style={{display:"grid",gap:14}}>
        <label>Mobile Number<input required type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="+91 98765 43210"/></label>
        <label>4-Digit PIN<input required type="password" inputMode="numeric" autoComplete="off" maxLength={4} value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,"").slice(0,4))} placeholder="Enter PIN"/></label>
        <button className="button" disabled={loading}>{loading?"Please Wait...":"Login"}</button>
      </form>
      {message&&<p role="status">{message}</p>}
    </section> : business ? <>
      <section className="customer-welcome">
        <div className="customer-business-identity">
          {business.logo_url?<img src={business.logo_url} alt="Business Logo"/>:<div className="customer-business-placeholder">✦</div>}
          <div><span className="tag">YOUR REWARDS CLUB</span><h1>{business.business_name}</h1><p>{data.phone}</p></div>
        </div>
        <div className="welcome-gift">🎁</div>
        <p className="welcome-line">Har Visit Aapko Gift Ke Aur Kareeb Laati Hai!</p>
      </section>
      <section className="customer-stats">
        <article><span>Total Visits</span><strong>{business.total_visits}</strong></article>
        <article><span>Last Visit</span><strong className="date-stat">{prettyDate(business.last_visit)}</strong></article>
        <article><span>Rewards Ready</span><strong>{business.rewards.filter(r=>r.eligible).length}</strong></article>
      </section>
      <section className="customer-rewards-section" style={{background:"#fff",border:"1px solid #e4dafa",borderRadius:24,padding:22,boxShadow:"0 8px 28px rgba(62,39,120,.08)"}}>
        <div className="rewards-heading"><div><span className="tag">COLLECT & UNLOCK</span><h2>Your Gift Boxes</h2><p>Visits Complete Karo Aur Apna Reward Unlock Karo.</p></div><span className="heading-gift">🎁</span></div>
        {business.rewards.length===0?<div className="customer-empty"><span>🎁</span><p>Is Business Ne Abhi Koi Active Reward Add Nahi Kiya Hai.</p></div>:business.rewards.map(r=><article className={`customer-reward-card ${r.eligible?"reward-unlocked":""}`} key={r.id} style={{background:"linear-gradient(135deg,#fff 0%,#f5f0ff 58%,#fffaf1 100%)",border:"1px solid #d9ccfa",borderRadius:22,padding:18,boxShadow:"0 7px 20px rgba(67,43,130,.09)"}}>
          <div className="reward-card-title"><div><span className="reward-kicker" style={{background:"#e9e0ff",color:"#5030a7",borderRadius:18,padding:"6px 11px"}}>{r.eligible?"REWARD UNLOCKED":"YOUR NEXT GIFT"}</span><h3 style={{color:"#24164f",fontSize:25}}>{r.reward_name}</h3></div><span className="reward-badge">{r.eligible?"🎉":"🎁"}</span></div>
          {r.description&&<p className="reward-description">{r.description}</p>}
          <GiftProgress reward={r}/>
        </article>)}
      </section>
      <section className="customer-history">
        <h2>Visit History</h2><p>Aapki Is Business Ke Saath Visits.</p>
        {business.visit_history.length===0?<p>Abhi Visit History Nahi Hai.</p>:business.visit_history.map((date,i)=><div className="history-row" key={date+"-"+i}><span className="history-check">✓</span><span>Visit {business.total_visits-i}</span><strong>{prettyDate(date)}</strong></div>)}
      </section>
      <p className="customer-footer">Powered By <b>GIFTORA</b> · Keep Visiting, Keep Unlocking!</p>
    </> : <section className="panel"><h2>Abhi Koi Approved Visit Nahi Hai</h2><p>Visit Approve Hone Ke Baad Yahan Details Dikhenge.</p></section>}
  </main>;
}
