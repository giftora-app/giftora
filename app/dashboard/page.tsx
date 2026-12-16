"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { supabase } from "@/lib/supabase";

type Business = {
  id: string;
  business_name: string;
  address: string | null;
  phone: string | null;
  opening_hours: string | null;
  logo_url: string | null;
};
type PendingVisit = { id: string; customer_name: string; customer_phone: string; created_at: string; };
type Reward = {
  id: string;
  reward_name: string;
  visits_required: number;
  description: string | null;
  active: boolean;
};

export default function Dashboard() {
  const [email, setEmail] = useState("");
  const [business, setBusiness] = useState<Business | null>(null);
  const [message, setMessage] = useState("Aapka Dashboard Load Ho Raha Hai...");
  const [needsSetup, setNeedsSetup] = useState(false);
  const [stats, setStats] = useState({ customers: 0, visits: 0, redeemed: 0 });
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [rewardName, setRewardName] = useState("");
  const [visitsRequired, setVisitsRequired] = useState("6");
  const [rewardDescription, setRewardDescription] = useState("");
  const [savingReward, setSavingReward] = useState(false);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [savingLogo, setSavingLogo] = useState(false);
  const [qrImage, setQrImage] = useState("");
  const [pendingVisits, setPendingVisits] = useState<PendingVisit[]>([]);
  const [processingVisit, setProcessingVisit] = useState("");

  async function loadWorkspace(userId: string) {
    if (!supabase) return;
    const { data, error } = await supabase
      .from("businesses")
      .select("id,business_name,address,phone,opening_hours,logo_url")
      .eq("owner_id", userId)
      .maybeSingle();
    if (error) {
      setMessage("Business Profile Load Nahi Hua: " + error.message);
      return;
    }
    if (!data) {
      setNeedsSetup(true);
      setMessage("Aapka Account Login Ho Gaya Hai. Shuru Karne Ke Liye Business Details Add Karein.");
      return;
    }
    setBusiness(data);
    const visitUrl = window.location.origin + "/visit/" + data.id;
    try { setQrImage(await QRCode.toDataURL(visitUrl, { width: 280, margin: 2, errorCorrectionLevel: "H" })); } catch { setQrImage(""); }
    setNeedsSetup(false);
    setMessage("Aapka Business Dashboard Ready Hai.");
    const [customers, visits, redeemed, rewardRows, pendingRows] = await Promise.all([
      supabase.from("customers").select("id", { count: "exact", head: true }).eq("business_id", data.id),
      supabase.from("visits").select("id", { count: "exact", head: true }).eq("business_id", data.id),
      supabase.from("reward_redemptions").select("id", { count: "exact", head: true }).eq("business_id", data.id),
      supabase.from("rewards").select("id,reward_name,visits_required,description,active").eq("business_id", data.id).order("visits_required", { ascending: true }),
      supabase.from("pending_visits").select("id,customer_name,customer_phone,created_at").eq("business_id", data.id).eq("status", "pending").order("created_at", { ascending: true })
    ]);
    setStats({
      customers: customers.count ?? 0,
      visits: visits.count ?? 0,
      redeemed: redeemed.count ?? 0
    });
    if (rewardRows.error) setMessage("Dashboard Ready Hai, Lekin Rewards Load Nahi Hue: " + rewardRows.error.message);
    else setRewards((rewardRows.data ?? []) as Reward[]);
    if (!pendingRows.error) setPendingVisits((pendingRows.data ?? []) as PendingVisit[]);
  }

  useEffect(() => {
    let active = true;
    async function load() {
      if (!supabase) { setMessage("App Connection Setup Nahi Hai."); return; }
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (!active) return;
      if (userError || !user) { window.location.replace("/login"); return; }
      const { data: roleData } = await supabase.from("user_roles").select("role").eq("user_id", user.id).maybeSingle();
      if (!active) return;
      if (roleData?.role === "master_admin") { window.location.replace("/admin"); return; }
      setEmail(user.email ?? "");
      await loadWorkspace(user.id);
    }
    load();
    return () => { active = false; };
  }, []);

  async function addReward(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !business) return;
    const required = Number(visitsRequired);
    if (!rewardName.trim() || !Number.isInteger(required) || required < 1 || required > 100) {
      setMessage("Reward Ka Naam Aur 1 Se 100 Tak Visits Ki Sankhya Dalein.");
      return;
    }
    setSavingReward(true);
    const { data, error } = await supabase.from("rewards").insert({
      business_id: business.id,
      reward_name: rewardName.trim(),
      visits_required: required,
      description: rewardDescription.trim() || null,
      active: true
    }).select("id,reward_name,visits_required,description,active").single();
    setSavingReward(false);
    if (error) { setMessage("Reward Save Nahi Hua: " + error.message); return; }
    setRewards((current) => [...current, data as Reward].sort((a, b) => a.visits_required - b.visits_required));
    setRewardName("");
    setVisitsRequired("6");
    setRewardDescription("");
    setMessage("Reward Successfully Save Ho Gaya.");
  }

  async function toggleReward(reward: Reward) {
    if (!supabase || !business) return;
    const { error } = await supabase.from("rewards").update({ active: !reward.active }).eq("id", reward.id).eq("business_id", business.id);
    if (error) { setMessage("Reward Update Nahi Hua: " + error.message); return; }
    setRewards((current) => current.map((item) => item.id === reward.id ? { ...item, active: !item.active } : item));
    setMessage("Reward Status Update Ho Gaya Hai.");
  }

  async function uploadLogo() {
    if (!supabase || !business || !logoFile) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(logoFile.type) || logoFile.size > 2 * 1024 * 1024) {
      setMessage("Logo PNG, JPG Ya WEBP Format Mein Ho Aur Size 2 MB Se Kam Ho.");
      return;
    }
    setSavingLogo(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setSavingLogo(false); setMessage("Kripya Dobara Login Karein."); return; }
    const ext = logoFile.name.split(".").pop()?.toLowerCase() || "png";
    const path = user.id + "/" + business.id + "/logo-" + Date.now() + "." + ext;
    const { error: uploadError } = await supabase.storage.from("business-logos").upload(path, logoFile, { upsert: true, contentType: logoFile.type });
    if (uploadError) { setSavingLogo(false); setMessage("Logo Upload Karne Ke Liye Storage Setup Zaroori Hai: " + uploadError.message); return; }
    const { data: publicUrl } = supabase.storage.from("business-logos").getPublicUrl(path);
    const { error: saveError } = await supabase.from("businesses").update({ logo_url: publicUrl.publicUrl }).eq("id", business.id);
    setSavingLogo(false);
    if (saveError) { setMessage("Logo Upload Ho Gaya, Lekin Save Nahi Hua: " + saveError.message); return; }
    setBusiness({ ...business, logo_url: publicUrl.publicUrl });
    setLogoFile(null);
    setMessage("Business Logo Successfully Update Ho Gaya.");
  }


  async function processVisit(visitId: string, approve: boolean) {
    if (!supabase) return;
    setProcessingVisit(visitId);
    const { error } = await supabase.rpc("giftora_process_pending_visit", { p_pending_id: visitId, p_approve: approve });
    setProcessingVisit("");
    if (error) { setMessage("Visit Update Nahi Hui: " + error.message + ". Kya Supabase Migration 004 Run Hui Hai?"); return; }
    setPendingVisits(current => current.filter(item => item.id !== visitId));
    if (approve) setStats(current => ({ ...current, visits: current.visits + 1, customers: current.customers }));
    setMessage(approve ? "Visit Approve Ho Gayi. Customer Ki Visit Successfully Add Ho Gayi." : "Visit Request Reject Kar Di Gayi.");
  }

  async function logout() {
    await supabase?.auth.signOut();
    window.location.href = "/login";
  }

  return (
    <main className="shell">
      <nav className="nav"><Link href="/" className="brand business-brand">{business?.logo_url ? <img src={business.logo_url} alt={business.business_name + " Logo"} /> : <span className="brand-placeholder">{(business?.business_name || "G").slice(0,1).toUpperCase()}</span>}<span><strong>{business?.business_name || "GIFTORA"}</strong><small>{business ? "Business Dashboard" : "Loyalty Platform"}</small></span></Link><button className="ghost" onClick={logout}>Logout Karein</button></nav>
      <div className="dashhead">
        <span className="tag">BUSINESS DASHBOARD</span>
        <h1>{business?.business_name ?? "Aapka Business"}</h1>
        <p>{email}</p>
        <p>{message}</p>
        {needsSetup && <Link className="button" href="/business-setup">Business Ki Details Add Karein →</Link>}
      </div>
      {business && <>
        <section className="stats">
          <article><span>Total Customers</span><strong>{stats.customers}</strong></article>
          <article><span>Total Visits</span><strong>{stats.visits}</strong></article>
          <article><span>Rewards Use Kiye Gaye</span><strong>{stats.redeemed}</strong></article>
        </section>

        <section className="panel" style={{ maxWidth: "none", marginTop: 20 }}>
          <h2>Customer Visit Requests</h2>
          <p>Customer QR Code Scan Karke Apna Naam Aur Mobile Number Dalega. Aap Yahan Se Request Check Karke Visit Approve Ya Reject Kar Sakte Hain. Approve Hone Par Hi Visit Customer Ke Account Mein Add Hogi.</p>
          {pendingVisits.length === 0 ? <p>Abhi Koi New Visit Request Nahi Hai.</p> : <div style={{ display: "grid", gap: 10 }}>
            {pendingVisits.map(visit => <article key={visit.id} style={{ border: "1px solid #ececf2", borderRadius: 12, padding: 14, display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
              <div><b>{visit.customer_name}</b><p style={{ margin: "4px 0" }}>{visit.customer_phone}</p><small>{new Date(visit.created_at).toLocaleString()}</small></div>
              <div style={{ display: "flex", gap: 8 }}><button className="button" type="button" disabled={!!processingVisit} onClick={() => processVisit(visit.id, true)}>{processingVisit === visit.id ? "Thoda Rukiye..." : "Visit Approve Karein"}</button><button className="ghost" type="button" disabled={!!processingVisit} onClick={() => processVisit(visit.id, false)}>Reject Karein</button></div>
            </article>)}
          </div>}
        </section>
        <section className="panel" style={{ maxWidth: "none", marginTop: 20 }}>
          <h2>Business Logo</h2>
          {business.logo_url ? <img src={business.logo_url} alt="Business Logo" style={{ width: 112, height: 112, objectFit: "contain", borderRadius: 14, border: "1px solid #ececf2", padding: 8, background: "white" }} /> : <p>Abhi Aapke Business Ka Logo Add Nahi Hua Hai.</p>}
          <label>Upload / Change Business Logo<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => setLogoFile(e.target.files?.[0] ?? null)} /></label>
          <small>PNG, JPG Ya WEBP File Select Karein (Maximum 2 MB).</small>
          <button className="button" type="button" disabled={!logoFile || savingLogo} onClick={uploadLogo}>{savingLogo ? "Upload Ho Raha Hai..." : "Logo Save Karein"}</button>
        </section>
        <section className="panel" style={{ maxWidth: "none", marginTop: 20 }}>
          <h2>Business Ki Jankari</h2>
          <p><b>Address:</b> {business.address || "Add Nahi Kiya Gaya"}</p>
          <p><b>Mobile Number:</b> {business.phone || "Add Nahi Kiya Gaya"}</p>
          <p><b>Khulne Ka Samay:</b> {business.opening_hours || "Add Nahi Kiya Gaya"}</p>
        </section>
        <section className="panel" style={{ maxWidth: "none", marginTop: 20 }}>
          <h2>Customer Rewards Set Karein</h2>
          <p>Yahan Choose Karein Ki Customer Ko Reward Paane Ke Liye 6 Ya 8 Visits Complete Karni Hongi. Aap Ek Se Zyada Rewards Bhi Bana Sakte Hain.</p>
          <form onSubmit={addReward} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 12 }}>
            <label>Reward Ka Naam<input required value={rewardName} onChange={e => setRewardName(e.target.value)} placeholder="Jaise: Free Coffee" /></label>
            <div className="reward-choice"><label>Reward Ke Liye Visits</label><div className="reward-options">{[6, 8].map(count => <button key={count} type="button" aria-pressed={visitsRequired === String(count)} className={visitsRequired === String(count) ? "reward-option selected" : "reward-option"} onClick={() => setVisitsRequired(String(count))}><strong>{count} Visits</strong><span>{count} Successful Visits Ke Baad</span></button>)}</div><small>Visit Sirf Aapke Approve Karne Ke Baad Count Hogi.</small></div>
            <label>Reward Details (Optional)<input value={rewardDescription} onChange={e => setRewardDescription(e.target.value)} placeholder="Jaise: Koi Bhi Regular Coffee" /></label>
            <button className="button" disabled={savingReward} style={{ alignSelf: "end", marginBottom: 18 }}>{savingReward ? "Save Ho Raha Hai..." : "Reward Add Karein"}</button>
          </form>
          <h3>Aapke Business Ke Rewards</h3>
          {rewards.length === 0 ? <p>Abhi Koi Reward Add Nahi Kiya Gaya Hai.</p> : <div style={{ display: "grid", gap: 10 }}>
            {rewards.map(reward => <article key={reward.id} style={{ border: "1px solid #ececf2", borderRadius: 12, padding: 14, display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
              <div><b>{reward.reward_name}</b><p style={{ margin: "4px 0" }}>{reward.visits_required} Visits Required {reward.description ? "• " + reward.description : ""}</p><small>{reward.active ? "Chalu Hai" : "Roka Gaya Hai"}</small></div>
              <button className="ghost" type="button" onClick={() => toggleReward(reward)}>{reward.active ? "Reward Rok Dein" : "Reward Chalu Karein"}</button>
            </article>)}
          </div>}
        </section>
        <section className="panel" style={{ maxWidth: "none", marginTop: 20 }}>
          <h2>Aapke Business Ka QR Code</h2><p>Customer Apne Mobile Camera Se QR Code Scan Karke Aapke Business Ke Check-in Page Par Pahunch Sakta Hai.</p>{qrImage ? <div style={{ display: "grid", justifyItems: "start", gap: 10 }}><img src={qrImage} alt="Business QR code" style={{ width: 240, height: 240, border: "1px solid #ececf2", borderRadius: 12, padding: 8, background: "white" }} /><a className="button" href={qrImage} download={(business.business_name || "business").replace(/[^a-z0-9]+/gi, "-").toLowerCase() + "-giftora-qr.png"}>QR Code Download Karein</a></div> : <p>QR code tayyar nahi ho paya. Page refresh karke dekhein.</p>}<p style={{ marginTop: 12 }}>Customer QR Code Scan Karke Apni Details Submit Karega. Aapki Approval Ke Baad Hi Visit Count Hogi.</p>
        </section>
      </>}
    </main>
  );
}
