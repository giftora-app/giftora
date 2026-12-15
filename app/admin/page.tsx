"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

type Business = {
  id: string;
  business_name: string;
  address: string | null;
  phone: string | null;
  opening_hours: string | null;
  created_at: string;
};

export default function Admin() {
  const [status, setStatus] = useState("Checking admin access…");
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [loading, setLoading] = useState(true);
  const [authorized, setAuthorized] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!supabase) {
        if (active) { setStatus("Supabase connection is not configured."); setLoading(false); }
        return;
      }

      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (!active) return;
      if (userError || !user) {
        setStatus("Please sign in with your Master Admin account.");
        setLoading(false);
        window.location.replace("/login");
        return;
      }

      const { data: roleData, error: roleError } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id)
        .maybeSingle();

      if (!active) return;
      if (roleError || roleData?.role !== "master_admin") {
        setStatus(roleError ? "Could not verify admin access." : "This account does not have Master Admin access.");
        setLoading(false);
        if (!roleError) window.location.replace("/dashboard");
        return;
      }

      setAuthorized(true);
      setStatus("Master Admin verified");
      const { data, error } = await supabase
        .from("businesses")
        .select("id, business_name, address, phone, opening_hours, created_at")
        .order("created_at", { ascending: false });

      if (!active) return;
      if (error) {
        setStatus("Admin verified, but businesses could not load: " + error.message);
      } else {
        setBusinesses(data ?? []);
      }
      setLoading(false);
    }
    load();
    return () => { active = false; };
  }, []);

  if (!authorized) {
    return (
      <main className="shell">
        <nav className="nav"><Link href="/" className="brand">GIFTORA</Link></nav>
        <section className="panel adminpanel">
          <span className="tag">SECURE PLATFORM CONTROL</span>
          <h1>Master Admin</h1>
          <p>{status}</p>
        </section>
      </main>
    );
  }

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
        <div className="stats">
          <article><span>Total businesses</span><strong>{businesses.length}</strong></article>
        </div>
      </section>
      <section className="panel">
        <h2>All Businesses</h2>
        {loading ? <p>Loading businesses…</p> : businesses.length === 0 ? <p>No business profiles found yet.</p> : (
          <div style={{ display: "grid", gap: 14 }}>
            {businesses.map((business) => (
              <article key={business.id} style={{ border: "1px solid #ececf2", borderRadius: 12, padding: 16 }}>
                <h3 style={{ marginTop: 0 }}>{business.business_name}</h3>
                <p>{business.address || "Address not added"}</p>
                <p>{business.phone || "Phone not added"}</p>
                <p>{business.opening_hours || "Opening hours not added"}</p>
                <small>Added: {new Date(business.created_at).toLocaleDateString()}</small>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
