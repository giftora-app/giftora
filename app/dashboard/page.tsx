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
  instagram_url: string | null;
  google_reviews_url: string | null;
  minimum_bill_amount: number;
};
type PendingVisit = { id: string; customer_name: string; customer_phone: string; created_at: string; };
type Customer = { id: string; name: string; phone: string; };
type Reward = {
  id: string;
  reward_name: string;
  visits_required: number;
  description: string | null;
  category: string;
  validity_days: number;
  terms_conditions: string | null;
  active: boolean;
};
type ReadyRewardCustomer = { customer_id: string; customer_name: string; customer_phone: string; reward_id: string; reward_name: string; visits_required: number; new_visits: number };

export default function Dashboard() {
  const [email, setEmail] = useState("");
  const [business, setBusiness] = useState<Business | null>(null);
  const [message, setMessage] = useState("Aapka Dashboard Load Ho Raha Hai...");
  const [needsSetup, setNeedsSetup] = useState(false);
  const [stats, setStats] = useState({ customers: 0, visits: 0, redeemed: 0, sales: 0 });
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [rewardName, setRewardName] = useState("");
  const [visitsRequired, setVisitsRequired] = useState("6");
  const [rewardDescription, setRewardDescription] = useState("");
  const [rewardCategory, setRewardCategory] = useState("Food");
  const [rewardValidityDays, setRewardValidityDays] = useState("15");
  const [rewardTerms, setRewardTerms] = useState("");
  const [customerSearch, setCustomerSearch] = useState("");
  const [savingReward, setSavingReward] = useState(false);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [savingLogo, setSavingLogo] = useState(false);
  const [instagramUrl, setInstagramUrl] = useState("");
  const [googleReviewsUrl, setGoogleReviewsUrl] = useState("");
  const [minimumBillAmount, setMinimumBillAmount] = useState("0");
  const [savingMinimumBill, setSavingMinimumBill] = useState(false);
  const [savingBusinessLinks, setSavingBusinessLinks] = useState(false);
  const [qrImage, setQrImage] = useState("");
  const [pendingVisits, setPendingVisits] = useState<PendingVisit[]>([]);
  const [customersList, setCustomersList] = useState<Customer[]>([]);
  const [processingVisit, setProcessingVisit] = useState("");
  const [readyRewardCustomers, setReadyRewardCustomers] = useState<ReadyRewardCustomer[]>([]);
  const [redeemingReward, setRedeemingReward] = useState("");
  const [editingRewardId, setEditingRewardId] = useState("");
  const [editRewardName, setEditRewardName] = useState("");
  const [editVisitsRequired, setEditVisitsRequired] = useState("6");
  const [editRewardDescription, setEditRewardDescription] = useState("");
  const [editRewardCategory, setEditRewardCategory] = useState("Food");
  const [editRewardValidityDays, setEditRewardValidityDays] = useState("15");
  const [editRewardTerms, setEditRewardTerms] = useState("");
  const [savingRewardEdit, setSavingRewardEdit] = useState(false);

  async function loadWorkspace(userId: string) {
    if (!supabase) return;
    const { data, error } = await supabase
      .from("businesses")
      .select("id,business_name,address,phone,opening_hours,logo_url,instagram_url,google_reviews_url,minimum_bill_amount")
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
    setInstagramUrl(data.instagram_url ?? "");
    setGoogleReviewsUrl(data.google_reviews_url ?? "");
    setMinimumBillAmount(String(data.minimum_bill_amount ?? 0));
    const visitUrl = window.location.origin + "/visit/" + data.id;
    try { setQrImage(await QRCode.toDataURL(visitUrl, { width: 280, margin: 2, errorCorrectionLevel: "H" })); } catch { setQrImage(""); }
    setNeedsSetup(false);
    setMessage("Aapka Business Dashboard Ready Hai.");
    const [customers, visits, redeemed, rewardRows, pendingRows, customerRows] = await Promise.all([
      supabase.from("customers").select("id", { count: "exact", head: true }).eq("business_id", data.id),
      supabase.from("visits").select("id,bill_amount", { count: "exact" }).eq("business_id", data.id),
      supabase.from("reward_redemptions").select("id", { count: "exact", head: true }).eq("business_id", data.id),
      supabase.from("rewards").select("id,reward_name,visits_required,description,category,validity_days,terms_conditions,active").eq("business_id", data.id).order("visits_required", { ascending: true }),
      supabase.from("pending_visits").select("id,customer_name,customer_phone,created_at").eq("business_id", data.id).eq("status", "pending").order("created_at", { ascending: true }),
      supabase.from("customers").select("id,name,phone").eq("business_id", data.id).order("created_at", { ascending: true })
    ]);
    setStats({
      customers: customers.count ?? 0,
      visits: visits.count ?? 0,
      redeemed: redeemed.count ?? 0,
      sales: (visits.data ?? []).reduce((sum: number, row: { bill_amount: number | null }) => sum + Number(row.bill_amount ?? 0), 0)
    });
    const countErrors = [
      customers.error ? "Customers: " + customers.error.message : "",
      visits.error ? "Visits: " + visits.error.message : "",
      redeemed.error ? "Rewards Redeemed: " + redeemed.error.message : ""
    ].filter(Boolean);
    if (countErrors.length) {
      setMessage("Dashboard Data Access Error — " + countErrors.join(" | "));
    } else if (customers.count === 0 && visits.count === 0) {
      setMessage("Dashboard Ready Hai. Abhi Is Business Ke Liye Koi Approved Visit Record Nahi Mila.");
    } else {
      setMessage("Aapka Business Dashboard Ready Hai.");
    }
    if (rewardRows.error) setMessage("Rewards Load Nahi Hue: " + rewardRows.error.message);
    else setRewards((rewardRows.data ?? []) as Reward[]);
    if (!pendingRows.error) setPendingVisits((pendingRows.data ?? []) as PendingVisit[]);
    else setMessage("Visit Requests Load Nahi Hui: " + pendingRows.error.message);
    if (!customerRows.error) setCustomersList((customerRows.data ?? []) as Customer[]);
    const { data: readyRows, error: readyError } = await supabase.rpc("giftora_owner_reward_ready_customers", { p_business_id: data.id });
    if (!readyError) setReadyRewardCustomers((readyRows ?? []) as ReadyRewardCustomer[]);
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
    const validity = Number(rewardValidityDays);
    if (!rewardName.trim() || !Number.isInteger(required) || required < 1 || required > 100 || !Number.isInteger(validity) || validity < 1 || validity > 100) {
      setMessage("Reward Name Aur 1 Se 100 Tak Visits Ki Sankhya Dalein.");
      return;
    }
    setSavingReward(true);
    const { data, error } = await supabase.from("rewards").insert({
      business_id: business.id,
      reward_name: rewardName.trim(),
      visits_required: required,
      description: rewardDescription.trim() || null,
      category: rewardCategory,
      validity_days: validity,
      terms_conditions: rewardTerms.trim() || null,
      active: true
    }).select("id,reward_name,visits_required,description,category,validity_days,terms_conditions,active").single();
    setSavingReward(false);
    if (error) { setMessage("Reward Save Nahi Hua: " + error.message); return; }
    setRewards((current) => [...current, data as Reward].sort((a, b) => a.visits_required - b.visits_required));
    setRewardName("");
    setVisitsRequired("6");
    setRewardDescription("");
    setRewardCategory("Food");
    setRewardValidityDays("15");
    setRewardTerms("");
    setMessage("Reward Successfully Save Ho Gaya.");
  }

  async function toggleReward(reward: Reward) {
    if (!supabase || !business) return;
    const { error } = await supabase.from("rewards").update({ active: !reward.active }).eq("id", reward.id).eq("business_id", business.id);
    if (error) { setMessage("Reward Update Nahi Hua: " + error.message); return; }
    setRewards((current) => current.map((item) => item.id === reward.id ? { ...item, active: !item.active } : item));
    setMessage("Reward Status Update Ho Gaya Hai.");
  }

  function startRewardEdit(reward: Reward) {
    setEditingRewardId(reward.id);
    setEditRewardName(reward.reward_name);
    setEditVisitsRequired(String(reward.visits_required));
    setEditRewardDescription(reward.description ?? "");
    setEditRewardCategory(reward.category || "Other");
    setEditRewardValidityDays(String(reward.validity_days || 15));
    setEditRewardTerms(reward.terms_conditions ?? "");
  }

  function cancelRewardEdit() {
    setEditingRewardId("");
    setEditRewardName("");
    setEditVisitsRequired("6");
    setEditRewardDescription("");
    setEditRewardCategory("Food");
    setEditRewardValidityDays("15");
    setEditRewardTerms("");
  }

  async function saveRewardEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !business || !editingRewardId) return;
    const required = Number(editVisitsRequired);
    const validity = Number(editRewardValidityDays);
    if (!editRewardName.trim() || !Number.isInteger(required) || required < 1 || required > 100 || !Number.isInteger(validity) || validity < 1 || validity > 100) {
      setMessage("Reward Name Aur 1 Se 100 Tak Visits Ki Sankhya Dalein.");
      return;
    }
    setSavingRewardEdit(true);
    const { data, error } = await supabase.from("rewards")
      .update({
        reward_name: editRewardName.trim(),
        visits_required: required,
        description: editRewardDescription.trim() || null,
        category: editRewardCategory,
        validity_days: validity,
        terms_conditions: editRewardTerms.trim() || null
      })
      .eq("id", editingRewardId)
      .eq("business_id", business.id)
      .select("id,reward_name,visits_required,description,category,validity_days,terms_conditions,active")
      .single();
    setSavingRewardEdit(false);
    if (error) { setMessage("Reward Edit Nahi Hua: " + error.message); return; }
    setRewards(current => current.map(item => item.id === editingRewardId ? data as Reward : item).sort((a,b) => a.visits_required - b.visits_required));
    cancelRewardEdit();
    setMessage("Reward Successfully Update Ho Gaya. Customer Page Par Nayi Settings Agli Login/Refresh Par Dikhegi.");
  }

  async function uploadLogo(selectedFile: File = logoFile as File) {
    if (!supabase || !business || !selectedFile) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(selectedFile.type) || selectedFile.size > 2 * 1024 * 1024) {
      setMessage("Logo PNG, JPG Ya WEBP Format Mein Ho Aur Size 2 MB Se Kam Ho.");
      return;
    }
    setSavingLogo(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setSavingLogo(false); setMessage("Kripya Dobara Login Karein."); return; }
    const ext = selectedFile.name.split(".").pop()?.toLowerCase() || "png";
    const path = user.id + "/" + business.id + "/logo-" + Date.now() + "." + ext;
    const { error: uploadError } = await supabase.storage.from("business-logos").upload(path, selectedFile, { upsert: true, contentType: selectedFile.type });
    if (uploadError) { setSavingLogo(false); setMessage("Logo Upload Karne Ke Liye Storage Setup Zaroori Hai: " + uploadError.message); return; }
    const { data: publicUrl } = supabase.storage.from("business-logos").getPublicUrl(path);
    const { error: saveError } = await supabase.from("businesses").update({ logo_url: publicUrl.publicUrl }).eq("id", business.id);
    setSavingLogo(false);
    if (saveError) { setMessage("Logo Upload Ho Gaya, Lekin Save Nahi Hua: " + saveError.message); return; }
    setBusiness({ ...business, logo_url: publicUrl.publicUrl });
    setLogoFile(null);
    setMessage("Business Logo Successfully Update Ho Gaya.");
  }


  async function saveBusinessLinks(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !business) return;
    const validUrl = (value: string) => !value.trim() || /^https:\/\//i.test(value.trim());
    if (!validUrl(instagramUrl) || !validUrl(googleReviewsUrl)) {
      setMessage("Instagram Aur Google Reviews Ke Liye Valid https:// Link Dalein.");
      return;
    }
    setSavingBusinessLinks(true);
    const { error } = await supabase.from("businesses").update({
      instagram_url: instagramUrl.trim() || null,
      google_reviews_url: googleReviewsUrl.trim() || null
    }).eq("id", business.id);
    setSavingBusinessLinks(false);
    if (error) { setMessage("Business Links Save Nahi Hue: " + error.message); return; }
    setBusiness({ ...business, instagram_url: instagramUrl.trim() || null, google_reviews_url: googleReviewsUrl.trim() || null });
    setMessage("Instagram Aur Google Reviews Links Save Ho Gaye.");
  }

  async function saveMinimumBill(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !business) return;
    const amount = Number(minimumBillAmount);
    if (!Number.isFinite(amount) || amount < 0 || amount > 10000000) {
      setMessage("Minimum Bill Amount Sahi Dalein. Zero Ka Matlab Koi Minimum Nahi.");
      return;
    }
    setSavingMinimumBill(true);
    const { error } = await supabase.from("businesses").update({ minimum_bill_amount: amount }).eq("id", business.id);
    setSavingMinimumBill(false);
    if (error) { setMessage("Minimum Bill Amount Save Nahi Hua: " + error.message); return; }
    setBusiness({ ...business, minimum_bill_amount: amount });
    setMessage("Minimum Bill Amount Save Ho Gaya.");
  }

  async function processVisit(visitId: string, approve: boolean) {
    if (!supabase || !business) return;
    let billAmount: number | null = null;
    if (approve) {
      const entered = window.prompt("Is Visit Ka Bill Amount ₹ Mein Dalein. Minimum Bill: ₹" + Number(business.minimum_bill_amount || 0).toFixed(2));
      if (entered === null) return;
      billAmount = Number(entered);
      if (!Number.isFinite(billAmount) || billAmount < 0) { setMessage("Valid Bill Amount Dalein."); return; }
      if (billAmount < Number(business.minimum_bill_amount || 0)) {
        setMessage("Bill Minimum ₹" + Number(business.minimum_bill_amount).toFixed(2) + " Hona Chahiye.");
        return;
      }
    }
    setProcessingVisit(visitId);
    const { error } = await supabase.rpc("giftora_process_pending_visit", { p_pending_id: visitId, p_approve: approve, p_bill_amount: billAmount });
    if (error) {
      setProcessingVisit("");
      setMessage("Visit Update Nahi Hui: " + error.message + ". Kya Supabase Migration 004 Run Hui Hai?");
      return;
    }
    setPendingVisits(current => current.filter(item => item.id !== visitId));
    if (approve) {
      const [customerCount, visitCount] = await Promise.all([
        supabase.from("customers").select("id", { count: "exact", head: true }).eq("business_id", business.id),
        supabase.from("visits").select("id,bill_amount", { count: "exact" }).eq("business_id", business.id)
      ]);
      setStats(current => ({
        ...current,
        customers: customerCount.count ?? current.customers,
        visits: visitCount.count ?? current.visits,
        sales: (visitCount.data ?? []).reduce((sum: number, row: { bill_amount: number | null }) => sum + Number(row.bill_amount ?? 0), 0)
      }));
    }
    setProcessingVisit("");
    setMessage(approve ? "Visit Approve Ho Gayi. Customer Ki Visit Successfully Add Ho Gayi." : "Visit Request Reject Kar Di Gayi.");
  }

  async function setCustomerPin(customer: Customer) {
    if (!supabase) return;
    const pin = window.prompt("Customer Ko 4-Digit Temporary PIN Dein. PIN Customer Ko Private Mein Batayein.");
    if (pin === null) return;
    if (!/^[0-9]{4}$/.test(pin)) { setMessage("PIN Bilkul 4 Digit Ka Hona Chahiye."); return; }
    const { error } = await supabase.rpc("giftora_owner_set_customer_pin", { p_customer_id: customer.id, p_pin: pin });
    if (error) { setMessage("PIN Save Nahi Hua: " + error.message); return; }
    setMessage(customer.name + " Ka Customer PIN Set Ho Gaya. Customer Ko PIN Private Mein De Dein.");
  }

  async function redeemReward(customer: ReadyRewardCustomer) {
    if (!supabase || !business || redeemingReward) return;
    const key = customer.customer_id + ":" + customer.reward_id;
    setRedeemingReward(key);
    const { error } = await supabase.rpc("giftora_redeem_customer_reward", {
      p_customer_id: customer.customer_id,
      p_reward_id: customer.reward_id
    });
    setRedeemingReward("");
    if (error) { setMessage("Reward Redeem Nahi Hua: " + error.message); return; }
    setReadyRewardCustomers(current => current.filter(item => !(item.customer_id === customer.customer_id && item.reward_id === customer.reward_id)));
    const { count } = await supabase.from("reward_redemptions").select("id", { count: "exact", head: true }).eq("business_id", business.id);
    setStats(current => ({ ...current, redeemed: count ?? current.redeemed }));
    setMessage("Reward Successfully Redeem Ho Gaya. Customer Ke Next Reward Cycle Ki Counting Shuru Ho Gayi.");
  }

  async function logout() {
    await supabase?.auth.signOut();
    window.location.href = "/login";
  }

  return (
    <main className="shell dashboard-shell">
      <nav className="nav dashboard-nav"><div className="business-brand-wrap"><label className="business-avatar-edit" title="Change Logo" style={{width:44,height:44,minWidth:44,maxWidth:44,flex:"0 0 44px",overflow:"hidden",borderRadius:12,position:"relative",display:"block"}}>{business?.logo_url ? <img src={business.logo_url} alt={business.business_name + " Logo"} style={{display:"block",width:44,height:44,minWidth:44,maxWidth:44,minHeight:44,maxHeight:44,objectFit:"cover",borderRadius:12}} /> : <span className="brand-placeholder" style={{width:44,height:44,minWidth:44,maxWidth:44,borderRadius:12}}>{(business?.business_name || "G").slice(0,1).toUpperCase()}</span>}<span className="avatar-camera">✎</span><input type="file" accept="image/png,image/jpeg,image/webp" aria-label="Change Logo" onChange={e => { const file = e.target.files?.[0]; if (file) uploadLogo(file); e.currentTarget.value = ""; }} /></label><span className="business-brand-text"><strong>{business?.business_name || "GIFTORA"}</strong><small>{business ? "Business Dashboard" : "Loyalty Platform"}</small></span></div><button className="ghost" onClick={logout}>Logout</button></nav>
      <div className="dashhead dashboard-hero">
        <span className="tag">BUSINESS DASHBOARD</span>
        <h1>{business?.business_name ?? "Aapka Business"}</h1>
        <p>{email}</p>
        <p>{message}</p>
        {needsSetup && <Link className="button" href="/business-setup">Add Business Details →</Link>}
      </div>
      {business && <>
        <section className="stats dashboard-stats">
          <article><span>Total Customers</span><strong>{stats.customers}</strong></article>
          <article><span>Total Visits</span><strong>{stats.visits}</strong></article>
          <article><span>Rewards Redeemed</span><strong>{stats.redeemed}</strong></article>
          <article><span>Total Sales (Private)</span><strong>₹{stats.sales.toFixed(2)}</strong></article>
        </section>

        <section className="panel dashboard-panel" style={{ maxWidth: "none", marginTop: 20 }}>
          <h2>Customer Visit Requests</h2>
          <p>Customer QR Scan Karke Apna Naam Aur Mobile Number Dalega. Visit Count Hone Se Pehle Aap Approval Dein.</p>
          {pendingVisits.length === 0 ? <p>Abhi Koi New Visit Request Nahi Hai.</p> : <div style={{ display: "grid", gap: 10 }}>
            {pendingVisits.map(visit => <article key={visit.id} style={{ border: "1px solid #ececf2", borderRadius: 12, padding: 14, display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
              <div><b>{visit.customer_name}</b><p style={{ margin: "4px 0" }}>{visit.customer_phone}</p><small>{new Date(visit.created_at).toLocaleString()}</small></div>
              <div style={{ display: "flex", gap: 8 }}><button className="button" type="button" disabled={!!processingVisit} onClick={() => processVisit(visit.id, true)}>{processingVisit === visit.id ? "Please Wait..." : "Approve Visit"}</button><button className="ghost" type="button" disabled={!!processingVisit} onClick={() => processVisit(visit.id, false)}>Reject</button></div>
            </article>)}
          </div>}
        </section>
        <section className="panel" style={{ maxWidth: "none", marginTop: 20 }}>
          <h2>Customer PIN Setup</h2>
          <p>Visit Approve Hone Ke Baad Customer Ka 4-Digit PIN Set Karein.</p>
          {customersList.length === 0 ? <p>Abhi Koi Customer Nahi Hai.</p> : <><div style={{position:"relative",maxWidth:420,marginBottom:12}}><span style={{position:"absolute",left:13,top:12,fontSize:18,color:"#777"}}>⌕</span><input aria-label="Search customers by mobile number or name" value={customerSearch} onChange={e => setCustomerSearch(e.target.value)} placeholder="Search By Mobile Number Or Name..." style={{width:"100%",padding:"12px 14px 12px 42px",border:"1px solid var(--line)",borderRadius:12}} /></div><div style={{display:"grid",gap:10}}>{customersList.filter(customer => (customer.phone + " " + customer.name).toLowerCase().includes(customerSearch.trim().toLowerCase())).map(customer => <article key={customer.id} style={{border:"1px solid var(--line)",borderRadius:12,padding:12,display:"flex",justifyContent:"space-between",gap:10,alignItems:"center",flexWrap:"wrap"}}><div><b>{customer.name}</b><p style={{margin:"4px 0"}}>{customer.phone}</p></div><button className="button" type="button" onClick={()=>setCustomerPin(customer)}>Set / Reset PIN</button></article>)}</div>{customersList.filter(customer => (customer.phone + " " + customer.name).toLowerCase().includes(customerSearch.trim().toLowerCase())).length === 0 && <p>Koi Customer Match Nahi Hua.</p>}</>}
          <h2>Rewards Ready For Redemption</h2>
          <p>Jin Customers Ki Required Visits Complete Ho Gayi Hain, Unka Reward Yahan Se Redeem Karein.</p>
          {readyRewardCustomers.length === 0 ? <p>Abhi Koi Customer Reward Redemption Ke Liye Ready Nahi Hai.</p> : <div style={{ display: "grid", gap: 10 }}>
            {readyRewardCustomers.map(customer => {
              const key = customer.customer_id + ":" + customer.reward_id;
              return <article key={key} style={{ border: "1px solid #ececf2", borderRadius: 12, padding: 14, display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                <div><b>{customer.customer_name}</b><p style={{ margin: "4px 0" }}>{customer.customer_phone}</p><small>{customer.reward_name} • {customer.new_visits}/{customer.visits_required} Visits</small></div>
                <button className="button" type="button" disabled={!!redeemingReward} onClick={() => redeemReward(customer)}>{redeemingReward === key ? "Please Wait..." : "Redeem Reward"}</button>
              </article>;
            })}
          </div>}
        </section>
        <section className="panel" style={{ maxWidth: "none", marginTop: 20 }}>
          <h2>Business Information</h2>
          <p><b>Address:</b> {business.address || "Not Added"}</p>
          <form onSubmit={saveMinimumBill} style={{ display: "grid", gap: 10, maxWidth: 560, margin: "16px 0" }}>
            <h3 style={{ marginBottom: 0 }}>Minimum Bill Amount (Private)</h3>
            <p style={{ margin: 0 }}>Har Approved Visit Ke Bill Ko Staff Verify Karega. Customer Ko Bill Amount Nahi Dikhega.</p>
            <label>Minimum Bill Amount (₹)<input type="number" min="0" step="0.01" value={minimumBillAmount} onChange={e => setMinimumBillAmount(e.target.value)} /></label>
            <small>0 Ka Matlab Minimum Bill Ki Koi Limit Nahi.</small>
            <button className="button" type="submit" disabled={savingMinimumBill}>{savingMinimumBill ? "Saving..." : "Save Minimum Bill"}</button>
          </form>
          <p><b>Mobile Number:</b> {business.phone || "Not Added"}</p>
          <p><b>Opening Hours:</b> {business.opening_hours || "Not Added"}</p>
          <form onSubmit={saveBusinessLinks} style={{ display: "grid", gap: 12, marginTop: 16, maxWidth: 560 }}>
            <h3 style={{ marginBottom: 0 }}>Social Links</h3>
            <label>Instagram Link<input type="url" value={instagramUrl} onChange={e => setInstagramUrl(e.target.value)} placeholder="https://www.instagram.com/yourpage/" /></label>
            <label>Google Reviews Link<input type="url" value={googleReviewsUrl} onChange={e => setGoogleReviewsUrl(e.target.value)} placeholder="https://g.page/r/your-review-link" /></label>
            <button className="button" type="submit" disabled={savingBusinessLinks}>{savingBusinessLinks ? "Saving..." : "Save Business Links"}</button>
          </form>
        </section>
        <section className="panel" style={{ maxWidth: "none", marginTop: 20 }}>
          <h2>Customer Rewards</h2>
          <p>Reward Ke Liye Required Visits Set Karein.</p>
          <form onSubmit={addReward} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 12 }}>
            <label>Reward Name<input required value={rewardName} onChange={e => setRewardName(e.target.value)} placeholder="Example: Free Coffee" /></label>
            <div className="reward-choice"><label>Visits Required</label><div className="reward-options">{[6, 8].map(count => <button key={count} type="button" aria-pressed={visitsRequired === String(count)} className={visitsRequired === String(count) ? "reward-option selected" : "reward-option"} onClick={() => setVisitsRequired(String(count))}><strong>{count} Visits</strong><span>{count} Successful Visits Ke Baad</span></button>)}</div><small>Visit Sirf Aapke Approve Karne Ke Baad Count Hogi.</small></div>
            <label>Reward Details<input value={rewardDescription} onChange={e => setRewardDescription(e.target.value)} placeholder="Example: Any Regular Coffee" /></label>
            <label>Reward Category<select value={rewardCategory} onChange={e => setRewardCategory(e.target.value)}><option>Food</option><option>Drinks</option><option>Discount</option><option>Special Gift</option><option>Other</option></select></label>
            <label>Reward Validity (1–100 Days)<input type="number" min="1" max="100" step="1" required value={rewardValidityDays} onChange={e => setRewardValidityDays(e.target.value)} placeholder="Enter Days" /></label>
            <label>Terms & Conditions (Optional)<input value={rewardTerms} onChange={e => setRewardTerms(e.target.value)} placeholder="Example: Dine-in only, one-time use" /></label>
            <button className="button" disabled={savingReward} style={{ alignSelf: "end", marginBottom: 18 }}>{savingReward ? "Save Ho Raha Hai..." : "Add Reward"}</button>
          </form>
          <h3>Your Rewards</h3>
          {rewards.length === 0 ? <p>Abhi Koi Reward Add Nahi Kiya Gaya Hai.</p> : <div style={{ display: "grid", gap: 10 }}>
            {rewards.map(reward => <article key={reward.id} style={{ border: "1px solid #ececf2", borderRadius: 12, padding: 14, display: "grid", gap: 12 }}>
              {editingRewardId === reward.id ? <form onSubmit={saveRewardEdit} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 12 }}>
                <label>Reward Name<input required value={editRewardName} onChange={e => setEditRewardName(e.target.value)} /></label>
                <label>Visits Required<select value={editVisitsRequired} onChange={e => setEditVisitsRequired(e.target.value)} style={{ width: "100%", padding: 12, border: "1px solid var(--line)", borderRadius: 10 }}>{[6,8].map(count => <option key={count} value={count}>{count} Visits</option>)}</select></label>
                <label>Reward Details<input value={editRewardDescription} onChange={e => setEditRewardDescription(e.target.value)} /></label>
                <label>Reward Category<select value={editRewardCategory} onChange={e => setEditRewardCategory(e.target.value)}>{["Food","Drinks","Discount","Special Gift","Other"].map(v => <option key={v}>{v}</option>)}</select></label>
                <label>Reward Validity (1–100 Days)<input type="number" min="1" max="100" step="1" required value={editRewardValidityDays} onChange={e => setEditRewardValidityDays(e.target.value)} placeholder="Enter Days" /></label>
                <label>Terms & Conditions<input value={editRewardTerms} onChange={e => setEditRewardTerms(e.target.value)} placeholder="Example: Dine-in only, one-time use" /></label>
                <div style={{ display: "flex", gap: 8, alignItems: "end", flexWrap: "wrap" }}>
                  <button className="button" type="submit" disabled={savingRewardEdit}>{savingRewardEdit ? "Saving..." : "Save Changes"}</button>
                  <button className="ghost" type="button" onClick={cancelRewardEdit} disabled={savingRewardEdit}>Cancel</button>
                </div>
              </form> : <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                <div><b>{reward.reward_name}</b><p style={{ margin: "4px 0" }}>{reward.visits_required} Visits Required • {reward.category} • Valid {reward.validity_days} Days {reward.description ? "• " + reward.description : ""}{reward.terms_conditions ? " • " + reward.terms_conditions : ""}</p><small>{reward.active ? "Active" : "Paused"}</small></div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button className="ghost" type="button" onClick={() => startRewardEdit(reward)}>Edit Reward</button>
                  <button className="ghost" type="button" onClick={() => toggleReward(reward)}>{reward.active ? "Pause Reward" : "Activate Reward"}</button>
                </div>
              </div>}
            </article>)}
          </div>}
        </section>
        <section className="panel" style={{ maxWidth: "none", marginTop: 20 }}>
          <h2>Your Business QR Code</h2>{qrImage ? <div style={{ display: "grid", justifyItems: "start", gap: 10 }}><img src={qrImage} alt="Business QR code" style={{ width: 240, height: 240, border: "1px solid #ececf2", borderRadius: 12, padding: 8, background: "white" }} /><a className="button" href={qrImage} download={(business.business_name || "business").replace(/[^a-z0-9]+/gi, "-").toLowerCase() + "-giftora-qr.png"}>Download QR Code</a></div> : <p>QR code tayyar nahi ho paya. Page refresh karke dekhein.</p>}
        </section>
      </>}
    </main>
  );
}
