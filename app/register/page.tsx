"use client";
import { useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

export default function RegisterBusiness() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) {
      setMessage("Giftora is not connected to its database yet. Please try again later.");
      return;
    }
    if (password.length < 8) {
      setMessage("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setMessage("Passwords do not match.");
      return;
    }
    setBusy(true);
    setMessage("");
    const { data, error } = await supabase.auth.signUp({
      email: email.trim().toLowerCase(),
      password,
      options: { emailRedirectTo: window.location.origin + "/dashboard" }
    });
    setBusy(false);
    if (error) {
      setMessage(error.message);
      return;
    }
    if (data.session) {
      window.location.href = "/business-setup";
      return;
    }
    setMessage("Account created. Please check your email and click the confirmation link. Then sign in to add your business details.");
  }

  return (
    <main className="auth">
      <Link href="/" className="brand">GIFTORA</Link>
      <form className="panel" onSubmit={submit}>
        <span className="tag">JOIN GIFTORA</span>
        <h1>Create business account</h1>
        <p>Register your shop, cafe, restaurant or salon. You will get your own private business workspace.</p>
        <label>Email address<input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" /></label>
        <label>Create password<input type="password" required minLength={8} autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} placeholder="At least 8 characters" /></label>
        <label>Confirm password<input type="password" required minLength={8} autoComplete="new-password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} placeholder="Enter password again" /></label>
        <button className="button" disabled={busy}>{busy ? "Creating account…" : "Create account"}</button>
        {message && <small className="notice">{message}</small>}
        <p>Already registered? <Link href="/login">Business Login</Link></p>
      </form>
    </main>
  );
}
