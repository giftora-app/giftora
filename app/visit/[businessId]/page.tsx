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
    return () => { active = false; };
  }, [businessId]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || loading || !business) return;
    const cleanName = name.trim();
    const cleanPhone = phone.trim();
    const digits = cleanPhone.replace(/\\D/g, "");
    if (cleanName.length < 2) { setMessage("Kripya Apna Sahi Naam Dalein."); return; }
    if (digits.length < 10 || digits.length > 15) { setMessage("Kripya 10 Se 15 Digit Ka Sahi Mobile Number Dalein."); return; }

    setLoading(true);
    setMessage("");
    const { error } = await supabase.rpc("giftora_request_visit", {
      p_business_id: businessId, p_customer_name: cleanName, p_customer_phone: cleanPhone
    });
    setLoading(false);
    if (error) { setMessage("Visit Request Submit Nahi Hui. Kripya Details Check Karke Dobara Try Karein Ya Staff Se Madad Lein."); return; }
    setSubmitted(true);
  }

  return (
    <main className="auth">
      <section className="panel">
        <span className="tag">GIFTORA CHECK-IN</span>
        {business?.logo_url && <img src={business.logo_url} alt="Business logo" style={{ width: 88, height: 88, objectFit: "contain", marginBottom: 12 }} />}
        <h1>{business?.business_name ?? "Business Check-in"}</h1>
        {submitted ? <>
          <h2>Request Sent!</h2>
          <p>Aapki Visit Request Staff Ko Mil Gayi Hai. Staff Approve Karega Tabhi Visit Count Hogi. Kripya Counter Par Staff Ko Batayein.</p>
        </> : <>
          <p>Apna Naam Aur Mobile Number Bharein. Staff Aapki Visit Verify Karke Approve Karega.</p>
          <form onSubmit={submit} style={{ display: "grid", gap: 12 }}>
            <label>Your Name<input required minLength={2} maxLength={80} value={name} onChange={e => setName(e.target.value)} placeholder="Apna Naam" autoComplete="name" /></label>
            <label>Mobile Number<input required type="tel" inputMode="tel" maxLength={20} value={phone} onChange={e => setPhone(e.target.value)} placeholder="Mobile Number" autoComplete="tel" /></label>
            <button className="button" disabled={loading || !business}>{loading ? "Submitting…" : "Send Visit Request"}</button>
          </form>
          <small>Abhi Mobile Number Par OTP Nahi Aata. Visit Sirf Staff Approval Ke Baad Count Hogi.</small>
        </>}
        {message && <p role="status" aria-live="polite">{message}</p>}
        <Link className="ghost" href="/">Giftora Home</Link>
      </section>
    </main>
  );
}
