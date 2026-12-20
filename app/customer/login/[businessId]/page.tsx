"use client";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";

type Reward = { id:string; reward_name:string; description:string|null; photo_mode:string; photo_url:string|null; visits_required:number; progress:number; eligible:boolean; redeemed_count:number; unlocked_at:string|null; expires_at:string|null; expired:boolean|null };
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
  const [rewardNotice,setRewardNotice]=useState("");
  const [loading,setLoading]=useState(false);
  const [clockNow,setClockNow]=useState(Date.now());
  const [sessionReady,setSessionReady]=useState(false);
  const [darkMode,setDarkMode]=useState(false);
  useEffect(()=>{setDarkMode(localStorage.getItem("giftora_customer_theme")==="dark");},[]);
  function toggleTheme(){setDarkMode(current=>{const next=!current;localStorage.setItem("giftora_customer_theme",next?"dark":"light");return next;});}
  const awayKey = `giftora_customer_away_${businessId}`;
  const SESSION_TIMEOUT_MS = 2 * 60 * 1000;
  const sessionUrl = `/api/customer-session?businessId=${encodeURIComponent(businessId)}`;

  async function logoutCustomer() {
    try { await fetch(sessionUrl,{method:"DELETE",credentials:"same-origin"}); } catch {}
    sessionStorage.removeItem(awayKey);
    setData(null); setPin(""); setMessage(""); setRewardNotice("");
  }

  useEffect(()=>{
    let cancelled=false;
    const restore=async()=>{
      const awayAt=Number(sessionStorage.getItem(awayKey)||0);
      sessionStorage.removeItem(awayKey);
      if(awayAt && Date.now()-awayAt>=SESSION_TIMEOUT_MS){
        try { await fetch(sessionUrl,{method:"DELETE",credentials:"same-origin"}); } catch {}
        if(!cancelled) setSessionReady(true);
        return;
      }
      try {
        const response=await fetch(sessionUrl,{credentials:"same-origin",cache:"no-store"});
        const result=await response.json();
        if(!cancelled && response.ok && result?.data?.business){
          setData({...result.data,journey:result.journey} as PortalData);
          setPhone(result.data.phone||"");
        }
      } catch {} finally { if(!cancelled) setSessionReady(true); }
    };
    restore();
    return()=>{cancelled=true;};
  },[sessionUrl,awayKey]);

  useEffect(()=>{
    const checkAwayTime=()=>{
      const awayAt=Number(sessionStorage.getItem(awayKey)||0);
      if(awayAt && Date.now()-awayAt>=SESSION_TIMEOUT_MS) void logoutCustomer();
      else sessionStorage.removeItem(awayKey);
    };
    const handleVisibility=()=>{
      if(document.visibilityState==="hidden"){
        if(!sessionStorage.getItem(awayKey)) sessionStorage.setItem(awayKey,String(Date.now()));
      } else checkAwayTime();
    };
    const handlePageHide=()=>{
      if(!sessionStorage.getItem(awayKey)) sessionStorage.setItem(awayKey,String(Date.now()));
    };
    document.addEventListener("visibilitychange",handleVisibility);
    window.addEventListener("pagehide",handlePageHide);
    window.addEventListener("pageshow",checkAwayTime);
    return()=>{
      document.removeEventListener("visibilitychange",handleVisibility);
      window.removeEventListener("pagehide",handlePageHide);
      window.removeEventListener("pageshow",checkAwayTime);
    };
  },[awayKey]);

  useEffect(()=>{const timer=window.setInterval(()=>setClockNow(Date.now()),1000);return()=>window.clearInterval(timer);},[]);
  // Refresh through the same-origin server. The PIN remains inside the encrypted HttpOnly session cookie.
  useEffect(()=>{
    if(!sessionReady || !data?.business) return;
    let busy=false;
    const refreshRewards=async()=>{
      if(document.visibilityState!=="visible" || busy) return;
      busy=true;
      try {
        const response=await fetch(sessionUrl,{credentials:"same-origin",cache:"no-store"});
        if(!response.ok) {
          if(response.status===401) await logoutCustomer();
          return;
        }
        const result=await response.json();
        if(!result?.data?.business) return;
        const previous=data.business?.rewards ?? [];
        const latest=(result.data.business.rewards ?? []) as Reward[];
        const latestJourney=result.journey as JourneyData;
        const latestJourneyVisits=latestJourney ? Math.max(0,Number(result.data.business.total_visits||0)-Number(latestJourney.visits_at_start||0)) : 0;
        const progressReward=latest.find(r=>latestJourneyVisits>0 && latestJourneyVisits<Number(r.visits_required||0));
        const previousJourney=data.journey;
        const previousJourneyVisits=previousJourney ? Math.max(0,Number(data.business?.total_visits||0)-Number(previousJourney.visits_at_start||0)) : 0;
        const newlyUnlocked=latest.find(r=>Boolean(r.unlocked_at)&&!r.expired&&latestJourneyVisits>=Number(r.visits_required||0)&&!previous.some(old=>old.id===r.id&&Boolean(old.unlocked_at)&&old.unlocked_at===r.unlocked_at));
        if(newlyUnlocked) setRewardNotice("🎉 Congratulations! "+(result.data.business.business_name||"Aapke Business")+" mein aapka "+newlyUnlocked.reward_name+" reward unlock ho gaya hai!");
        else if(progressReward && latestJourneyVisits>previousJourneyVisits) setRewardNotice("🎉 Congratulations! "+(result.data.business.business_name||"Aapke Business")+" mein aapke "+progressReward.visits_required+" Boxes mein se "+latestJourneyVisits+" Boxes open ho gaye hain. 🎁");
        setData({...result.data,journey:latestJourney} as PortalData);
      } catch {} finally { busy=false; }
    };
    const timer=window.setInterval(refreshRewards,12000);
    const onVisible=()=>{if(document.visibilityState==="visible") refreshRewards();};
    document.addEventListener("visibilitychange",onVisible);
    return()=>{window.clearInterval(timer);document.removeEventListener("visibilitychange",onVisible);};
  },[data,businessId,sessionReady,sessionUrl]);

  async function login(e:React.FormEvent) {
    e.preventDefault();
    if(!/^[0-9]{4}$/.test(pin)){setMessage("Apna 4-Digit PIN Dalein.");return;}
    setLoading(true);setMessage("");
    try {
      const response=await fetch("/api/customer-session",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({businessId,phone:phone.trim(),pin})});
      const result=await response.json();
      if(!response.ok){setMessage(result?.error||"Login Nahi Hua. Dobara Try Karein.");return;}
      setData({...result.data,journey:result.journey} as PortalData);
      setPhone(result.data.phone||phone.trim());
      setPin("");
    } catch { setMessage("Network Error. Dobara Try Karein."); }
    finally { setLoading(false); }
  }

  const business=data?.business;
  const journey=data?.journey;
  const remainingMs=journey ? Math.max(0,new Date(journey.expires_at).getTime()-clockNow) : 0;
  const countdown=journey ? [Math.floor(remainingMs/86400000),Math.floor((remainingMs%86400000)/3600000),Math.floor((remainingMs%3600000)/60000),Math.floor((remainingMs%60000)/1000)].map(n=>String(n).padStart(2,"0")).join(":") : "";
  const challengeExpired=!!journey && remainingMs<=0;
  const journeyVisits=business && journey ? Math.max(0,Number(business.total_visits||0)-Number(journey.visits_at_start||0)) : 0;
  const currentCycleHistory=business && journey ? business.visit_history.slice(0,journeyVisits) : [];
  return <main className={`giftora-page ${darkMode?"customer-dark":""}`}>
    <style jsx>{`
      .giftora-page{min-height:100vh;background:radial-gradient(ellipse at 15% 0%,#e8d7ff 0%,transparent 38%),linear-gradient(180deg,#f5efff 0%,#fff 48%,#f4edff 100%);color:#211044;padding-bottom:30px}
      .topbar{max-width:980px;margin:auto;padding:16px 22px;display:flex;align-items:center;justify-content:space-between;gap:12px}
      .brand-wrap{display:flex;align-items:center;gap:10px}.brand-gift{width:38px;height:38px;object-fit:cover;border-radius:11px}.brand{font-size:clamp(25px,5vw,35px);font-weight:950;letter-spacing:1px;color:#4b12a0;line-height:1}.tagline{font-size:10px;color:#7d65a5;letter-spacing:1.4px;margin-top:4px;font-weight:800}
      .profile{display:flex;align-items:center;gap:9px;color:#4b287e;font-size:12px}.profile-icon{width:34px;height:34px;border-radius:50%;background:#eee3ff;display:grid;place-items:center;font-size:18px}
      .logout{border:1px solid #d8c4f5;background:#fff;color:#4c159a;border-radius:22px;padding:9px 16px;font-weight:800;cursor:pointer;box-shadow:0 3px 10px #42118a12}
      .content{max-width:900px;margin:8px auto;padding:0 16px}
      .hero{background:linear-gradient(112deg,#27005f 0%,#5700a8 58%,#7d21d5 100%);border-radius:27px;padding:23px 24px;color:white;display:flex;align-items:center;gap:17px;box-shadow:0 12px 28px #5715a333;position:relative;overflow:hidden}
      .hero:after{content:"";display:none}
      .hero-icon{width:92px;height:92px;flex:0 0 92px;border-radius:50%;border:3px solid #ffffffb5;background:#ffffff20;display:grid;place-items:center;font-size:48px;overflow:hidden}
      .hero-icon img{width:100%;height:100%;object-fit:cover}.hero-copy{min-width:0;position:relative;z-index:1;flex:1;padding-right:0}.hero-kicker{font-size:12px;letter-spacing:1.3px;font-weight:900;color:#ffe58a;margin-bottom:7px}.business-name{display:block!important;width:100%;max-width:100%;font-family:system-ui,-apple-system,Arial,sans-serif!important;font-size:clamp(24px,4.8vw,36px)!important;font-weight:800!important;line-height:1.25!important;color:#fff!important;letter-spacing:0.02em!important;word-spacing:normal!important;text-shadow:0 2px 8px #16002f66;margin:0 0 9px!important;white-space:normal!important;overflow-wrap:anywhere!important;word-break:normal!important;}.hero p{margin:0;font-size:14px;opacity:.92}.hero-phone{font-size:14px;margin-top:8px;font-weight:700}
      .stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:17px 0}.stat{background:#fff;border:1px solid #e6d8fb;border-radius:19px;padding:14px 12px;box-shadow:0 5px 16px #52238c0c;display:flex;align-items:center;gap:10px;min-width:0}.stat-icon{font-size:27px}.stat span{display:block;font-size:12px;color:#765f9e;margin-bottom:4px}.stat strong{font-size:20px;color:#42118a;display:block;overflow-wrap:anywhere}.stat .date{font-size:14px}
      .reward-panel,.history{background:#fff;border:1px solid #e5d6fa;border-radius:25px;padding:20px;margin-top:17px;box-shadow:0 8px 24px #4b198b10}
      .reward-head{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:15px}.reward-head h2,.history h2{margin:0;font-size:25px;color:#35106f;font-weight:950}.reward-head p,.history>p{margin:5px 0 0;color:#765f9a;font-size:14px}.reward-count{background:#f1e7ff;color:#4b168d;border-radius:24px;padding:9px 13px;font-weight:900;white-space:nowrap;font-size:12px}
      .reward-card{border:1px solid #dfcdfa;background:linear-gradient(135deg,#fff 0%,#f7f0ff 65%,#fff9ec 100%);border-radius:22px;padding:17px;margin-top:13px}.reward-photo{display:block;width:100%;height:158px;object-fit:cover;border-radius:16px;margin:14px 0 8px;box-shadow:0 6px 18px #32126520}.reward-photo-label{display:inline-flex;align-items:center;gap:6px;background:#fff4d6;color:#795000;border:1px solid #f3d58a;border-radius:20px;padding:6px 10px;font-size:11px;font-weight:900;margin-top:9px}
      .reward-title{display:flex;align-items:center;justify-content:space-between;gap:12px}.reward-title h3{margin:8px 0 0;font-size:27px;color:#291052;font-weight:950}.pill{font-size:10px;letter-spacing:.7px;font-weight:950;color:#5425a2;background:#eee4ff;border-radius:20px;padding:7px 11px}.reward-emoji{font-size:16px!important;line-height:1;width:30px;height:30px;display:grid;place-items:center;flex:0 0 30px}.description{margin:8px 0;color:#705a91;font-size:13px}
      .box-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px;margin:17px 0 15px}
      .gift-box{min-width:0;text-align:center;border-radius:17px;padding:11px 5px 9px;border:1px solid #ded5e9;background:linear-gradient(145deg,#f1eff5,#fff);color:#6d6478}
      .gift-box.done{background:linear-gradient(145deg,#eadcff,#fff7e7);border-color:#c6a8ff;color:#4a168e;box-shadow:0 4px 11px #6840a21a}
      .box-icon{display:block;font-size:clamp(27px,5vw,38px);line-height:1.25}.box-number{display:block;font-size:13px;font-weight:900;margin-top:5px}
      .progress-label{display:flex;justify-content:space-between;align-items:center;margin:4px 0 8px;font-weight:900;color:#35106f}.progress-row{display:flex;align-items:center;gap:12px}.track{height:12px;background:#e9dcf8;border-radius:20px;overflow:hidden;flex:1}.fill{height:100%;background:linear-gradient(90deg,#6500c7,#a34bff);border-radius:20px}.progress-number{font-weight:950;color:#42118a;white-space:nowrap}
      .hint{background:#f0e4ff;color:#4a168e;border-radius:15px;padding:12px 13px;text-align:center;font-weight:800;margin:14px 0 0;font-size:14px}
      .countdown{margin:15px 0;background:#fff;border:1px solid #e4d4fa;border-radius:18px;padding:13px 16px;text-align:center;color:#4d2388;box-shadow:0 4px 14px #4b198b0b}.countdown strong{font-size:12px;letter-spacing:.7px}.countdown-number{font-size:23px;font-weight:950;margin:5px 0}
      .history-row{display:flex;align-items:center;gap:12px;padding:12px 0;border-top:1px solid #eee5f8}.check{width:33px;height:33px;border-radius:50%;background:#6a12bf;color:white;display:grid;place-items:center;font-size:19px;font-weight:900;flex:0 0 auto}.visit-name{font-weight:850;color:#321265}.visit-date{margin-left:auto;color:#6f5a8e;font-size:13px}
      .footer{text-align:center;color:#816da0;font-size:12px;padding:22px}.footer b{color:#5411a2}
      .login-card{max-width:460px;margin:55px auto;background:white;padding:25px;border:1px solid #e2d2ff;border-radius:24px;box-shadow:0 10px 30px #4b198b18}.login-card h1{color:#35106f}.login-card label{display:grid;gap:7px;color:#4c3472;font-weight:700;font-size:14px}.login-card input{width:100%;box-sizing:border-box;padding:13px;border:1px solid #d8c8ed;border-radius:12px;font-size:16px}.login-button{border:0;background:linear-gradient(90deg,#4c00a0,#8500d6);color:white;border-radius:13px;padding:14px;font-weight:800;font-size:16px}
      @media(max-width:600px){.topbar{padding:14px 13px}.brand-gift{width:32px;height:32px}.brand{font-size:25px}.tagline{font-size:9px}.profile{font-size:10px;gap:6px}.profile-icon{width:29px;height:29px}.logout{padding:8px 11px;font-size:12px}.content{padding:0 12px}.hero{padding:19px 15px;gap:12px;border-radius:22px}.hero-icon{width:70px;height:70px;flex-basis:70px;font-size:37px}.hero:after{display:none}.hero-copy{padding-right:0}.hero-kicker{font-size:10px}.business-name{font-size:clamp(21px,5.8vw,26px)!important;line-height:1.3!important;letter-spacing:0.015em!important;}.hero p,.hero-phone{font-size:12px}.stats{grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}.stat{padding:11px 7px;gap:6px;border-radius:15px;display:block;text-align:center}.stat-icon{font-size:22px}.stat span{font-size:10px}.stat strong{font-size:17px}.stat .date{font-size:11px}.reward-panel,.history{padding:15px;border-radius:21px}.reward-head h2,.history h2{font-size:21px}.reward-head p,.history>p{font-size:12px}.reward-count{font-size:10px;padding:8px}.reward-card{padding:13px}.reward-photo{height:145px}.reward-title h3{font-size:23px}.reward-emoji{font-size:16px!important;width:30px;height:30px;flex-basis:30px}.gift-box{padding:9px 2px 8px;border-radius:13px}.box-number{font-size:11px}.visit-date{font-size:11px}.countdown-number{font-size:20px}}
      @media(max-width:370px){.profile{display:none}.hero-icon{width:58px;height:58px;flex-basis:58px}.hero h1{font-size:19px}.box-grid{gap:5px}}

      .theme-toggle{margin-left:auto;flex:0 0 auto;width:38px;height:38px;border:1px solid #d8c4f5;border-radius:50%;background:#fff;color:#4c159a;font-size:17px;display:grid;place-items:center;cursor:pointer;box-shadow:0 3px 10px #42118a12}
      .giftora-page.customer-dark{background:linear-gradient(180deg,#171522 0%,#1d1a2b 45%,#171923 100%);color:#eeeaf8}
      .customer-dark .brand{color:#d8c8ff}.customer-dark .tagline,.customer-dark .profile{color:#b8b1cc}
      .customer-dark .profile-icon{background:#39334c}.customer-dark .logout,.customer-dark .theme-toggle{background:#242132;border-color:#49415e;color:#eeeaf8}
      .customer-dark .stat,.customer-dark .reward-panel,.customer-dark .history,.customer-dark .login-card{background:#242132;border-color:#39344c;color:#eeeaf8}
      .customer-dark .stat span,.customer-dark .reward-head p,.customer-dark .history>p,.customer-dark .description,.customer-dark .visit-date{color:#b8b1cc}
      .customer-dark .stat strong,.customer-dark .reward-head h2,.customer-dark .history h2,.customer-dark .login-card h1,.customer-dark .login-card label,.customer-dark .progress-label,.customer-dark .progress-number,.customer-dark .visit-name{color:#f1edff}
      .customer-dark .reward-count,.customer-dark .pill{background:#39304f;color:#d8c8ff}
      .customer-dark .reward-card{background:linear-gradient(135deg,#2b273b 0%,#302940 65%,#292536 100%);border-color:#49415e}
      .customer-dark .reward-title h3{color:#f1edff}
      .customer-dark .gift-box{background:#211f2c;border-color:#49415e;color:#c5bdd6}
      .customer-dark .gift-box.done{background:linear-gradient(145deg,#44345f,#332c42);border-color:#8062b5;color:#f1e8ff}
      .customer-dark .track{background:#49415e}.customer-dark .hint{background:#39304f;color:#e5d9ff}
      .customer-dark .countdown{background:#242132;border-color:#49415e;color:#e5d9ff}
      .customer-dark .history-row{border-color:#39344c}.customer-dark .check{background:#7442b8}
      .customer-dark .login-card input{background:#1d1a2b;border-color:#49415e;color:#f4f0ff}
      .customer-dark .footer{color:#aaa0c1}.customer-dark .footer b{color:#d8c8ff}
      @media(max-width:600px){.theme-toggle{width:34px;height:34px;font-size:15px;margin-left:auto}}
    `}</style>
    <header className="topbar">
      <div className="brand-wrap"><img className="brand-gift" src="/giftora-icon.svg" alt="GIFTORA"/><div><div className="brand">GIFTORA</div><div className="tagline">VISIT · COLLECT · WIN</div></div></div>
      <button className="theme-toggle" type="button" onClick={toggleTheme} aria-label={darkMode?"Switch to White Mode":"Switch to Black Mode"} title={darkMode?"White Mode":"Black Mode"}>{darkMode?"☀️":"🌙"}</button>
      {data&&<><div className="profile"><span className="profile-icon">👤</span><span>{data.phone}</span></div><button className="logout" onClick={()=>void logoutCustomer()}>Logout</button></>}
    </header>
    {!data && !sessionReady ? <section className="login-card"><span className="pill">SECURE CUSTOMER LOGIN</span><h1>Customer Login</h1><p>Customer Session Check Ho Raha Hai...</p></section> : !data ? <section className="login-card">
      <span className="pill">SECURE CUSTOMER LOGIN</span><h1>Customer Login</h1>
      <p>Apna Mobile Number Aur Staff Se Mila 4-Digit PIN Dalein.</p>
      <form onSubmit={login} style={{display:"grid",gap:14}}>
        <label>Mobile Number<input required type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="+91 98765 43210"/></label>
        <label>4-Digit PIN<input required type="password" inputMode="numeric" autoComplete="off" maxLength={4} value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,"").slice(0,4))} placeholder="Enter PIN"/></label>
        <button className="login-button" disabled={loading}>{loading?"Please Wait...":"Login"}</button>
      </form>
      {message&&<p role="status">{message}</p>}
    </section> : business ? <div className="content">
      {rewardNotice&&<div role="status" aria-live="polite" style={{margin:"12px 0",padding:"15px 18px",borderRadius:16,background:"#e9fff0",border:"1px solid #9eddb0",color:"#176332",fontWeight:900,textAlign:"center",boxShadow:"0 5px 16px #17633212"}}>{rewardNotice}<button onClick={()=>setRewardNotice("")} aria-label="Close notification" style={{marginLeft:12,border:0,background:"transparent",color:"#176332",fontWeight:900,fontSize:18,cursor:"pointer"}}>×</button></div>}
      <section className="hero"><div className="hero-icon">{business.logo_url?<img src={business.logo_url} alt={business.business_name+" Logo"}/>: "🎁"}</div><div className="hero-copy"><div className="hero-kicker">👑 YOUR REWARDS CLUB</div><div className="business-name">{business.business_name}</div><p>Har Visit Aapko Gift Ke Aur Kareeb Laati Hai!</p><div className="hero-phone">{data.phone}</div></div></section>
      {journey && journeyVisits > 0 && !business.rewards.some(r => journeyVisits >= Number(r.visits_required || 0)) && <section className="countdown">
        <strong>{challengeExpired?"⏰ GIFT CHALLENGE EXPIRED":"⏳ GIFT CHALLENGE COUNTDOWN"}</strong>
        <div className="countdown-number">{challengeExpired?"00:00:00:00":countdown}</div>
        <div>Started: {prettyDate(journey.started_at)} · Expires: {prettyDate(journey.expires_at)}</div>
      </section>}
      <section className="stats">
        <article className="stat"><span className="stat-icon">📊</span><div><span>Total Visits</span><strong>{business.total_visits}</strong></div></article>
        <article className="stat"><span className="stat-icon">🎯</span><div><span>Agla Reward</span><strong>{journeyVisits}/{business.rewards[0]?.visits_required||0}</strong></div></article>
        <article className="stat"><span className="stat-icon">🗓️</span><div><span>Last Visit</span><strong className="date">{prettyDate(currentCycleHistory[0]||null)}</strong></div></article>
        <article className="stat"><span className="stat-icon">🏆</span><div><span>Rewards Ready</span><strong>{business.rewards.filter(r=>Boolean(r.unlocked_at) && !r.expired && journeyVisits>=r.visits_required).length}</strong></div></article>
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
          const rewardText=(r.reward_name+" "+(r.description||"")).toLowerCase();
           const giftoraVisual=
             /coffee|cappuccino|latte|espresso|chai|tea/.test(rewardText)?{src:"https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=1200&q=85",label:"☕ GIFTORA DRINK REWARD"}:
             /pizza/.test(rewardText)?{src:"https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=1200&q=85",label:"🍕 GIFTORA PIZZA REWARD"}:
             /burger/.test(rewardText)?{src:"https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=1200&q=85",label:"🍔 GIFTORA BURGER REWARD"}:
             /momo|dumpling/.test(rewardText)?{src:"https://images.unsplash.com/photo-1563245372-f21724e3856d?auto=format&fit=crop&w=1200&q=85",label:"🥟 GIFTORA FOOD REWARD"}:
             /salon|haircut|hair cut|hair spa|facial|manicure|pedicure|beauty|makeup|shave/.test(rewardText)?{src:"https://images.unsplash.com/photo-1560066984-138dadb4c035?auto=format&fit=crop&w=1200&q=85",label:"💇 GIFTORA SALON REWARD"}:
             /grocery|ration|kirana|vegetable|fruit|atta|rice|dal|oil|monthly items/.test(rewardText)?{src:"https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=1200&q=85",label:"🛒 GIFTORA STORE REWARD"}:null;
          const rewardVisual = r.photo_mode === "upload" && r.photo_url
            ? {src:r.photo_url,label:"📷 BUSINESS PHOTO"}
            : r.photo_mode === "giftora" ? giftoraVisual : null;
          return <article className="reward-card" key={r.id}>
            <div className="reward-title"><div><span className="pill">{r.expired?"REWARD EXPIRED":activeUnlock?"REWARD UNLOCKED":rewardClaimed?"REWARD REDEEMED":"YOUR NEXT GIFT"}</span><h3>{r.reward_name}</h3></div><span className="reward-emoji">{activeUnlock?"🏆":rewardClaimed?"🎉":"🎁"}</span></div>
            {r.description&&<p className="description">{r.description}</p>}
            {rewardVisual&&<><img className="reward-photo" src={rewardVisual.src} alt={rewardVisual.label} loading="lazy"/><span className="reward-photo-label">{rewardVisual.label}</span></>}
            <div className="box-grid">{Array.from({length:total},(_,i)=><div className={`gift-box ${i<progress?"done":""}`} key={i}><span className="box-icon">{i<progress?"🎁":"🔒"}</span><span className="box-number">{i<progress?"Done":"Visit "+(i+1)}</span></div>)}</div>
            <div className="progress-label"><span>Reward Progress</span><span>{progress}/{total} Visits</span></div><div className="progress-row"><div className="track"><div className="fill" style={{width:(progress/total*100)+"%"}}/></div></div>
            <p className="hint">{rewardClaimed ? "🎉 Aapka Reward Mil Gaya Hai! Dhanyavaad." : challengeExpired ? "⏰ Aapka Gift Challenge Expire Ho Gaya Hai." : progress>=total ? "🎉 Congratulations! Your Reward Is Ready!" : "Bas "+(total-progress)+" Aur Visit, Phir Gift Unlock Hoga!"}</p>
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
