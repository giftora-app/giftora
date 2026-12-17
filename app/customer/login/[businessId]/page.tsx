"use client";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Reward = { id:string; reward_name:string; description:string|null; visits_required:number; progress:number; eligible:boolean; redeemed_count:number; unlocked_at:string|null; expires_at:string|null; expired:boolean|null };
type BusinessData = { business_id:string; business_name:string; logo_url:string|null; total_visits:number; last_visit:string|null; visit_history:string[]; rewards:Reward[] };
type JourneyData = { started_at:string; expires_at:string; visits_at_start:number; validity_days:number; } | null;
type PortalData = { phone:string; business:BusinessData|null; journey?:JourneyData; error?:string };

function prettyDate(value:string|null) {
  if(!value) return "Abhi Koi Visit Nahi";
  const date=new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
}

export default function CustomerPinLogin() {
  const { businessId } = useParams<{businessId:string}>();
  const [phone,setPhone]=useState("");
  const [pin,setPin]=useState("");
  const [data,setData]=useState<PortalData|null>(null);
  const [message,setMessage]=useState("");
  const [loading,setLoading]=useState(false);
  const [clockNow,setClockNow]=useState(Date.now());
  useEffect(()=>{const timer=window.setInterval(()=>setClockNow(Date.now()),1000);return()=>window.clearInterval(timer);},[]);

  async function login(e:React.FormEvent) {
    e.preventDefault();
    if(!supabase) return;
    if(!/^[0-9]{4}$/.test(pin)){setMessage("Apna 4-Digit PIN Dalein.");return;}
    setLoading(true);setMessage("");
    const {data:portal,error}=await supabase.rpc("giftora_customer_pin_login",{p_business_id:businessId,p_phone:phone.trim(),p_pin:pin});
    setLoading(false);
    if(error){setMessage(error.message);return;}
    if(portal?.error){setMessage(portal.error);return;}
    const {data:journey,error:journeyError}=await supabase.rpc("giftora_customer_journey_status",{p_business_id:businessId,p_phone:phone.trim(),p_pin:pin});
    if(journeyError){setMessage("Journey Details Load Nahi Hue: "+journeyError.message);return;}
    if(journey?.error){setMessage(journey.error);return;}
    setData({...portal,journey:journey as JourneyData} as PortalData);
  }

  const business=data?.business;
  const journey=data?.journey;
  const remainingMs=journey ? Math.max(0,new Date(journey.expires_at).getTime()-clockNow) : 0;
  const countdown=journey ? [Math.floor(remainingMs/86400000),Math.floor((remainingMs%86400000)/3600000),Math.floor((remainingMs%3600000)/60000),Math.floor((remainingMs%60000)/1000)].map(n=>String(n).padStart(2,"0")).join(":") : "";
  const challengeExpired=!!journey && remainingMs<=0;
  const journeyVisits=business && journey ? Math.max(0,Number(business.total_visits||0)-Number(journey.visits_at_start||0)) : 0;
  const currentCycleHistory=business && journey ? business.visit_history.slice(0,journeyVisits) : [];
  return <main className="giftora-page">
    <style jsx>{`
      .giftora-page{min-height:100vh;background:linear-gradient(180deg,#eee2ff 0%,#faf7ff 48%,#f3eaff 100%);color:#24134e;padding-bottom:28px}
      .topbar{background:linear-gradient(110deg,#26005f,#5200a9 58%,#26005f);color:white;padding:18px clamp(16px,4vw,42px);display:flex;align-items:center;justify-content:space-between;gap:14px;border-radius:0 0 28px 28px;box-shadow:0 8px 24px #4b168b35}
      .brand-wrap{display:flex;align-items:center;gap:12px}.brand-gift{width:38px;height:38px;object-fit:cover;border-radius:11px;filter:drop-shadow(0 3px 5px #0005);flex:0 0 auto}.brand{font-size:clamp(25px,5vw,38px);font-weight:900;letter-spacing:1px}.tagline{font-size:13px;opacity:.9;letter-spacing:1px}
      .profile{display:flex;align-items:center;gap:10px;background:#ffffff1c;border:1px solid #ffffff35;border-radius:30px;padding:9px 14px;font-size:13px}.profile-icon{width:34px;height:34px;border-radius:50%;background:#ffffff25;display:grid;place-items:center;font-size:20px}
      .logout{border:1px solid #ffffff75;background:#ffffff16;color:white;border-radius:22px;padding:9px 15px;font-weight:700;cursor:pointer}
      .content{max-width:900px;margin:22px auto;padding:0 15px}
      .hero{background:linear-gradient(110deg,#350078,#7200d2 55%,#32006e);border-radius:25px;padding:25px 24px;color:white;display:flex;align-items:center;gap:22px;box-shadow:0 10px 25px #5715a333;overflow:hidden}
      .hero-icon{font-size:76px;line-height:1;filter:drop-shadow(0 5px 8px #16002c99)}.hero h1{font-size:clamp(23px,4vw,34px);margin:0 0 7px;font-weight:900}.hero h1 span{color:#ffe45e}.hero p{margin:0;font-size:15px;opacity:.94}
      .business-line{display:flex;align-items:center;gap:10px;margin:15px 3px 0;color:#4b278b;font-weight:700}.business-line img{width:38px;height:38px;object-fit:cover;border-radius:50%;background:white;border:2px solid white}
      .stats{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin:18px 0}.stat{background:#fff;border:1px solid #e5d5ff;border-radius:17px;padding:14px;text-align:center;box-shadow:0 4px 14px #52238c0d}.stat span{display:block;font-size:12px;color:#745b9e;margin-bottom:5px}.stat strong{font-size:20px;color:#42118a}.stat .date{font-size:14px}
      .reward-panel,.history{background:#fff;border:1px solid #dfcaff;border-radius:24px;padding:20px;margin-top:18px;box-shadow:0 8px 22px #4b198b12}
      .reward-head{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:18px}.reward-head h2,.history h2{margin:0;font-size:23px;color:#35106f}.reward-head p,.history>p{margin:5px 0 0;color:#765f9a;font-size:13px}.reward-count{background:#f0e2ff;color:#4b168d;border-radius:24px;padding:10px 14px;font-weight:800;white-space:nowrap;font-size:14px}
      .reward-card{border:1px solid #e2d2ff;background:linear-gradient(135deg,#fff 0%,#f8f2ff 62%,#fffaf0 100%);border-radius:20px;padding:17px;margin-top:13px}
      .reward-title{display:flex;align-items:center;justify-content:space-between;gap:12px}.reward-title h3{margin:6px 0 0;font-size:22px;color:#291052}.pill{font-size:11px;letter-spacing:.5px;font-weight:900;color:#5425a2;background:#eee4ff;border-radius:20px;padding:6px 10px}.reward-emoji{font-size:34px}.description{margin:8px 0;color:#705a91;font-size:13px}
      .box-grid{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:8px;margin:18px 0 15px}
      .gift-box{min-width:0;text-align:center;border-radius:13px;padding:9px 2px 7px;border:1px solid #ded5e9;background:linear-gradient(145deg,#f1eff5,#fff);color:#6d6478}
      .gift-box.done{background:linear-gradient(145deg,#eadcff,#fff7e7);border-color:#c6a8ff;color:#4a168e;box-shadow:0 3px 9px #6840a21a}
      .box-icon{display:block;font-size:clamp(20px,4vw,32px);line-height:1.25}.box-number{display:block;font-size:12px;font-weight:900;margin-top:3px}
      .progress-row{display:flex;align-items:center;gap:12px}.track{height:12px;background:#e9dcf8;border-radius:20px;overflow:hidden;flex:1}.fill{height:100%;background:linear-gradient(90deg,#6500c7,#a34bff);border-radius:20px}.progress-number{font-weight:900;color:#42118a;white-space:nowrap}
      .hint{background:#f0e4ff;color:#4a168e;border-radius:14px;padding:11px 13px;text-align:center;font-weight:700;margin:14px 0 0;font-size:14px}
      .history-row{display:flex;align-items:center;gap:12px;padding:13px 0;border-top:1px solid #eee5f8}.check{width:34px;height:34px;border-radius:50%;background:#6a12bf;color:white;display:grid;place-items:center;font-size:20px;font-weight:900}.visit-name{font-weight:800;color:#321265}.visit-date{margin-left:auto;color:#6f5a8e;font-size:13px}
      .footer{text-align:center;color:#816da0;font-size:12px;padding:22px}.footer b{color:#5411a2}
      .login-card{max-width:460px;margin:55px auto;background:white;padding:25px;border:1px solid #e2d2ff;border-radius:24px;box-shadow:0 10px 30px #4b198b18}.login-card h1{color:#35106f}.login-card label{display:grid;gap:7px;color:#4c3472;font-weight:700;font-size:14px}.login-card input{width:100%;box-sizing:border-box;padding:13px;border:1px solid #d8c8ed;border-radius:12px;font-size:16px}.login-button{border:0;background:linear-gradient(90deg,#4c00a0,#8500d6);color:white;border-radius:13px;padding:14px;font-weight:800;font-size:16px}
      @media(max-width:600px){.topbar{padding:14px 13px}.brand-gift{width:30px;height:30px}.brand{font-size:23px}.tagline{font-size:10px}.profile{padding:7px 9px;font-size:11px}.profile-icon{width:29px;height:29px}.hero{padding:21px 17px;gap:13px}.hero-icon{font-size:55px}.hero p{font-size:13px}.stats{gap:7px}.stat{padding:11px 5px}.stat span{font-size:10px}.stat strong{font-size:17px}.stat .date{font-size:11px}.reward-panel,.history{padding:15px}.reward-head h2,.history h2{font-size:20px}.reward-count{font-size:11px;padding:8px}.box-grid{gap:4px}.gift-box{padding:7px 0 6px;border-radius:9px}.box-number{font-size:10px}.reward-card{padding:13px}.visit-date{font-size:11px}}
      @media(max-width:370px){.profile{display:none}.brand{font-size:21px}.hero-icon{font-size:45px}.box-grid{gap:3px}.box-number{font-size:9px}}
    `}</style>
    <header className="topbar">
      <div className="brand-wrap">{business?.logo_url ? <img src={business.logo_url} alt={business.business_name+" Logo"} style={{width:42,height:42,objectFit:"contain",borderRadius:12,background:"#fff",padding:3}} /> : <img className="brand-gift" src="/giftora-icon.svg" alt="GIFTORA" />}<div><div className="brand">{business?.business_name || "GIFTORA"}</div><div className="tagline">{business ? "Your Rewards & Visits" : "Visit • Collect • Win"}</div>{business && <div style={{fontSize:10,opacity:.78,marginTop:3}}>Powered By GIFTORA</div>}</div></div>
      {data&&<><div className="profile"><span className="profile-icon">👤</span><span>{business?.business_name||"Customer"}<br/><small>{data.phone}</small></span></div><button className="logout" onClick={()=>{setData(null);setPin("");setMessage("");}}>Logout</button></>}
    </header>
    {!data ? <section className="login-card">
      <span className="pill">SECURE CUSTOMER LOGIN</span><h1>Customer Login</h1>
      <p>Apna Mobile Number Aur Staff Se Mila 4-Digit PIN Dalein.</p>
      <form onSubmit={login} style={{display:"grid",gap:14}}>
        <label>Mobile Number<input required type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="+91 98765 43210"/></label>
        <label>4-Digit PIN<input required type="password" inputMode="numeric" autoComplete="off" maxLength={4} value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,"").slice(0,4))} placeholder="Enter PIN"/></label>
        <button className="login-button" disabled={loading}>{loading?"Please Wait...":"Login"}</button>
      </form>
      {message&&<p role="status">{message}</p>}
    </section> : business ? <div className="content">
      <section className="hero"><div className="hero-icon">🎁</div><div><h1>Your <span>Gift Reward</span></h1><p>Complete Visits And Unlock Amazing Gifts!</p></div></section>
      <div className="business-line">{business.logo_url&&<img src={business.logo_url} alt="Business Logo"/>}<span>{business.business_name} · {data.phone}</span></div>
      {journey&&<section className="hint" style={{marginTop:16,background:"#fff",border:"1px solid #dfcaff",padding:16}}>
        <strong>{challengeExpired?"⏰ GIFT CHALLENGE EXPIRED":"⏳ GIFT CHALLENGE COUNTDOWN"}</strong>
        <div style={{fontSize:24,fontWeight:900,margin:"8px 0"}}>{challengeExpired?"00:00:00:00":countdown}</div>
        <div>Started: {prettyDate(journey.started_at)} · Expires: {prettyDate(journey.expires_at)}</div>
      </section>}
      <section className="stats">
        <article className="stat"><span>Total Visits</span><strong>{journeyVisits}</strong></article>
        <article className="stat"><span>Last Visit</span><strong className="date">{prettyDate(currentCycleHistory[0]||null)}</strong></article>
        <article className="stat"><span>Rewards Ready</span><strong>{business.rewards.filter(r=>Boolean(r.unlocked_at) && !r.expired).length}</strong></article>
      </section>
      <section className="reward-panel">
        <div className="reward-head"><div><h2>🎁 Your Gift Boxes</h2><p>Har Visit Ke Saath Gift Ke Kareeb Pahunchein.</p></div><span className="reward-count">🎁 {business.rewards[0]?.visits_required||0} Boxes</span></div>
        {business.rewards.length===0?<div className="hint">Is Business Ne Abhi Koi Active Reward Add Nahi Kiya Hai.</div>:business.rewards.map(r=>{
          const total=Math.max(1,r.visits_required);
          // The active journey is the source of truth for the customer's new cycle.
          // Ignore any stale reward progress/unlock state left from a redeemed cycle.
          const activeUnlock=Boolean(r.unlocked_at)&&!r.expired&&journeyVisits>=total;
          const progress=activeUnlock?total:Math.min(total,journeyVisits);
          const rewardClaimed=r.redeemed_count>0&&journeyVisits===0&&!activeUnlock;
          return <article className="reward-card" key={r.id}>
            <div className="reward-title"><div><span className="pill">{r.expired?"REWARD EXPIRED":activeUnlock?"REWARD UNLOCKED":rewardClaimed?"REWARD REDEEMED":"YOUR NEXT GIFT"}</span><h3>{r.reward_name}</h3></div><span className="reward-emoji">{activeUnlock?"🏆":rewardClaimed?"🎉":"🎁"}</span></div>
            {r.description&&<p className="description">{r.description}</p>}
            <div className="box-grid">{Array.from({length:total},(_,i)=><div className={`gift-box ${i<progress?"done":""}`} key={i}><span className="box-icon">{i<progress?"🎁":"🔒"}</span><span className="box-number">{i+1}</span></div>)}</div>
            <div className="progress-row"><div className="track"><div className="fill" style={{width:(progress/total*100)+"%"}}/></div><span className="progress-number">{progress}/{total}</span></div>
            <p className="hint">{rewardClaimed ? "🎉 Aapka Reward Mil Gaya Hai! Dhanyavaad." : challengeExpired ? "⏰ Aapka Gift Challenge Expire Ho Gaya Hai." : progress>=total ? "🎉 Mubarak Ho! Aapka Reward Ready Hai." : "Bas "+(total-progress)+" Aur Visit, Phir Gift Unlock Hoga!"}</p>
            {journey && !rewardClaimed && <p className="description">Challenge Expiry: {prettyDate(journey.expires_at)}</p>}
          </article>;
        })}
      </section>
      <section className="history"><h2>◷ Visit History</h2><p>Aapki Is Business Ke Saath Visits.</p>
        {currentCycleHistory.length===0?<p>Abhi Is Reward Cycle Mein Koi Visit Nahi Hai.</p>:currentCycleHistory.map((date,i)=><div className="history-row" key={date+"-"+i}><span className="check">✓</span><span className="visit-name">Visit</span><strong className="visit-date">{prettyDate(date)}</strong></div>)}
      </section>
      <div className="footer">Powered By <b>GIFTORA</b> · Keep Visiting, Keep Unlocking!</div>
    </div> : <section className="login-card"><h2>Abhi Koi Approved Visit Nahi Hai</h2><p>Visit Approve Hone Ke Baad Yahan Details Dikhenge.</p></section>}
  </main>;
}
