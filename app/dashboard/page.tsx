"use client";
import { useEffect,useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
export default function Dashboard(){
  const [email,setEmail]=useState("");
  const [business,setBusiness]=useState("Your business");
  const [message,setMessage]=useState("Loading your workspace…");
  const [needsSetup,setNeedsSetup]=useState(false);
  useEffect(()=>{async function load(){
    if(!supabase){setMessage("Supabase connection is not configured.");return;}
    const {data:{user},error:userError}=await supabase.auth.getUser();
    if(userError){setMessage("Account check error: "+userError.message);return;}
    if(!user){window.location.href="/login";return;}
    const { data: roleData } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .maybeSingle();
    if (roleData?.role === "master_admin") {
      window.location.replace("/admin");
      return;
    }
    setEmail(user.email??"");
    const {data,error}=await supabase.from("businesses").select("business_name").eq("owner_id",user.id).maybeSingle();
    if(data?.business_name){setBusiness(data.business_name);setMessage("Your business workspace is ready.");}
    else if(error){setMessage("Business profile error: "+error.message+" (code: "+error.code+")");}
    else {setNeedsSetup(true);setMessage("Your account is signed in. Add your business details to get started.");}
  }load();},[]);
  async function logout(){await supabase?.auth.signOut();window.location.href="/login";}
  return <main className="shell">
    <nav className="nav"><Link href="/" className="brand">GIFTORA</Link><button className="ghost" onClick={logout}>Sign out</button></nav>
    <div className="dashhead"><span className="tag">BUSINESS DASHBOARD</span><h1>{business}</h1><p>{email}</p><p>{message}</p>
      {needsSetup && <Link className="button" href="/business-setup">Add business details →</Link>}
    </div>
    <section className="stats"><article><span>Total customers</span><strong>—</strong></article><article><span>Visits</span><strong>—</strong></article><article><span>Rewards redeemed</span><strong>—</strong></article></section>
    <section className="panel"><h2>Workspace setup</h2><p>Your business profile, QR check-ins and rewards will appear here as we complete the next setup steps.</p></section>
  </main>;
}
