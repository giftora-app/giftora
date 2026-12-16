"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type BusinessInfo = { id: string; business_name: string; logo_url: string | null };

export default function VisitPage() {
  const params = useParams<{ businessId: string }>();
  const router = useRouter();
  const businessId = params.businessId;
  const [business, setBusiness] = useState<BusinessInfo | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [verified, setVerified] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [message, setMessage] = useState("Loading Business...");
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!supabase || !businessId) { setMessage("Check-in Is Unavailable. Please Try Again."); return; }
      const [{ data, error }, { data: authData }] = await Promise.all([
        supabase.rpc("giftora_public_business", { p_business_id: businessId }),
        supabase.auth.getUser()
      ]);
      if (!active) return;
      if (error || !data) { setMessage("Business Nahi Mila Ya Check-in Active Nahi Hai."); return; }
      setBusiness(data as BusinessInfo);
      const user = authData.user;
      if (user?.phone && user.phone_confirmed_at) {
        setPhone(user.phone);
        setVerified(true);
        setMessage("Aapka Mobile Number Verified Hai. Apna Naam Dalein.");
      } else {
        setMessage("");
      }
    }
    load();
    return () => { active = false; };
  }, [businessId]);

  async function sendOtp(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || loading) return;
    const clean = phone.trim();
    const digits = clean.replace(/\\D/g, "");
    if (digits.length < 10 || digits.length > 15) { setMessage("Sahi Mobile Number Country Code Ke Saath Dalein."); return; }
    setLoading(true); setMessage("");
    const { error } = await supabase.auth.signInWithOtp({ phone: clean, options: { shouldCreateUser: true } });
    setLoading(false);
    if (error) { setMessage("OTP Send Nahi Hua. Mobile OTP Service Setup Check Karein. " + error.message); return; }
    setOtpSent(true);
    setMessage("Aapke Mobile Number Par OTP Bheja Gaya Hai.");
  }

  async function verifyOtp(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || loading) return;
    setLoading(true); setMessage("");
    const { error } = await supabase.auth.verifyOtp({ phone: phone.trim(), token: otp.trim(), type: "sms" });
    setLoading(false);
    if (error) { setMessage("OTP Verify Nahi Hua. Code Check Karke Dobara Try Karein."); return; }
    setVerified(true); setOtpSent(false); setOtp("");
    setMessage("Mobile Number Verify Ho Gaya. Ab Apna Naam Dalein.");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || loading || !business || !verified) return;
    const cleanName = name.trim();
    if (cleanName.length < 2) { setMessage("Kripya Apna Sahi Naam Dalein."); return; }
    setLoading(true); setMessage("");
    const { error } = await supabase.rpc("giftora_request_verified_visit", {
      p_business_id: businessId, p_customer_name: cleanName
    });
    setLoading(false);
    if (error) { setMessage("Visit Request Submit Nahi Hui. " + error.message); return; }
    setSubmitted(true);
  }

  return <main className="auth"><section className="panel">
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", margin: "0 0 18px" }}>
      <span className="tag" style={{ display: "block", margin: "0 0 12px", lineHeight: 1.4, fontSize: 10, letterSpacing: 1.8 }}>GIFTORA CUSTOMER CHECK-IN</span>
      {business?.logo_url && <div style={{ width: 76, height: 76, margin: "0 auto", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", borderRadius: 16, background: "#fff" }}><img src={business.logo_url} alt="Business Logo" style={{ width: "100%", height: "100%", objectFit: "contain", display: "block", float: "none" }} /></div>}
    </div>
    <h1 style={{ marginTop: 8 }}>{business?.business_name ?? "Business Check-in"}</h1>
    {submitted ? <>
      <h2>Visit Request Sent!</h2>
      <p>Aapki Visit Request {business?.business_name} Ko Mil Gayi Hai. Staff Approve Karega Tabhi Visit Count Hogi.</p>
      <button className="button" onClick={() => router.push("/customer/dashboard/" + businessId)}>View My Rewards</button>
    </> : !verified ? <>
      {!otpSent ? <form onSubmit={sendOtp} style={{ display: "grid", gap: 12 }}>
        <p style={{ background: "#f1edff", color: "#5540b8", borderLeft: "4px solid #6d4aff", borderRadius: 10, padding: "14px 16px", fontSize: 16, lineHeight: 1.65, fontWeight: 500, margin: "4px 0 10px" }}>Mobile Number Daal Kar OTP Verify Karein. Iske Baad Aapki Visit Request {business?.business_name || "Is Business"} Ko Bhej Di Jayegi.</p>
        <label>Mobile Number<input required type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="+91 98765 43210" /></label>
        <button className="button" disabled={loading}>{loading ? "Sending OTP..." : "Send OTP"}</button>
      </form> : <form onSubmit={verifyOtp} style={{ display: "grid", gap: 12 }}>
        <label>Verification Code<input required inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={otp} onChange={e => setOtp(e.target.value)} placeholder="Enter OTP" /></label>
        <button className="button" disabled={loading}>{loading ? "Verifying..." : "Verify OTP"}</button>
        <button type="button" className="ghost" onClick={() => { setOtpSent(false); setOtp(""); }}>Change Mobile Number</button>
      </form>}
    </> : <form onSubmit={submit} style={{ display: "grid", gap: 12 }}>
      <p>Mobile Number Verified: {phone}. Apna Naam Dalein. Staff Approval Ke Baad Visit Count Hogi.</p>
      <label>Your Name<input required minLength={2} maxLength={80} value={name} onChange={e => setName(e.target.value)} placeholder="Apna Naam" autoComplete="name" /></label>
      <button className="button" disabled={loading || !business}>{loading ? "Submitting..." : "Send Visit Request"}</button>
    </form>}
    {message && <p role="status" aria-live="polite">{message}</p>}
    <Link className="ghost" href="/" style={{ fontSize: 14, padding: "8px 12px", minHeight: 0, width: "fit-content", marginTop: 4 }}>GIFTORA Home</Link>
  </section></main>;
}
