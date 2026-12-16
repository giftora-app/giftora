"use client";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Reward = { id:string; reward_name:string; description:string|null; visits_required:number; progress:number; eligible:boolean; redeemed_count:number };
type BusinessData = { business_id:string; business_name:string; logo_url:string|null; total_visits:number; last_visit:string|null; visit_history:string[]; rewards:Reward[] };
type PortalData = { phone:string; business:BusinessData|null };

export default function BusinessCustomerDashboard() {
  const { businessId } = useParams<{ businessId:string }>();
  const [data,setData] = useState<PortalData|null>(null);
  const [message,setMessage] = useState("Customer Dashboard Load Ho Raha Hai...");
  const [loading,setLoading] = useState(true);

  useEffect(()=>{
    let active=true;
    async function load(){
      if(!supabase){setMessage("App Connection Setup Nahi Hai.");setLoading(false);return;}
      const {data:{user}}=await supabase.auth.getUser();
      if(!user){window.location.replace("/visit/"+businessId);return;}
      const {data:portal,error}=await supabase.rpc("giftora_customer_business_data",{p_business_id:businessId});
      if(!active)return;
      if(error){setMessage("Customer Data Load Nahi Hua: "+error.message);setLoading(false);return;}
      setData(portal as PortalData);
      setMessage(portal?.business ? "" : "Is Business Mein Abhi Aapki Koi Approved Visit Nahi Hai. QR Scan Karke Visit Request Submit Karein.");
      setLoading(false);
    }
    load();
    return ()=>{active=false;};
  },[businessId]);

  async function logout(){await supabase?.auth.signOut();window.location.href="/visit/"+businessId;}

  const business=data?.business;
  return <main className="shell">
    <nav className="nav"><b className="brand">GIFTORA</b><button className="ghost" onClick={logout}>Logout</button></nav>
    <section className="dashhead">
      <span className="tag">CUSTOMER REWARDS</span>
      {business?.logo_url&&<img src={business.logo_url} alt="Business Logo" style={{width:76,height:76,objectFit:"contain",borderRadius:12}}/>}
      <h1>{business?.business_name||"My Business Rewards"}</h1>
      <p>{data?.phone||"Verified Customer"}</p>
      {message&&<p role="status">{message}</p>}
    </section>
    {loading?<p>Loading...</p>:business&&<div style={{display:"grid",gap:18}}>
      <section className="stats">
        <article><span>Total Visits</span><strong>{business.total_visits}</strong></article>
        <article><span>Last Visit</span><strong style={{fontSize:16}}>{business.last_visit||"—"}</strong></article>
        <article><span>Rewards Ready</span><strong>{business.rewards.filter(r=>r.eligible).length}</strong></article>
      </section>
      <section className="panel" style={{maxWidth:"none"}}>
        <h2>{business.business_name} Rewards</h2>
        {business.rewards.length===0?<p>Is Business Ne Abhi Koi Active Reward Add Nahi Kiya Hai.</p>:<div style={{display:"grid",gap:12}}>
          {business.rewards.map(r=><article key={r.id} style={{border:"1px solid var(--line)",borderRadius:14,padding:14}}>
            <b>{r.reward_name}</b><p>{r.description||""}</p>
            <p>{r.eligible?"Reward Ready!":r.progress+" / "+r.visits_required+" Visits"}</p>
            <div style={{height:9,background:"var(--line)",borderRadius:20,overflow:"hidden"}}><div style={{height:"100%",width:Math.min(100,r.progress/r.visits_required*100)+"%",background:"var(--purple)"}}/></div>
            <small>{r.eligible?"Staff Se Reward Redeem Karwayein.":(r.visits_required-r.progress)+" Aur Visits Baaki"}</small>
          </article>)}
        </div>}
        <h3>Visit History</h3>
        {business.visit_history.length===0?<p>Abhi Visit History Nahi Hai.</p>:business.visit_history.map((date,i)=><p key={date+"-"+i}>Visit {business.total_visits-i} — {date}</p>)}
      </section>
    </div>}
  </main>;
}
