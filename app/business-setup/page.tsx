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
        <p>Enter your business details to create its private GIFTORA workspace.</p>
        <label>Business name<input required value={businessName} onChange={e => setBusinessName(e.target.value)} placeholder="e.g. T3 Cafe & Restaurant" /></label>
        <label>Address<input value={address} onChange={e => setAddress(e.target.value)} placeholder="Business address" /></label>
        <label>Phone number<input type="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="Contact number" /></label>
        <label>Instagram link<input type="url" value={instagram} onChange={e => setInstagram(e.target.value)} placeholder="https://instagram.com/..." /></label>
        <label>Google Reviews link<input type="url" value={googleReviews} onChange={e => setGoogleReviews(e.target.value)} placeholder="https://g.page/..." /></label>
        <label>Opening hours<input value={openingHours} onChange={e => setOpeningHours(e.target.value)} placeholder="e.g. 10 AM – 10 PM" /></label>
        <button className="button" disabled={busy}>{busy ? "Saving…" : "Create business profile"}</button>
        {message && <small className="notice">{message}</small>}
      </form>
    </main>
  );
}
