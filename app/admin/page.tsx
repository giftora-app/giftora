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
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function loadBusinesses() {
    if (!supabase) return;
    const { data, error } = await supabase
      .from("businesses")
      .select("id, business_name, address, phone, opening_hours, created_at")
      .order("created_at", { ascending: false });
    if (error) setStatus("Admin verified, but businesses could not load: " + error.message);
    else setBusinesses(data ?? []);
    setLoading(false);
  }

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
        .from("user_roles").select("role").eq("user_id", user.id).maybeSingle();
      if (!active) return;
      if (roleError || roleData?.role !== "master_admin") {
        setStatus(roleError ? "Could not verify admin access." : "This account does not have Master Admin access.");
        setLoading(false);
        if (!roleError) window.location.replace("/dashboard");
        return;
      }
      setAuthorized(true);
      setStatus("Master Admin verified");
      await loadBusinesses();
    }
    load();
    return () => { active = false; };
  }, []);

  async function deleteBusiness(business: Business) {
    if (!supabase || deletingId) return;
    const confirmed = window.confirm(
      "Permanently delete " + business.business_name + " and its customers, visits, rewards and redemption records? Your Master Admin login will NOT be deleted."
    );
    if (!confirmed) return;
    const typed = window.prompt('To confirm, type the business name exactly: ' + business.business_name);
    if (typed !== business.business_name) {
      window.alert("Name did not match. Nothing was deleted.");
      return;
    }

    setDeletingId(business.id);
    setStatus("Deleting business data…");
    const steps = [
      ["reward_redemptions", "business_id"],
      ["visits", "business_id"],
      ["rewards", "business_id"],
      ["customers", "business_id"],
    ] as const;
    for (const [table, column] of steps) {
      const { error } = await supabase.from(table).delete().eq(column, business.id);
      if (error) {
        setStatus("Could not finish deletion at " + table + ": " + error.message + ". Master Admin login is safe; please ask for help before retrying.");
        setDeletingId(null);
        return;
      }
    }
    const { error } = await supabase.from("businesses").delete().eq("id", business.id);
    if (error) {
      setStatus("Related data was removed, but business profile deletion failed: " + error.message);
      setDeletingId(null);
      return;
    }
    setBusinesses((current) => current.filter((item) => item.id !== business.id));
    setStatus("Business and its related data deleted. Your Master Admin login is unchanged.");
    setDeletingId(null);
  }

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
                <div style={{ marginTop: 14 }}>
                  <button
                    type="button"
                    disabled={deletingId === business.id}
                    onClick={() => deleteBusiness(business)}
                    style={{ background: "#b42318", color: "white", border: 0, borderRadius: 8, padding: "10px 14px", cursor: "pointer" }}
                  >
                    {deletingId === business.id ? "Deleting…" : "Delete business and all its data"}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
