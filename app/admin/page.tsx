"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

type Business = {
  id: string;
  business_name: string;
  address: string | null;
  phone: string | null;
  opening_hours: string | null;
  created_at: string;
  account_status: string | null;
};

export default function Admin() {
  const [status, setStatus] = useState("Checking admin access…");
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [loading, setLoading] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [counts, setCounts] = useState({ customers: 0, visits: 0, redemptions: 0 });

  async function loadBusinesses() {
    if (!supabase) return;
    const { data, error } = await supabase
      .from("businesses")
      .select("id, business_name, address, phone, opening_hours, created_at, account_status")
      .order("created_at", { ascending: false });
    if (error) setStatus("Admin verified, but businesses could not load: " + error.message);
    else setBusinesses(data ?? []);

    const [customers, visits, redemptions] = await Promise.all([
      supabase.from("customers").select("id", { count: "exact", head: true }),
      supabase.from("visits").select("id", { count: "exact", head: true }),
      supabase.from("reward_redemptions").select("id", { count: "exact", head: true }),
    ]);
    setCounts({
      customers: customers.count ?? 0,
      visits: visits.count ?? 0,
      redemptions: redemptions.count ?? 0,
    });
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

  async function logout() {
    if (!supabase) return;
    await supabase.auth.signOut();
    window.location.replace("/login");
  }

  async function toggleBusinessStatus(business: Business) {
    if (!supabase || deletingId) return;
    const currentStatus = business.account_status ?? "active";
    const nextStatus = currentStatus === "active" ? "suspended" : "active";
    const action = nextStatus === "suspended" ? "suspend" : "reactivate";
    const confirmed = window.confirm(
      nextStatus === "suspended"
        ? "Suspend " + business.business_name + "? Its public QR check-in and customer activity will stop."
        : "Reactivate " + business.business_name + "? Its public QR check-in and customer activity will resume."
    );
    if (!confirmed) return;
    setDeletingId(business.id);
    const { error } = await supabase.from("businesses").update({ account_status: nextStatus }).eq("id", business.id);
    setDeletingId(null);
    if (error) {
      setStatus("Business status update failed: " + error.message);
      return;
    }
    setBusinesses(current => current.map(item => item.id === business.id ? { ...item, account_status: nextStatus } : item));
    setStatus(business.business_name + " " + (nextStatus === "suspended" ? "suspended" : "reactivated") + " successfully.");
  }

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
    const { error } = await supabase.rpc("delete_giftora_business", { p_business_id: business.id });
    if (error) {
      setStatus("Deletion failed: " + error.message + ". Your Master Admin login is safe.");
      setDeletingId(null);
      return;
    }
    setBusinesses((current) => current.filter((item) => item.id !== business.id));
    setStatus("Business and related records deleted. Master Admin login is unchanged.");
    setDeletingId(null);
    await loadBusinesses();
  }

  const filteredBusinesses = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return businesses;
    return businesses.filter((b) =>
      [b.business_name, b.address ?? "", b.phone ?? ""].some((v) => v.toLowerCase().includes(q))
    );
  }, [businesses, search]);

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
        <button type="button" className="ghost" onClick={logout}>Sign out</button>
      </nav>
      <section className="panel" style={{ maxWidth: "none", marginTop: 24 }}>
        <span className="tag">GIFTORA PLATFORM OWNER</span>
        <h1 style={{ fontSize: 42, letterSpacing: -1 }}>Master Admin</h1>
        <p>{status}</p>
        <div className="stats">
          <article><span>Total businesses</span><strong>{businesses.length}</strong></article>
          <article><span>Total customers</span><strong>{counts.customers}</strong></article>
          <article><span>Total visits</span><strong>{counts.visits}</strong></article>
        </div>
        <div className="stats">
          <article><span>Rewards redeemed</span><strong>{counts.redemptions}</strong></article>
          <article><span>Monthly payments</span><strong>Not connected</strong><small>Payment gateway setup required</small></article>
          <article><span>Platform revenue</span><strong>—</strong><small>Shown after payment integration</small></article>
        </div>
      </section>

      <section className="panel" style={{ maxWidth: "none", marginTop: 20 }}>
        <h2>Business Management</h2>
        <p>Search and review businesses registered on Giftora. Business records shown here are shared only with Master Admin.</p>
        <input
          aria-label="Search businesses"
          placeholder="Search by business name, address or phone"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ width: "100%", padding: 14, border: "1px solid #ececf2", borderRadius: 10, margin: "8px 0 18px", font: "inherit" }}
        />
        {loading ? <p>Loading platform data…</p> : filteredBusinesses.length === 0 ? (
          <p>{businesses.length === 0 ? "No business profiles found yet." : "No businesses match your search."}</p>
        ) : (
          <div style={{ display: "grid", gap: 14 }}>
            {filteredBusinesses.map((business) => (
              <article key={business.id} style={{ border: "1px solid #ececf2", borderRadius: 12, padding: 16 }}>
                <h3 style={{ marginTop: 0 }}>{business.business_name}</h3>
                <p>{business.address || "Address not added"}</p>
                <p>{business.phone || "Phone not added"}</p>
                <p>{business.opening_hours || "Opening hours not added"}</p>
                <small>Registered: {new Date(business.created_at).toLocaleDateString()}</small>
                <p><b>Account Status:</b> {business.account_status ?? "active"}</p>
                <div style={{ marginTop: 14, display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    disabled={deletingId === business.id}
                    onClick={() => toggleBusinessStatus(business)}
                    style={{ background: (business.account_status ?? "active") === "active" ? "#9a6700" : "#16794b", color: "white", border: 0, borderRadius: 8, padding: "10px 14px", cursor: "pointer" }}
                  >
                    {(business.account_status ?? "active") === "active" ? "Suspend Business" : "Reactivate Business"}
                  </button>
                  <button
                    type="button"
                    disabled={deletingId === business.id}
                    onClick={() => deleteBusiness(business)}
                    style={{ background: "#b42318", color: "white", border: 0, borderRadius: 8, padding: "10px 14px", cursor: "pointer" }}
                  >
                    {deletingId === business.id ? "Deleting…" : "Delete business and its data"}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="panel" style={{ maxWidth: "none", marginTop: 20 }}>
        <h2>Subscriptions & Payments</h2>
        <p>Payment collection, monthly plans, due dates, automatic renewals and revenue reports are not active yet. They need a payment provider and subscription database before any real payment can be accepted.</p>
        <div className="cards">
          <article><b>PLANS</b><h3>Subscription plans</h3><p>Plan durations and prices will be configured here after the subscription system is added.</p></article>
          <article><b>PAYMENTS</b><h3>Payment records</h3><p>Successful, pending and failed payments will appear here after gateway integration.</p></article>
          <article><b>REPORTS</b><h3>Revenue reports</h3><p>Monthly and yearly revenue will be calculated from verified payment records.</p></article>
        </div>
      </section>
    </main>
  );
}
