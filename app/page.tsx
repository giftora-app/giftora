"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import InstallGiftoraButton from "./components/InstallGiftoraButton";
import HomeThemeToggle from "./components/HomeThemeToggle";
import { supabase } from "@/lib/supabase";

export default function Home() {
  const [checkingSession, setCheckingSession] = useState(true);

  useEffect(() => {
    let active = true;

    async function checkOwnerSession() {
      if (!supabase) {
        if (active) setCheckingSession(false);
        return;
      }

      const { data: { session } } = await supabase.auth.getSession();
      if (!active) return;

      if (session) {
        window.location.replace("/dashboard");
        return;
      }

      setCheckingSession(false);
    }

    checkOwnerSession();
    return () => { active = false; };
  }, []);

  if (checkingSession) {
    return <main className="shell" aria-live="polite" />;
  }

  return (
    <main className="shell">
      <nav className="nav">
        <b className="brand">GIFTORA</b>
        <div style={{display:"flex",gap:14,alignItems:"center"}}>
          <Link href="/login">Business Login</Link>
          <Link href="/register">Register Business</Link>
          <HomeThemeToggle />
        </div>
      </nav>
      <section className="hero">
        <span className="tag">LOYALTY • REWARDS • GROWTH</span>
        <h1>Make every visit<br/><em>worth rewarding.</em></h1>
        <p>One simple platform to bring local businesses and their customers closer.</p>
        <Link className="button" href="/register">Register your business →</Link>
        <InstallGiftoraButton />
      </section>
      <section className="cards">
        <article><b>01</b><h3>For businesses</h3><p>Manage visits, customers and rewards from one dashboard.</p></article>
        <article><b>02</b><h3>For customers</h3><p>Scan a QR code, collect visits and unlock rewards.</p></article>
        <article><b>03</b><h3>One platform</h3><p>Each business gets its own private workspace.</p></article>
      </section>
      <footer>© 2026 GIFTORA</footer>
    </main>
  );
}
