"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

export default function RegisterBusiness() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [verified, setVerified] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    async function checkVerifiedEmail() {
      if (!supabase) return;
      const params = new URLSearchParams(window.location.search);
      if (params.get("verified") !== "1") return;
      const { data, error } = await supabase.auth.getSession();
      if (!active) return;
      if (error || !data.session) {
        setMessage("Email verification could not be confirmed. Please open the latest verification email on this same browser and try again.");
        return;
      }
      const savedEmail = window.localStorage.getItem("giftora_register_email") || data.session.user.email || "";
      setEmail(savedEmail);
      setVerified(true);
      setMessage("Email verified successfully. Now create your Giftora password.");
    }
    checkVerifiedEmail();
    return () => { active = false; };
  }, []);

  async function sendVerification(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return setMessage("Giftora database connection is unavailable. Please try again later.");
    setBusy(true);
    setMessage("");
    const cleanEmail = email.trim().toLowerCase();
    const { error } = await supabase.auth.signInWithOtp({
      email: cleanEmail,
      options: {
        shouldCreateUser: true,
        emailRedirectTo: window.location.origin + "/register?verified=1"
      }
    });
    setBusy(false);
    if (error) return setMessage(error.message);
    window.localStorage.setItem("giftora_register_email", cleanEmail);
    setMessage("Verification email sent. Open the email and tap its verification link. You will return here to create your password.");
  }

  async function createPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return setMessage("Giftora database connection is unavailable. Please try again later.");
    if (password.length < 8) return setMessage("Password must be at least 8 characters.");
    if (password !== confirmPassword) return setMessage("Passwords do not match.");
    setBusy(true);
    setMessage("");
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) return setMessage(error.message);
    window.localStorage.removeItem("giftora_register_email");
    window.location.href = "/business-setup";
  }

  return (
    <main className="auth auth-premium">
      <Link href="/" className="brand auth-brand">GIFTORA</Link>
      <form className="panel auth-card" onSubmit={verified ? createPassword : sendVerification}>
        <span className="tag">JOIN GIFTORA</span>
        <h1>{verified ? "Create your password" : "Verify your email"}</h1>
        <p>{verified ? "Your email is verified. Create a password to finish setting up your Giftora account." : "Enter your Gmail address. We will send a verification email before asking you to create a password."}</p>
        <label>Email address<input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} readOnly={verified} placeholder="you@example.com" /></label>
        {verified && <>
          <label>Create password<span style={{ position: "relative", display: "block" }}><input type={showPassword ? "text" : "password"} required minLength={8} autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} placeholder="At least 8 characters" style={{ paddingRight: 48 }} /><button type="button" onClick={() => setShowPassword(v => !v)} aria-label={showPassword ? "Hide password" : "Show password"} title={showPassword ? "Hide password" : "Show password"} style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", border: 0, background: "transparent", padding: 6, color: "#77788c", cursor: "pointer", display: "flex", alignItems: "center" }}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg></button></span></label>
          <label>Confirm password<span style={{ position: "relative", display: "block" }}><input type={showConfirmPassword ? "text" : "password"} required minLength={8} autoComplete="new-password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} placeholder="Enter password again" style={{ paddingRight: 48 }} /><button type="button" onClick={() => setShowConfirmPassword(v => !v)} aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"} title={showConfirmPassword ? "Hide password" : "Show password"} style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", border: 0, background: "transparent", padding: 6, color: "#77788c", cursor: "pointer", display: "flex", alignItems: "center" }}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg></button></span></label>
        </>}
        <button className="button" disabled={busy}>{busy ? (verified ? "Saving password…" : "Sending email…") : (verified ? "Create Account" : "Send Verification Email")}</button>
        {message && <small className="notice">{message}</small>}
        <p>Already registered? <Link href="/login">Business Login</Link></p>
      </form>
    </main>
  );
}
