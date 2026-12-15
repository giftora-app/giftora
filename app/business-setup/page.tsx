"use client";
import { useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

export default function BusinessSetup() {
  const [businessName, setBusinessName] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [instagram, setInstagram] = useState("");
  const [googleReviews, setGoogleReviews] = useState("");
  const [openingHours, setOpeningHours] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) {
      setMessage("Supabase connection is not configured.");
      return;
    }
    setBusy(true);
    setMessage("");
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      setBusy(false);
      setMessage("Please sign in again.");
      return;
    }
    const { error } = await supabase.from("businesses").insert({
      owner_id: user.id,
      business_name: businessName.trim(),
      address: address.trim() || null,
      phone: phone.trim() || null,
      instagram_url: instagram.trim() || null,
      google_reviews_url: googleReviews.trim() || null,
      opening_hours: openingHours.trim() || null
    });
    setBusy(false);
    if (error) {
      setMessage(error.message);
      return;
    }
    window.location.href = "/dashboard";
  }

  return (
    <main className="auth">
      <Link href="/" className="brand">GIFTORA</Link>
      <form className="panel" onSubmit={submit}>
        <span className="tag">BUSINESS PROFILE</span>
        <h1>Add your business</h1>
        <p>Enter your business details to create its private GIFTORA workspace. Only the business name is required; all other details are optional.</p>
        <label>Business name<input required value={businessName} onChange={e => setBusinessName(e.target.value)} placeholder="e.g. T3 Cafe & Restaurant" /></label>
        <label>Address (optional)<input value={address} onChange={e => setAddress(e.target.value)} placeholder="Business address" /></label>
        <label>Phone number (optional)<input type="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="Contact number" /></label>
        <label>Instagram link (optional)<input type="text" value={instagram} onChange={e => setInstagram(e.target.value)} placeholder="Paste Instagram link if available" /></label>
        <label>Google Reviews link (optional)<input type="text" value={googleReviews} onChange={e => setGoogleReviews(e.target.value)} placeholder="Paste Google Reviews link if available" /></label>
        <label>Opening hours (optional)<input value={openingHours} onChange={e => setOpeningHours(e.target.value)} placeholder="e.g. 10 AM – 10 PM" /></label>
        <button className="button" disabled={busy}>{busy ? "Saving…" : "Create business profile"}</button>
        {message && <small className="notice">{message}</small>}
      </form>
    </main>
  );
}
