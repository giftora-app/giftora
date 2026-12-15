"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

export default function Admin() {
  const [status, setStatus] = useState("Checking admin access…");

  useEffect(() => {
    async function check() {
      if (!supabase) {
        setStatus("Supabase connection is not configured.");
        return;
      }
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) {
        setStatus("Account check error: " + userError.message);
        return;
      }
      if (!user) {
        window.location.href = "/login";
        return;
      }
      const { data, error } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id)
        .maybeSingle();

      if (error) {
        setStatus("Role check error: " + error.message + " (code: " + error.code + ")");
        return;
      }
      if (data?.role === "master_admin") {
        setStatus("Master Admin account verified. Admin tools are being built.");
      } else {
        setStatus("This account does not have Master Admin access.");
      }
    }
    check();
  }, []);

  return (
    <main className="shell">
      <nav className="nav">
        <Link href="/" className="brand">GIFTORA</Link>
        <Link href="/dashboard">Business dashboard</Link>
      </nav>
      <section className="panel adminpanel">
        <span className="tag">PLATFORM CONTROL</span>
        <h1>Master Admin</h1>
        <p>{status}</p>
      </section>
    </main>
  );
}
