"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { supabase } from "@/lib/supabase";

type BusinessInfo = { id: string; business_name: string; logo_url: string | null; address?: string | null; phone?: string | null; opening_hours?: string | null; instagram_url?: string | null; google_reviews_url?: string | null; };

export default function VisitPage() {
  const params = useParams<{ businessId: string }>();
  const businessId = params.businessId;
  const [business, setBusiness] = useState<BusinessInfo | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("Loading Business...");
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [sessionReady, setSessionReady] = useState(false);
  const [returningCustomer, setReturningCustomer] = useState(false);\n  const [sessionReady, setSessionReady] = useState(false);\n  const [returningCustomer, setReturningCustomer] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!supabase || !businessId) { setMessage("Check-in Is Unavailable. Please Try Again."); return; }
      const { data, error } = await supabase.rpc("giftora_public_business", { p_business_id: businessId });
      if (!active) return;
      if (error || !data) { setMessage("Business Nahi Mila Ya Check-in Active Nahi Hai."); return; }
      setBusiness(data as BusinessInfo);
      setMessage("");
    }
    load();
    async function restoreCustomer() {
      try {
        const response = await fetch(`/api/customer-session?businessId=${encodeURIComponent(businessId)}`, { credentials: "same-origin", cache: "no-store" });
        const result = await response.json().catch(() => ({}));
        if (active && response.ok && result?.data?.business) {
          setPhone(result.data.phone || "");
          setName("Returning Customer");
          setReturningCustomer(true);
        }
      } catch {} finally { if (active) setSessionReady(true); }
    }
    restoreCustomer();
    return () => { active = false; };
  }, [businessId]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || loading || !business) return;
    const cleanName = name.trim();
    const cleanPhone = phone.trim();
    const digits = cleanPhone.replace(/\D/g, "");
    if (!returningCustomer && cleanName.length < 2) { setMessage("Apna Sahi Naam Dalein."); return; }
    if (!returningCustomer && (digits.length < 10 || digits.length > 15)) { setMessage("Sahi Mobile Number Dalein."); return; }
    setLoading(true); setMessage("");
    try {
      const response = await fetch("/api/visit-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessId,
          ...(returningCustomer ? {} : { customerName: cleanName, customerPhone: cleanPhone })
        })
      });
      const result = await response.json().catch(() => ({}));
      setLoading(false);
      if (!response.ok) {
        setMessage(result.error || "Visit Request Submit Nahi Hui. Please Try Again.");
        return;
      }
      setSubmitted(true);
    } catch {
      setLoading(false);
      setMessage("Network Problem. Please Try Again.");
    }
  }

  return <main className="auth"><section className="panel">
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", margin: "0 0 18px" }}>
      <span className="tag" style={{ display: "block", margin: "0 0 12px", lineHeight: 1.4, fontSize: 10, letterSpacing: 1.8 }}>GIFTORA CUSTOMER CHECK-IN</span>
      {business?.logo_url && <div style={{ width: 76, height: 76, margin: "0 auto", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", borderRadius: 16, background: "#fff" }}><img src={business.logo_url} alt="Business Logo" style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }} /></div>}
    </div>
    <h1 style={{ marginTop: 8 }}>{business ? "Welcome to ❤️" : "Business Check-in"}</h1>
    {business && <p style={{ margin: "4px 0 14px", textAlign: "center", color: "#6b568c", fontSize: 22, lineHeight: 1.35, fontWeight: 700 }}>{business.business_name}</p>}
    {business && <div style={{ display: "grid", gap: 8, textAlign: "left", background: "#f8f5ff", border: "1px solid #e8defa", borderRadius: 14, padding: 14, margin: "12px 0 18px" }}>
      {business.address && <p style={{ margin: 0 }}>📍 {business.address}</p>}
      {business.phone && <p style={{ margin: 0 }}>📞 <a href={"tel:" + business.phone}>{business.phone}</a></p>}
      {business.opening_hours && <p style={{ margin: 0 }}>🕒 {business.opening_hours}</p>}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
        {business.instagram_url?.startsWith("https://") && <a href={business.instagram_url} target="_blank" rel="noreferrer">Instagram</a>}
        {business.google_reviews_url?.startsWith("https://") && <a href={business.google_reviews_url} target="_blank" rel="noreferrer">Google Reviews</a>}
      </div>
    </div>}
    {submitted ? <>
      <h2>Visit Request Sent!</h2>
      <p>Aapki Gift Journey Shuru Ho Gayi Hai! Reward Ki Validity Business Ki Settings Ke Hisab Se Hogi. Staff Approve Karega Tabhi Ye Visit Count Hogi.</p>
      <p>Apni Visits Aur Rewards Dekhne Ke Liye Staff Se 4-Digit PIN Le Kar Customer Login Karein.</p>
      <Link className="button" href={"/customer/login/" + businessId}>Customer Login</Link>
    </> : !sessionReady ? <p>Checking Customer Session...</p> : <form onSubmit={submit} style={{ display: "grid", gap: 12 }}>
      {returningCustomer ? <><p style={{ textAlign: "center", margin: 0 }}>Welcome Back! Aapka registered mobile number: <b>{phone}</b></p><p style={{ textAlign: "center", margin: 0 }}>Visit request bhejne ke baad staff approval zaroori rahega.</p></> : <>
      <label>Your Name<input required minLength={2} maxLength={80} value={name} onChange={e => setName(e.target.value)} placeholder="Apna Naam" autoComplete="name" /></label>
      <label>Mobile Number<input required type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="+91 98765 43210" /></label>
      <p style={{ margin: "4px 0 0", textAlign: "center" }}>Already Registered? <Link href={"/customer/login/" + businessId}>Customer Login</Link></p>
      </>}
      <button className="button" disabled={loading || !business}>{loading ? "Submitting..." : "Send Visit Request"}</button>
    </form>}
    {message && <p role="status" aria-live="polite">{message}</p>}
    <Link className="ghost" href="/" style={{ fontSize: 14, padding: "8px 12px", minHeight: 0, width: "fit-content", marginTop: 4 }}>Home</Link>
    <div style={{ display:"flex",alignItems:"center",justifyContent:"center",gap:6,color:"#91879f",fontSize:11,marginTop:16 }}><img src="/giftora-icon.svg" alt="" style={{width:19,height:19,borderRadius:6}}/>Powered By <b style={{color:"#7040bd"}}>GIFTORA</b></div>
  </section></main>;
}
