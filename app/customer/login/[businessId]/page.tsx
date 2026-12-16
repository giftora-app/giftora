"use client";
import { useState } from "react";
import { useParams } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Reward = { id:string; reward_name:string; description:string|null; visits_required:number; progress:number; eligible:boolean; redeemed_count:number };
type BusinessData = { business_id:string; business_name:string; logo_url:string|null; total_visits:number; last_visit:string|null; visit_history:string[]; rewards:Reward[] };
type PortalData = { phone:string; business:BusinessData|null };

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
    const {data:portal,error}=await supabase.rpc("giftora_customer_pin_login",{
      p_business_id:businessId,p_phone:phone.trim(),p_pin:pin
    });
    setLoading(false);
    if(error){setMessage(error.message);return;}
    setData(portal as PortalData);
  }
  const business=data?.business;
  return <main className="shell">
    <nav className="nav"><b className="brand">GIFTORA</b><button className="ghost" onClick={()=>{setData(null);setPin("");}}>Logout</button></nav>
    {!data ? <section className="panel" style={{maxWidth:480,margin:"40px auto"}}>
      <span className="tag">GIFTORA CUSTOMER</span><h1>Customer Login</h1>
      <p>Apna Mobile Number Aur Staff Se Mila 4-Digit PIN Dalein.</p>
      <form onSubmit={login} style={{display:"grid",gap:14}}>
        <label>Mobile Number<input required type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="+91 98765 43210"/></label>
        <label>4-Digit PIN<input required type="password" inputMode="numeric" autoComplete="off" maxLength={4} value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,"").slice(0,4))} placeholder="Enter PIN"/></label>
        <button className="button" disabled={loading}>{loading?"Please Wait...":"Login"}</button>
      </form>
      {message&&<p role="status">{message}</p>}
    </section> : business ? <>
      <section className="dashhead">
        <span className="tag">CUSTOMER REWARDS</span>
        {business.logo_url&&<img src={business.logo_url} alt="Business Logo" style={{width:76,height:76,objectFit:"contain",borderRadius:12}}/>}
        <h1>{business.business_name}</h1><p>{data.phone}</p>
      </section>
      <section className="stats">
        <article><span>Total Visits</span><strong>{business.total_visits}</strong></article>
        <article><span>Last Visit</span><strong style={{fontSize:16}}>{business.last_visit||"—"}</strong></article>
        <article><span>Rewards Ready</span><strong>{business.rewards.filter(r=>r.eligible).length}</strong></article>
      </section>
      <section className="panel" style={{maxWidth:"none",marginTop:18}}>
        <h2>{business.business_name} Rewards</h2>
        {business.rewards.length===0?<p>Is Business Ne Abhi Koi Active Reward Add Nahi Kiya Hai.</p>:business.rewards.map(r=><article key={r.id} style={{border:"1px solid var(--line)",borderRadius:14,padding:14,marginBottom:12}}>
          <b>{r.reward_name}</b><p>{r.description||""}</p><p>{r.eligible?"Reward Ready!":r.progress+" / "+r.visits_required+" Visits"}</p>
          <div style={{height:9,background:"var(--line)",borderRadius:20,overflow:"hidden"}}><div style={{height:"100%",width:Math.min(100,r.progress/r.visits_required*100)+"%",background:"var(--purple)"}}/></div>
          <small>{r.eligible?"Staff Se Reward Redeem Karwayein.":(r.visits_required-r.progress)+" Aur Visits Baaki"}</small>
        </article>)}
        <h3>Visit History</h3>
        {business.visit_history.length===0?<p>Abhi Visit History Nahi Hai.</p>:business.visit_history.map((date,i)=><p key={date+"-"+i}>Visit {business.total_visits-i} — {date}</p>)}
      </section>
    </> : <section className="panel"><h2>Abhi Koi Approved Visit Nahi Hai</h2><p>Visit Approve Hone Ke Baad Yahan Details Dikhenge.</p></section>}
  </main>;
}
