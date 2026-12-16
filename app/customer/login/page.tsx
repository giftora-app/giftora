"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function CustomerLogin() {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) { setMessage("App Connection Setup Nahi Hai."); return; }
    const clean = phone.trim();
    const digits = clean.replace(/\\D/g, "");
    if (digits.length < 10 || digits.length > 15) { setMessage("Sahi Mobile Number Dalein, Country Code Ke Saath."); return; }
    setLoading(true); setMessage("");
    const { error } = await supabase.auth.signInWithOtp({ phone: clean, options: { shouldCreateUser: true } });
    setLoading(false);
    if (error) { setMessage("OTP Send Nahi Hua. Mobile OTP Service Abhi Configure Nahi Ho Sakti Ya Number Check Karein. " + error.message); return; }
    setSent(true);
    setMessage("Aapke Mobile Number Par Verification Code Bheja Gaya Hai.");
  }

  async function verifyCode(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setLoading(true); setMessage("");
    const { error } = await supabase.auth.verifyOtp({ phone: phone.trim(), token: otp.trim(), type: "sms" });
    setLoading(false);
    if (error) { setMessage("Code Verify Nahi Hua. Dobara Check Karke Try Karein."); return; }
    router.replace("/customer/dashboard");
  }

  return <main className="auth"><section className="panel">
    <span className="tag">GIFTORA CUSTOMER</span>
    <h1>Customer Login</h1>
    <p>Apna Mobile Number Verify Karke Apni Visits Aur Rewards Dekhein.</p>
    {!sent ? <form onSubmit={sendCode}>
      <label>Mobile Number<input required type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="+91 98765 43210"/></label>
      <button className="button" disabled={loading}>{loading ? "Sending..." : "Send OTP"}</button>
    </form> : <form onSubmit={verifyCode}>
      <label>Verification Code<input required inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={otp} onChange={e=>setOtp(e.target.value)} placeholder="Enter OTP"/></label>
      <button className="button" disabled={loading}>{loading ? "Verifying..." : "Verify & Continue"}</button>
      <button type="button" className="ghost" style={{width:"100%",marginTop:10}} onClick={()=>{setSent(false);setOtp("");setMessage("");}}>Change Mobile Number</button>
    </form>}
    {message && <p role="status" aria-live="polite">{message}</p>}
    <p><Link href="/">Giftora Home</Link></p>
  </section></main>;
}
