"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);

  useEffect(() => {
    let active = true;
    async function checkExistingSession() {
      if (!supabase) { setCheckingSession(false); return; }
      const { data: { session } } = await supabase.auth.getSession();
      if (!active) return;
      if (session) {
        window.location.replace("/dashboard");
        return;
      }
      setCheckingSession(false);
    }
    checkExistingSession();
    return () => { active = false; };
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) { setMessage("Supabase settings are not connected yet."); return; }
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) {
      console.error("Giftora sign-in error:", error);
      setMessage(`Login failed (${error.status ?? "unknown"}): ${error.message}`);
      return;
    }
    window.location.href = "/dashboard";
  }

  return (
    <main className="auth auth-premium">
      <Link href="/" className="brand auth-brand">GIFTORA</Link>
      <form className="panel auth-card" onSubmit={submit}>
        <span className="tag">BUSINESS PORTAL</span>
        <h1>Welcome back</h1>
        <p>Sign in to manage your business rewards.</p>
        <label>Email address<input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" /></label>
        <label>Password
          <span style={{ position: "relative", display: "block" }}>
            <input type={showPassword ? "text" : "password"} required value={password} onChange={e => setPassword(e.target.value)} placeholder="Your password" style={{ paddingRight: 48 }} />
            <button type="button" onClick={() => setShowPassword(v => !v)} aria-label={showPassword ? "Hide password" : "Show password"} title={showPassword ? "Hide password" : "Show password"} style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", border: 0, background: "transparent", padding: 6, color: "#77788c", cursor: "pointer", display: "flex", alignItems: "center" }}>
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
            </button>
          </span>
        </label>
        <button className="button" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        <p style={{ textAlign: "right", marginTop: 4 }}><Link href="/forgot-password">Forgot Password?</Link></p>
        {message && <small className="notice">{message}</small>}
        <p>New to Giftora? <Link href="/register">Register your business</Link></p>
      </form>
    </main>
  );
}
