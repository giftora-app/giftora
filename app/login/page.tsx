"use client";
import { useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) { setMessage("Supabase settings are not connected yet."); return; }
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) { setMessage(error.message); return; }
    window.location.href = "/dashboard";
  }

  return (
    <main className="auth">
      <Link href="/" className="brand">GIFTORA</Link>
      <form className="panel" onSubmit={submit}>
        <span className="tag">BUSINESS PORTAL</span>
        <h1>Welcome back</h1>
        <p>Sign in to manage your business rewards.</p>
        <label>Email address<input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" /></label>
        <label>Password
          <input type={showPassword ? "text" : "password"} required value={password} onChange={e => setPassword(e.target.value)} placeholder="Your password" />
          <button type="button" onClick={() => setShowPassword(v => !v)} aria-label={showPassword ? "Hide password" : "Show password"} style={{ marginTop: 8, padding: "7px 12px", borderRadius: 8, border: "1px solid #ddd", background: "#fff", cursor: "pointer" }}>
            {showPassword ? "Hide password" : "Show password"}
          </button>
        </label>
        <button className="button" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        {message && <small className="notice">{message}</small>}
        <p>New to Giftora? <Link href="/register">Register your business</Link></p>
      </form>
    </main>
  );
}
