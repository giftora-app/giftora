"use client";

import { useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) { setMessage("Supabase connection is not configured."); return; }
    setBusy(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: window.location.origin + "/reset-password",
    });
    setBusy(false);
    setMessage(error
      ? "Reset email send nahi hua. Email check karke dobara try karein."
      : "Agar is email par Giftora account hai, password reset link bhej diya gaya hai. Inbox aur Spam folder check karein.");
  }

  return (
    <main className="auth auth-premium">
      <Link href="/" className="brand auth-brand">GIFTORA</Link>
      <form className="panel auth-card" onSubmit={submit}>
        <span className="tag">ACCOUNT RECOVERY</span>
        <h1>Forgot Password?</h1>
        <p>Apne Giftora account ka registered email daalein. Hum password reset link bhejenge.</p>
        <label>Email address<input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" /></label>
        <button className="button" disabled={busy}>{busy ? "Sending…" : "Send Reset Link"}</button>
        {message && <small className="notice" role="status">{message}</small>}
        <p><Link href="/login">Back to Sign In</Link></p>
      </form>
    </main>
  );
}
