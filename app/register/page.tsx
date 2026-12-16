"use client";
import { useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

export default function RegisterBusiness() {
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [step, setStep] = useState<"email" | "verify">("email");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function sendOtp(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return setMessage("Giftora database connection is unavailable. Please try again later.");
    setBusy(true);
    setMessage("");
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: { shouldCreateUser: true }
    });
    setBusy(false);
    if (error) return setMessage(error.message);
    setStep("verify");
    setMessage("A verification code has been sent to your email. Please check your inbox and spam folder.");
  }

  async function verifyAndCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return setMessage("Giftora database connection is unavailable. Please try again later.");
    if (!/^\d{6}$/.test(otp.trim())) return setMessage("Please enter the 6-digit email code.");
    if (password.length < 8) return setMessage("Password must be at least 8 characters.");
    if (password !== confirmPassword) return setMessage("Passwords do not match.");
    setBusy(true);
    setMessage("");
    const { error: verifyError } = await supabase.auth.verifyOtp({
      email: email.trim().toLowerCase(),
      token: otp.trim(),
      type: "email"
    });
    if (verifyError) {
      setBusy(false);
      return setMessage(verifyError.message);
    }
    const { error: passwordError } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (passwordError) return setMessage("Email verified, but password setup failed: " + passwordError.message + ". Please use Forgot Password on the login page.");
    window.location.href = "/business-setup";
  }

  return (
    <main className="auth">
      <Link href="/" className="brand">GIFTORA</Link>
      <form className="panel" onSubmit={step === "email" ? sendOtp : verifyAndCreate}>
        <span className="tag">JOIN GIFTORA</span>
        <h1>Create business account</h1>
        <p>Register your shop, cafe, restaurant or salon. You will get your own private business workspace.</p>
        {step === "email" ? (
          <>
            <label>Email address<input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" /></label>
            <button className="button" disabled={busy}>{busy ? "Sending code…" : "Send email OTP"}</button>
          </>
        ) : (
          <>
            <label>Email address<input type="email" value={email} readOnly /></label>
            <label>6-digit email OTP<input inputMode="numeric" autoComplete="one-time-code" maxLength={6} required value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="Enter code from email" /></label>
            <label>Create password<input type="password" required minLength={8} autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} placeholder="At least 8 characters" /></label>
            <label>Confirm password<input type="password" required minLength={8} autoComplete="new-password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} placeholder="Enter password again" /></label>
            <button className="button" disabled={busy}>{busy ? "Verifying…" : "Verify OTP & Create Account"}</button>
            <button type="button" className="button secondary" disabled={busy} onClick={() => { setStep("email"); setOtp(""); setMessage(""); }}>Change email</button>
          </>
        )}
        {message && <small className="notice">{message}</small>}
        <p>Already registered? <Link href="/login">Business Login</Link></p>
      </form>
    </main>
  );
}
