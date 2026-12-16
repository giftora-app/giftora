"use client";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type Reward = { id:string; reward_name:string; description:string|null; visits_required:number; progress:number; eligible:boolean; redeemed_count:number };
type CustomerBusiness = { business_id:string; business_name:string; logo_url:string|null; total_visits:number; last_visit:string|null; visit_history:string[]; rewards:Reward[] };
type PortalData = { phone:string; businesses:CustomerBusiness[] };

export default function CustomerDashboard() {
  const [data,setData] = useState<PortalData|null>(null);
  const [message,setMessage] = useState("Aapka Customer Dashboard Load Ho Raha Hai...");
  const [loading,setLoading] = useState(true);

  useEffect(()=>{
    let active=true;
    async function load(){
      if(!supabase){setMessage("App Connection Setup Nahi Hai.");setLoading(false);return;}
      const {data:{user},error:userError}=await supabase.auth.getUser();
      if(userError||!user){window.location.replace("/customer/login");return;}
      const {data:portal,error}=await supabase.rpc("giftora_customer_portal_data");
      if(!active)return;
      if(error){setMessage("Customer Data Load Nahi Hua. Kripya Mobile OTP Verify Karke Login Karein. "+error.message);setLoading(false);return;}
      setData(portal as PortalData);
      setMessage("");
      setLoading(false);
    }
    load();
    return ()=>{active=false;};
  },[]);

  async function logout(){await supabase?.auth.signOut();window.location.href="/customer/login";}

  return <main className="shell">
    <nav className="nav"><b className="brand">GIFTORA</b><button className="ghost" onClick={logout}>Logout</button></nav>
    <section className="dashhead"><span className="tag">CUSTOMER DASHBOARD</span><h1>My Rewards</h1><p>{data?.phone || "Your Loyalty Account"}</p>{message&&<p role="status">{message}</p>}</section>
    {loading ? <p>Loading...</p> : data && data.businesses.length===0 ? <section className="panel" style={{maxWidth:"none"}}><h2>Abhi Koi Visit Nahi Mili</h2><p>Jis Business Mein Aapne Visit Ki Hai, Wahan Staff Se Apna Mobile Number Confirm Karwayein. Staff Approval Ke Baad Visit Yahan Dikhegi.</p></section> : <div style={{display:"grid",gap:18}}>
      {data?.businesses.map(business=><section className="panel" style={{maxWidth:"none"}} key={business.business_id}>
        <div style={{display:"flex",alignItems:"center",gap:12,flexWrap:"wrap"}}>
          {business.logo_url&&<img src={business.logo_url} alt="" style={{width:56,height:56,objectFit:"contain",borderRadius:12}}/>}
          <div><h2 style={{margin:"0 0 5px"}}>{business.business_name}</h2><small style={{color:"var(--muted)"}}>Your Loyalty Progress</small></div>
        </div>
        <div className="stats" style={{marginTop:18}}><article><span>Total Visits</span><strong>{business.total_visits}</strong></article><article><span>Last Visit</span><strong style={{fontSize:17}}>{business.last_visit||"—"}</strong></article><article><span>Rewards Ready</span><strong>{business.rewards.filter(r=>r.eligible).length}</strong></article></div>
        <h3>My Rewards</h3>
        {business.rewards.length===0?<p>Is Business Ne Abhi Koi Active Reward Add Nahi Kiya Hai.</p>:<div style={{display:"grid",gap:12}}>
          {business.rewards.map(reward=><article key={reward.id} style={{border:"1px solid var(--line)",borderRadius:14,padding:14}}>
            <div style={{display:"flex",justifyContent:"space-between",gap:10,flexWrap:"wrap"}}><b>{reward.reward_name}</b><span>{reward.eligible?"Reward Ready!":reward.progress+" / "+reward.visits_required+" Visits"}</span></div>
            {reward.description&&<p style={{margin:"6px 0"}}>{reward.description}</p>}
            <div style={{height:9,background:"var(--line)",borderRadius:20,overflow:"hidden",marginTop:10}}><div style={{height:"100%",width:Math.min(100,reward.progress/reward.visits_required*100)+"%",background:"var(--purple)",borderRadius:20}}/></div>
            <small style={{display:"block",marginTop:8,color:"var(--muted)"}}>{reward.redeemed_count>0?"Redeemed "+reward.redeemed_count+" Time(s)":reward.eligible?"Staff Se Reward Redeem Karwayein.":(reward.visits_required-reward.progress)+" Aur Visits Baaki"}</small>
          </article>)}
        </div>}
        <h3 style={{marginTop:22}}>Visit History</h3>
        {business.visit_history.length===0?<p>Abhi Visit History Nahi Hai.</p>:<div style={{display:"grid",gap:8}}>{business.visit_history.map((date,index)=><div key={date+"-"+index} style={{display:"flex",justifyContent:"space-between",padding:"10px 12px",border:"1px solid var(--line)",borderRadius:10}}><span>Visit {business.total_visits-index}</span><b>{date}</b></div>)}</div>}
      </section>)}
    </div>}
  </main>;
}
