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
  const [message, setMessage] = useState("Loading your workspace…");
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
      setMessage("Business profile error: " + error.message);
      return;
    }
    if (!data) {
      setNeedsSetup(true);
      setMessage("Your account is signed in. Add your business details to get started.");
      return;
    }
    setBusiness(data);
    const visitUrl = window.location.origin + "/visit/" + data.id;
    try { setQrImage(await QRCode.toDataURL(visitUrl, { width: 280, margin: 2, errorCorrectionLevel: "H" })); } catch { setQrImage(""); }
    setNeedsSetup(false);
    setMessage("Your business workspace is ready.");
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
    if (rewardRows.error) setMessage("Workspace ready. Rewards could not load: " + rewardRows.error.message);
    else setRewards((rewardRows.data ?? []) as Reward[]);
    if (!pendingRows.error) setPendingVisits((pendingRows.data ?? []) as PendingVisit[]);
  }

  useEffect(() => {
    let active = true;
    async function load() {
      if (!supabase) { setMessage("Supabase connection is not configured."); return; }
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
      setMessage("Enter a reward name and a visit target between 1 and 100.");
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
    if (error) { setMessage("Could not save reward: " + error.message); return; }
    setRewards((current) => [...current, data as Reward].sort((a, b) => a.visits_required - b.visits_required));
    setRewardName("");
    setVisitsRequired("6");
    setRewardDescription("");
    setMessage("इनाम सफलतापूर्वक सेव हो गया।");
  }

  async function toggleReward(reward: Reward) {
    if (!supabase || !business) return;
    const { error } = await supabase.from("rewards").update({ active: !reward.active }).eq("id", reward.id).eq("business_id", business.id);
    if (error) { setMessage("Could not update reward: " + error.message); return; }
    setRewards((current) => current.map((item) => item.id === reward.id ? { ...item, active: !item.active } : item));
    setMessage("Reward status updated.");
  }

  async function uploadLogo() {
    if (!supabase || !business || !logoFile) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(logoFile.type) || logoFile.size > 2 * 1024 * 1024) {
      setMessage("Logo PNG, JPG ya WEBP hona chahiye aur size 2 MB se kam.");
      return;
    }
    setSavingLogo(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setSavingLogo(false); setMessage("Please sign in again."); return; }
    const ext = logoFile.name.split(".").pop()?.toLowerCase() || "png";
    const path = user.id + "/" + business.id + "/logo-" + Date.now() + "." + ext;
    const { error: uploadError } = await supabase.storage.from("business-logos").upload(path, logoFile, { upsert: true, contentType: logoFile.type });
    if (uploadError) { setSavingLogo(false); setMessage("Logo upload needs storage setup: " + uploadError.message); return; }
    const { data: publicUrl } = supabase.storage.from("business-logos").getPublicUrl(path);
    const { error: saveError } = await supabase.from("businesses").update({ logo_url: publicUrl.publicUrl }).eq("id", business.id);
    setSavingLogo(false);
    if (saveError) { setMessage("Logo uploaded, but link could not be saved: " + saveError.message); return; }
    setBusiness({ ...business, logo_url: publicUrl.publicUrl });
    setLogoFile(null);
    setMessage("बिज़नेस का लोगो सफलतापूर्वक अपडेट हो गया।");
  }


  async function processVisit(visitId: string, approve: boolean) {
    if (!supabase) return;
    setProcessingVisit(visitId);
    const { error } = await supabase.rpc("giftora_process_pending_visit", { p_pending_id: visitId, p_approve: approve });
    setProcessingVisit("");
    if (error) { setMessage("विज़िट अपडेट नहीं हो सकी: " + error.message + ". Supabase migration 004 run hui hai?"); return; }
    setPendingVisits(current => current.filter(item => item.id !== visitId));
    if (approve) setStats(current => ({ ...current, visits: current.visits + 1, customers: current.customers }));
    setMessage(approve ? "Visit approved. ग्राहक की विज़िट सफलतापूर्वक जोड़ दी गई।" : "विज़िट रिक्वेस्ट अस्वीकार कर दी गई।");
  }

  async function logout() {
    await supabase?.auth.signOut();
    window.location.href = "/login";
  }

  return (
    <main className="shell">
      <nav className="nav"><Link href="/" className="brand">GIFTORA</Link><button className="ghost" onClick={logout}>Sign out</button></nav>
      <div className="dashhead">
        <span className="tag">BUSINESS DASHBOARD</span>
        <h1>{business?.business_name ?? "Your business"}</h1>
        <p>{email}</p>
        <p>{message}</p>
        {needsSetup && <Link className="button" href="/business-setup">Add business details →</Link>}
      </div>
      {business && <>
        <section className="stats">
          <article><span>Total customers</span><strong>{stats.customers}</strong></article>
          <article><span>Total visits</span><strong>{stats.visits}</strong></article>
          <article><span>Rewards redeemed</span><strong>{stats.redeemed}</strong></article>
        </section>

        <section className="panel" style={{ maxWidth: "none", marginTop: 20 }}>
          <h2>Customer check-in requests</h2>
          <p>ग्राहक QR कोड स्कैन करके अपना नाम और मोबाइल नंबर दर्ज करेगा। जाँच के बाद आप यहाँ से विज़िट स्वीकार या अस्वीकार कर सकते हैं। स्वीकार होने पर ही विज़िट ग्राहक के खाते में जुड़ेगी।</p>
          {pendingVisits.length === 0 ? <p>अभी कोई नई विज़िट रिक्वेस्ट नहीं है।</p> : <div style={{ display: "grid", gap: 10 }}>
            {pendingVisits.map(visit => <article key={visit.id} style={{ border: "1px solid #ececf2", borderRadius: 12, padding: 14, display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
              <div><b>{visit.customer_name}</b><p style={{ margin: "4px 0" }}>{visit.customer_phone}</p><small>{new Date(visit.created_at).toLocaleString()}</small></div>
              <div style={{ display: "flex", gap: 8 }}><button className="button" type="button" disabled={!!processingVisit} onClick={() => processVisit(visit.id, true)}>{processingVisit === visit.id ? "Please wait…" : "Approve visit"}</button><button className="ghost" type="button" disabled={!!processingVisit} onClick={() => processVisit(visit.id, false)}>Reject</button></div>
            </article>)}
          </div>}
        </section>
        <section className="panel" style={{ maxWidth: "none", marginTop: 20 }}>
          <h2>Business logo</h2>
          {business.logo_url ? <img src={business.logo_url} alt="Business logo" style={{ width: 112, height: 112, objectFit: "contain", borderRadius: 14, border: "1px solid #ececf2", padding: 8, background: "white" }} /> : <p>अभी आपके बिज़नेस का लोगो नहीं जोड़ा गया है।</p>}
          <label>लोगो अपलोड करें या बदलें<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => setLogoFile(e.target.files?.[0] ?? null)} /></label>
          <small>PNG, JPG या WEBP फ़ाइल चुनें (अधिकतम 2 MB)।</small>
          <button className="button" type="button" disabled={!logoFile || savingLogo} onClick={uploadLogo}>{savingLogo ? "Uploading…" : "लोगो सेव करें"}</button>
        </section>
        <section className="panel" style={{ maxWidth: "none", marginTop: 20 }}>
          <h2>Business profile</h2>
          <p><b>Address:</b> {business.address || "Not added"}</p>
          <p><b>Phone:</b> {business.phone || "Not added"}</p>
          <p><b>Opening hours:</b> {business.opening_hours || "Not added"}</p>
        </section>
        <section className="panel" style={{ maxWidth: "none", marginTop: 20 }}>
          <h2>Set up customer rewards</h2>
          <p>तय करें कि ग्राहक को इनाम पाने के लिए कितनी सफल विज़िट पूरी करनी होंगी। आप अलग-अलग इनाम भी बना सकते हैं।</p>
          <form onSubmit={addReward} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 12 }}>
            <label>Reward name<input required value={rewardName} onChange={e => setRewardName(e.target.value)} placeholder="e.g. Free coffee" /></label>
            <div className="reward-choice"><label>Reward milestone</label><div className="reward-options">{[6, 8].map(count => <button key={count} type="button" aria-pressed={visitsRequired === String(count)} className={visitsRequired === String(count) ? "reward-option selected" : "reward-option"} onClick={() => setVisitsRequired(String(count))}><strong>{count} Visits</strong><span>{count} सफल विज़िट के बाद</span></button>)}</div><small>ग्राहक के खाते में विज़िट मंज़ूर होने पर ही गिनी जाएगी।</small></div>
            <label>इनाम की जानकारी (ज़रूरी नहीं)<input value={rewardDescription} onChange={e => setRewardDescription(e.target.value)} placeholder="e.g. Any regular coffee" /></label>
            <button className="button" disabled={savingReward} style={{ alignSelf: "end", marginBottom: 18 }}>{savingReward ? "Saving…" : "इनाम जोड़ें"}</button>
          </form>
          <h3>Rewards for your business</h3>
          {rewards.length === 0 ? <p>अभी कोई इनाम नहीं जोड़ा गया है।</p> : <div style={{ display: "grid", gap: 10 }}>
            {rewards.map(reward => <article key={reward.id} style={{ border: "1px solid #ececf2", borderRadius: 12, padding: 14, display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
              <div><b>{reward.reward_name}</b><p style={{ margin: "4px 0" }}>{reward.visits_required} visits required {reward.description ? "• " + reward.description : ""}</p><small>{reward.active ? "Active" : "Paused"}</small></div>
              <button className="ghost" type="button" onClick={() => toggleReward(reward)}>{reward.active ? "Pause reward" : "Activate reward"}</button>
            </article>)}
          </div>}
        </section>
        <section className="panel" style={{ maxWidth: "none", marginTop: 20 }}>
          <h2>Your business QR code</h2><p>ग्राहक अपने मोबाइल कैमरे से यह QR कोड स्कैन करके आपके बिज़नेस के चेक-इन पेज पर पहुँच सकता है।</p>{qrImage ? <div style={{ display: "grid", justifyItems: "start", gap: 10 }}><img src={qrImage} alt="Business QR code" style={{ width: 240, height: 240, border: "1px solid #ececf2", borderRadius: 12, padding: 8, background: "white" }} /><a className="button" href={qrImage} download={(business.business_name || "business").replace(/[^a-z0-9]+/gi, "-").toLowerCase() + "-giftora-qr.png"}>Download QR code</a></div> : <p>QR code tayyar nahi ho paya. Page refresh karke dekhein.</p>}<p style={{ marginTop: 12 }}>ग्राहक QR कोड स्कैन करके अपनी जानकारी भेजेगा। आपकी मंज़ूरी के बाद ही विज़िट गिनी जाएगी।</p>
        </section>
      </>}
    </main>
  );
}
