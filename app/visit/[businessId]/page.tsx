"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { supabase } from "@/lib/supabase";

type BusinessInfo = { id: string; business_name: string; logo_url: string | null; };

export default function VisitPage() {
  const params = useParams<{ businessId: string }>();
  const businessId = params.businessId;
  const [business, setBusiness] = useState<BusinessInfo | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("Loading business…");
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    async function load() {
      if (!supabase || !businessId) { setMessage("Check-in is unavailable. Please try again."); return; }
      const { data, error } = await supabase.rpc("giftora_public_business", { p_business_id: businessId });
      if (error || !data) { setMessage("Business nahi mila ya check-in active nahi hai."); return; }
      setBusiness(data as BusinessInfo);
      setMessage("");
    }
    load();
  }, [businessId]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setLoading(true);
    const { error } = await supabase.rpc("giftora_request_visit", {
      p_business_id: businessId, p_customer_name: name.trim(), p_customer_phone: phone.trim()
    });
    setLoading(false);
    if (error) { setMessage("Request submit nahi hui: " + error.message + ". Kripya staff se madad lein."); return; }
    setSubmitted(true);
  }

  return (
    <main className="auth">
      <section className="panel">
        <span className="tag">GIFTORA CHECK-IN</span>
        {business?.logo_url && <img src={business.logo_url} alt="Business logo" style={{ width: 88, height: 88, objectFit: "contain", marginBottom: 12 }} />}
        <h1>{business?.business_name ?? "Business check-in"}</h1>
        {submitted ? <>
          <h2>Request sent!</h2>
          <p>Aapki visit request staff ko mil gayi hai. Staff approve karega tabhi visit count hoga. Kripya counter par staff ko batayein.</p>
        </> : <>
          <p>Apna naam aur mobile number bharein. Staff aapki visit verify karke approve karega.</p>
          <form onSubmit={submit} style={{ display: "grid", gap: 12 }}>
            <label>Your name<input required minLength={2} maxLength={80} value={name} onChange={e => setName(e.target.value)} placeholder="Apna naam" /></label>
            <label>Mobile number<input required inputMode="tel" maxLength={20} value={phone} onChange={e => setPhone(e.target.value)} placeholder="Mobile number" /></label>
            <button className="button" disabled={loading || !business}>{loading ? "Submitting…" : "Send visit request"}</button>
          </form>
          <small>Abhi phone number par OTP nahi aata. Visit sirf staff approval ke baad count hogi.</small>
        </>}
        {message && <p>{message}</p>}
        <Link className="ghost" href="/">Giftora home</Link>
      </section>
    </main>
  );
}
