"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

export default function ResetPassword() {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("Verifying password reset link…");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    async function verify() {
      if (!supabase) { if (active) setMessage("Supabase connection is not configured."); return; }
      const { data, error } = await supabase.auth.getSession();
      if (!active) return;
      if (error || !data.session) {
        setMessage("Reset link invalid ya expire ho gaya hai. Forgot Password se naya link mangwayein.");
        return;
      }
      setReady(true);
      setMessage("");
    }
    verify();
    return () => { active = false; };
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) { setMessage("Supabase connection is not configured."); return; }
    if (password.length < 8) { setMessage("Password kam se kam 8 characters ka hona chahiye."); return; }
    if (password !== confirmPassword) { setMessage("Dono password match nahi kar rahe."); return; }
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      setBusy(false);
      setMessage("Password update nahi hua. Reset link expire ho sakta hai; naya link mangwayein.");
      return;
    }
    await supabase.auth.signOut();
    setBusy(false);
    setReady(false);
    setMessage("Password successfully reset ho gaya. Ab naye password se dobara login karein.");
  }

  return (
    <main className="auth auth-premium">
      <Link href="/" className="brand auth-brand">GIFTORA</Link>
      <form className="panel auth-card" onSubmit={submit}>
        <span className="tag">SECURE ACCOUNT RECOVERY</span>
        <h1>Set New Password</h1>
        <p>Owner aur Master Admin dono apne registered account ka password yahan reset kar sakte hain.</p>
        {ready ? <>
          <label>New password<input type="password" required minLength={8} autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} placeholder="At least 8 characters" /></label>
          <label>Confirm new password<input type="password" required minLength={8} autoComplete="new-password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} placeholder="Enter password again" /></label>
          <button className="button" disabled={busy}>{busy ? "Updating…" : "Reset Password"}</button>
        </> : null}
        {message && <small className="notice" role="status">{message}</small>}
        {!ready && <p><Link href="/forgot-password">Request a new reset link</Link> · <Link href="/login">Sign In</Link></p>}
      </form>
    </main>
  );
}
