"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

function formatMessageTime(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (seconds < 10) return "Just Now";
  const ranges: [number, Intl.RelativeTimeFormatUnit, number][] = [[60,"second",1],[3600,"minute",60],[86400,"hour",3600],[604800,"day",86400],[2629800,"week",604800],[31557600,"month",2629800],[Infinity,"year",31557600]];
  const [,unit,divisor] = ranges.find(([limit]) => seconds < limit)!;
  return new Intl.RelativeTimeFormat("en", { numeric: "auto" }).format(-Math.max(1,Math.floor(seconds/divisor)),unit);
}


type Business = {
  id: string;
  business_name: string;
  address: string | null;
  phone: string | null;
  opening_hours: string | null;
  created_at: string;
  account_status: string | null;
};

const palette = {
  ink: "#21163f",
  muted: "#776f8b",
  purple: "#6d35c8",
  violet: "#8b5cf6",
  gold: "#e5ad45",
  line: "#eeeaf5",
  surface: "#ffffff",
  canvas: "#f7f5fb",
};

function GiftoraMark() {
  return (
    <span className="giftora-mark" aria-hidden="true">
      <img src="/giftora-icon.svg" alt="" style={{width:"100%",height:"100%",objectFit:"cover",borderRadius:"inherit"}} />
    </span>
  );
}

function MetricCard({ label, value, detail, icon, accent }: { label: string; value: string | number; detail: string; icon: string; accent: string }) {
  return (
    <article className="metric-card">
      <div className="metric-top">
        <span className="metric-label">{label}</span>
        <span className="metric-icon" style={{ background: accent }}>{icon}</span>
      </div>
      <strong className="metric-value">{value}</strong>
      <span className="metric-detail">{detail}</span>
    </article>
  );
}

export default function Admin() {
  const [status, setStatus] = useState("Checking admin access…");
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [loading, setLoading] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [pendingStatusBusiness, setPendingStatusBusiness] = useState<Business | null>(null);
  const [search, setSearch] = useState("");
  const [activeSection, setActiveSection] = useState("overview");
  const [counts, setCounts] = useState({ customers: 0, visits: 0, redemptions: 0 });
  const [ownerCounts, setOwnerCounts] = useState({ total: 0, active: 0, multiple: 0, inactive: 0 });
  const [rewardCounts, setRewardCounts] = useState({ total: 0, active: 0, redeemed: 0 });
  const [supportTickets, setSupportTickets] = useState<any[]>([]);
  const [activityRows, setActivityRows] = useState<any[]>([]);
  const [reportTotals, setReportTotals] = useState<any>(null);
  const [notificationTitle, setNotificationTitle] = useState("");
  const [notificationMessage, setNotificationMessage] = useState("");
  const [moduleBusy, setModuleBusy] = useState(false);
  const [moduleMessage, setModuleMessage] = useState("");
  const [adminUser, setAdminUser] = useState<any>(null);
  const [adminName, setAdminName] = useState("");
  const [theme, setTheme] = useState("light");
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAsset, setUploadingAsset] = useState("");
  const [settingsMessage, setSettingsMessage] = useState("");
  const [subscriptions, setSubscriptions] = useState<any[]>([]);
  const [paymentRequests, setPaymentRequests] = useState<any[]>([]);
  const [paymentSettings, setPaymentSettings] = useState<any>({});
  const [subscriptionBusinessId, setSubscriptionBusinessId] = useState("");
  const [trialDays, setTrialDays] = useState("3");
  const [customTrialDays, setCustomTrialDays] = useState("3");
  const [subscriptionPrice, setSubscriptionPrice] = useState("499");
  const [billingCycle, setBillingCycle] = useState("monthly");
  const [periodDays, setPeriodDays] = useState("30");
  const [paymentUpiId, setPaymentUpiId] = useState("");
  const [paymentQrUrl, setPaymentQrUrl] = useState("");
  const [paymentInstructions, setPaymentInstructions] = useState("");
  const [subscriptionMessage, setSubscriptionMessage] = useState("");
  const [subscriptionBusy, setSubscriptionBusy] = useState(false);


  async function loadBusinesses() {
    if (!supabase) return;
    const { data, error } = await supabase
      .from("businesses")
      .select("id, business_name, address, phone, opening_hours, created_at, account_status")
      .order("created_at", { ascending: false });
    if (error) setStatus("Admin verified, but businesses could not load: " + error.message);
    else setBusinesses(data ?? []);

    const { data: ownerTotals, error: ownerTotalsError } = await supabase.rpc("giftora_master_admin_owner_totals");
    if (!ownerTotalsError && ownerTotals?.[0]) {
      setOwnerCounts({
        total: Number(ownerTotals[0].total_owner_accounts ?? 0),
        active: Number(ownerTotals[0].owners_with_active_business ?? 0),
        multiple: Number(ownerTotals[0].owners_with_multiple_businesses ?? 0),
        inactive: Number(ownerTotals[0].owners_without_active_business ?? 0),
      });
    } else if (ownerTotalsError) {
      setStatus("Business list loaded. Owner overview needs database migration 036.");
    }

    const { data: rewardTotals, error: rewardTotalsError } = await supabase.rpc("giftora_master_admin_reward_totals");
    if (!rewardTotalsError && rewardTotals?.[0]) {
      setRewardCounts({
        total: Number(rewardTotals[0].total_rewards ?? 0),
        active: Number(rewardTotals[0].active_rewards ?? 0),
        redeemed: Number(rewardTotals[0].total_redemptions ?? 0),
      });
    } else if (rewardTotalsError) {
      setStatus("Business list loaded. Reward overview needs database migration 037.");
    }

    const { data: totals, error: totalsError } = await supabase.rpc("giftora_master_admin_platform_totals");
    if (!totalsError && totals?.[0]) {
      setCounts({
        customers: Number(totals[0].customer_count ?? 0),
        visits: Number(totals[0].visit_count ?? 0),
        redemptions: Number(totals[0].redemption_count ?? 0),
      });
    } else if (totalsError) {
      setStatus("Business list loaded. Privacy-protected platform totals need database migration 033.");
    }
    setLoading(false);
  }


  async function loadSubscriptionData() {
    if (!supabase) return;
    const [subs, requests, settings] = await Promise.all([
      supabase.from("business_subscriptions").select("*"),
      supabase.from("subscription_payment_requests").select("*, businesses(business_name)").order("created_at", { ascending: false }),
      supabase.from("giftora_payment_settings").select("*").eq("id", true).maybeSingle(),
    ]);
    if (!subs.error) setSubscriptions(subs.data ?? []);
    if (!requests.error) setPaymentRequests(requests.data ?? []);
    if (!settings.error && settings.data) {
      setPaymentSettings(settings.data);
      setPaymentUpiId(settings.data.upi_id ?? "");
      setPaymentQrUrl(settings.data.qr_image_url ?? "");
      setPaymentInstructions(settings.data.instructions ?? "");
    }
  }

  async function saveSubscriptionSettings() {
    if (!supabase || !subscriptionBusinessId || subscriptionBusy) return;
    const price = Number(subscriptionPrice);
    const days = billingCycle === "custom" ? Number(periodDays) : null;
    const selectedTrial = trialDays === "custom" ? Number(customTrialDays) : Number(trialDays);
    if (!Number.isFinite(price) || price < 0 || !Number.isInteger(selectedTrial) || selectedTrial < 0 || selectedTrial > 3650 ||
        (billingCycle === "custom" && (!Number.isInteger(days) || !days || days < 1 || days > 3650))) {
      setSubscriptionMessage("Valid price, trial days aur billing duration enter karein.");
      return;
    }
    setSubscriptionBusy(true);
    const existing = subscriptions.find(x => x.business_id === subscriptionBusinessId);
    const payload: any = {
      business_id: subscriptionBusinessId,
      trial_days: selectedTrial,
      price_inr: price,
      billing_cycle: billingCycle,
      period_days: days,
      updated_at: new Date().toISOString(),
    };
    if (existing) {
      payload.status = existing.status;
      payload.trial_started_at = existing.trial_started_at;
      payload.trial_ends_at = existing.trial_ends_at;
      payload.current_period_start = existing.current_period_start;
      payload.current_period_end = existing.current_period_end;
      payload.plan_id = existing.plan_id;
    }
    const { error } = await supabase.from("business_subscriptions").upsert(payload, { onConflict: "business_id" });
    setSubscriptionBusy(false);
    if (error) { setSubscriptionMessage("Settings save nahi hui: " + error.message); return; }
    setSubscriptionMessage("Business subscription settings save ho gayi.");
    await loadSubscriptionData();
  }

  async function startBusinessTrial() {
    if (!supabase || !subscriptionBusinessId || subscriptionBusy) return;
    const row = subscriptions.find(x => x.business_id === subscriptionBusinessId);
    if (!row) { setSubscriptionMessage("Pehle subscription settings save karein."); return; }
    if (row.trial_days < 1) { setSubscriptionMessage("Is business ke liye trial disabled hai. Paid subscription activate karein."); return; }
    const confirmed = window.confirm("Is business ka " + row.trial_days + "-day free trial abhi start karein?");
    if (!confirmed) return;
    const start = new Date();
    const end = new Date(start.getTime() + row.trial_days * 86400000);
    setSubscriptionBusy(true);
    const { error } = await supabase.from("business_subscriptions").update({
      status: "trial", trial_started_at: start.toISOString(), trial_ends_at: end.toISOString(), updated_at: start.toISOString()
    }).eq("business_id", subscriptionBusinessId);
    setSubscriptionBusy(false);
    if (error) { setSubscriptionMessage("Trial start nahi hua: " + error.message); return; }
    setSubscriptionMessage("Free trial start ho gaya. Expiry: " + end.toLocaleString());
    await loadSubscriptionData();
  }

  async function savePaymentSettings() {
    if (!supabase || subscriptionBusy) return;
    setSubscriptionBusy(true);
    const { error } = await supabase.from("giftora_payment_settings").upsert({
      id: true, upi_id: paymentUpiId.trim() || null, qr_image_url: paymentQrUrl.trim() || null,
      instructions: paymentInstructions.trim() || null, updated_at: new Date().toISOString(), updated_by: adminUser?.id ?? null
    }, { onConflict: "id" });
    setSubscriptionBusy(false);
    if (error) { setSubscriptionMessage("Payment details save nahi hue: " + error.message); return; }
    setSubscriptionMessage("Giftora payment details save ho gayi.");
    await loadSubscriptionData();
  }

  async function uploadPaymentQr(file: File) {
    if (!supabase || !adminUser || subscriptionBusy) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 2 * 1024 * 1024) {
      setSubscriptionMessage("UPI QR ke liye PNG/JPG/WEBP image 2 MB se kam honi chahiye."); return;
    }
    setSubscriptionBusy(true);
    const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const path = adminUser.id + "/payment-qr/giftora-upi-" + Date.now() + "." + ext;
    const { error } = await supabase.storage.from("business-logos").upload(path, file, { upsert: true, contentType: file.type });
    if (error) { setSubscriptionBusy(false); setSubscriptionMessage("QR upload nahi hua: " + error.message); return; }
    const { data } = supabase.storage.from("business-logos").getPublicUrl(path);
    setPaymentQrUrl(data.publicUrl);
    setSubscriptionBusy(false);
    setSubscriptionMessage("QR upload ho gaya. Ab Save Payment Details dabayein.");
  }

  async function reviewPaymentRequest(request: any, nextStatus: "approved" | "rejected") {
    if (!supabase || subscriptionBusy) return;
    const confirmed = window.confirm(nextStatus === "approved"
      ? "Payment verify kar liya hai? Approve karne se subscription activate hogi."
      : "Is payment request ko reject karna hai?");
    if (!confirmed) return;
    setSubscriptionBusy(true);
    const now = new Date();
    const { error: requestError } = await supabase.from("subscription_payment_requests").update({
      status: nextStatus, reviewed_at: now.toISOString(), reviewed_by: adminUser?.id ?? null
    }).eq("id", request.id).eq("status", "pending");
    if (requestError) { setSubscriptionBusy(false); setSubscriptionMessage("Payment request update nahi hui: " + requestError.message); return; }
    if (nextStatus === "approved") {
      const config = subscriptions.find(x => x.business_id === request.business_id);
      const cycle = config?.billing_cycle ?? "monthly";
      const duration = cycle === "monthly" ? 30 : cycle === "six_months" ? 182 : cycle === "yearly" ? 365 : cycle === "one_time" || cycle === "free" ? null : Number(config?.period_days ?? 30);
      const end = duration === null ? null : new Date(now.getTime() + duration * 86400000).toISOString();
      const { error: subError } = await supabase.from("business_subscriptions").upsert({
        business_id: request.business_id, status: cycle === "free" ? "free" : "active",
        price_inr: Number(request.amount_inr), billing_cycle: cycle, period_days: config?.period_days ?? null,
        current_period_start: now.toISOString(), current_period_end: end, updated_at: now.toISOString()
      }, { onConflict: "business_id" });
      if (subError) {
        setSubscriptionBusy(false);
        setSubscriptionMessage("Payment request approve hui, lekin subscription update fail hua. Admin se turant check karwayein: " + subError.message);
        await loadSubscriptionData(); return;
      }
      await supabase.from("business_payments").insert({
        business_id: request.business_id, amount_inr: Number(request.amount_inr), payment_status: "successful",
        provider: "manual_upi", provider_payment_id: request.transaction_id || null,
        period_start: now.toISOString().slice(0,10), period_end: end ? end.slice(0,10) : null, paid_at: now.toISOString()
      });
    }
    setSubscriptionBusy(false);
    setSubscriptionMessage(nextStatus === "approved" ? "Payment approve aur subscription activate ho gayi." : "Payment request reject ho gayi.");
    await loadSubscriptionData();
  }

  async function loadAdminModules() {
    if (!supabase) return;
    const [tickets, activity, reports] = await Promise.all([
      supabase.rpc("giftora_master_admin_support_tickets"),
      supabase.rpc("giftora_master_admin_activity"),
      supabase.rpc("giftora_master_admin_report_totals"),
    ]);
    if (!tickets.error) setSupportTickets(tickets.data ?? []);
    if (!activity.error) setActivityRows(activity.data ?? []);
    if (!reports.error && reports.data?.[0]) setReportTotals(reports.data[0]);
  }

  async function updateSupportTicket(ticketId: string, nextStatus: string) {
    if (!supabase || moduleBusy) return;
    const reply = window.prompt("Optional reply to the business owner (leave blank for no reply):") ?? "";
    setModuleBusy(true);
    const { error } = await supabase.rpc("giftora_master_admin_update_support_ticket", { p_ticket_id: ticketId, p_status: nextStatus, p_admin_reply: reply });
    setModuleBusy(false);
    if (error) { setModuleMessage("Ticket Update Nahi Hua: " + error.message); return; }
    setModuleMessage("Support Ticket Update Ho Gaya.");
    await loadAdminModules();
  }

  function downloadPlatformReport() {
    if (!reportTotals) return;
    const rows = [
      ["Metric", "Total"],
      ["Businesses", reportTotals.total_businesses],
      ["Active Businesses", reportTotals.active_businesses],
      ["Suspended Businesses", reportTotals.suspended_businesses],
      ["Owners", reportTotals.total_owners],
      ["Customers", reportTotals.total_customers],
      ["Approved Visits", reportTotals.total_visits],
      ["Reward Programs", reportTotals.total_rewards],
      ["Redemptions", reportTotals.total_redemptions],
      ["Generated At", new Date().toISOString()]
    ];
    const csv = rows.map(row => row.map(value => '"' + String(value ?? "").replace(/"/g, '""') + '"').join(",")).join("\r\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "giftora-platform-report.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function sendPlatformNotification() {
    if (!supabase || moduleBusy) return;
    setModuleBusy(true);
    const { data, error } = await supabase.rpc("giftora_master_admin_broadcast_notification", { p_title: notificationTitle, p_message: notificationMessage });
    setModuleBusy(false);
    if (error) { setModuleMessage("Notification Send Nahi Hua: " + error.message); return; }
    setModuleMessage(Number(data) + " Owner Accounts Ko Notification Bhej Diya Gaya.");
    setNotificationTitle("");
    setNotificationMessage("");
    await loadAdminModules();
  }

  useEffect(() => {
    const savedTheme = window.localStorage.getItem("giftora-admin-theme");
    if (savedTheme === "dark" || savedTheme === "light") setTheme(savedTheme);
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
      setAdminUser(user);
      setAdminName(String(user.user_metadata?.full_name || user.user_metadata?.name || ""));
      setAuthorized(true);
      setStatus("Master Admin access verified");
      await loadBusinesses();
      await loadAdminModules();
      await loadSubscriptionData();
    }
    load();
    return () => { active = false; };
  }, []);

  function changeTheme(nextTheme: string) {
    setTheme(nextTheme);
    window.localStorage.setItem("giftora-admin-theme", nextTheme);
  }

  async function saveAdminProfile() {
    if (!supabase) return;
    setSavingProfile(true);
    const { data, error } = await supabase.auth.updateUser({ data: { full_name: adminName.trim() } });
    setSavingProfile(false);
    if (error) { setSettingsMessage("Profile Save Nahi Hua: " + error.message); return; }
    setAdminUser(data.user);
    setSettingsMessage("Admin Profile Successfully Save Ho Gaya.");
  }

  async function removeAdminProfilePhoto() {
    if (!supabase || !adminUser) return;
    const confirmed = window.confirm("Kya Aap Apni Master Admin Profile Photo Hatana Chahte Hain?");
    if (!confirmed) return;
    setSavingProfile(true);
    const { data, error } = await supabase.auth.updateUser({ data: { admin_avatar_url: null } });
    setSavingProfile(false);
    if (error) { setSettingsMessage("Profile Photo Remove Nahi Hua: " + error.message); return; }
    setAdminUser(data.user);
    setSettingsMessage("Profile Photo Hata Diya Gaya. Ab Initial Wala Profile Dikhega.");
  }

  async function uploadAdminAsset(file: File, kind: "avatar" | "logo") {
    if (!supabase || !adminUser) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 2 * 1024 * 1024) {
      setSettingsMessage("PNG, JPG Ya WEBP Image Chunein, Size 2 MB Se Kam Rakhein.");
      return;
    }
    setUploadingAsset(kind);
    const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const path = adminUser.id + "/master-admin/" + kind + "-" + Date.now() + "." + ext;
    const { error: uploadError } = await supabase.storage.from("business-logos").upload(path, file, { upsert: true, contentType: file.type });
    if (uploadError) { setUploadingAsset(""); setSettingsMessage("Image Upload Nahi Hua: " + uploadError.message); return; }
    const { data } = supabase.storage.from("business-logos").getPublicUrl(path);
    const key = kind === "avatar" ? "admin_avatar_url" : "platform_logo_url";
    const { data: updated, error: saveError } = await supabase.auth.updateUser({ data: { [key]: data.publicUrl } });
    setUploadingAsset("");
    if (saveError) { setSettingsMessage("Image Upload Hua Lekin Profile Me Save Nahi Hua: " + saveError.message); return; }
    setAdminUser(updated.user);
    setSettingsMessage(kind === "avatar" ? "Profile Photo Update Ho Gaya." : "GIFTORA Logo Is Master Admin Profile Me Save Ho Gaya.");
  }

  async function restoreDefaultPlatformLogo() {
    if (!supabase || !adminUser || uploadingAsset) return;
    const confirmed = window.confirm("Kya Aap Uploaded GIFTORA Logo Hatakar Default Logo Restore Karna Chahte Hain?");
    if (!confirmed) return;
    setSavingProfile(true);
    const { data, error } = await supabase.auth.updateUser({ data: { platform_logo_url: null } });
    setSavingProfile(false);
    if (error) { setSettingsMessage("Default Logo Restore Nahi Hua: " + error.message); return; }
    setAdminUser(data.user);
    setSettingsMessage("Default GIFTORA Logo Restore Ho Gaya.");
  }

  async function refreshAdminWorkspace() {
    if (loading) return;
    setStatus("Refreshing Master Admin Data...");
    await Promise.all([loadBusinesses(), loadAdminModules()]);
    setStatus("Master Admin Data Refresh Ho Gaya.");
  }

  async function logout() {
    if (!supabase) return;
    await supabase.auth.signOut();
    window.location.replace("/login");
  }

  function toggleBusinessStatus(business: Business) {
    if (deletingId) return;
    // First tap only opens an explicit in-page confirmation; it never changes status.
    setPendingStatusBusiness(business);
  }

  async function confirmBusinessStatusChange() {
    const business = pendingStatusBusiness;
    if (!supabase || !business || deletingId) return;
    const currentStatus = business.account_status ?? "active";
    const nextStatus = currentStatus === "active" ? "suspended" : "active";
    setDeletingId(business.id);
    const { error } = await supabase.rpc("giftora_master_admin_set_business_status", { p_business_id: business.id, p_status: nextStatus });
    setDeletingId(null);
    if (error) {
      setStatus("Business status update failed: " + error.message);
      return;
    }
    setBusinesses(current => current.map(item => item.id === business.id ? { ...item, account_status: nextStatus } : item));
    setPendingStatusBusiness(null);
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
    setBusinesses(current => current.filter(item => item.id !== business.id));
    setStatus("Business and related records deleted. Master Admin login is unchanged.");
    setDeletingId(null);
    await loadBusinesses();
  }

  const filteredBusinesses = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return businesses;
    return businesses.filter((b) =>
      [b.business_name, b.address ?? "", b.phone ?? "", b.id].some((v) => v.toLowerCase().includes(q))
    );
  }, [businesses, search]);

  const activeBusinesses = businesses.filter((b) => (b.account_status ?? "active") === "active").length;
  const suspendedBusinesses = businesses.length - activeBusinesses;

  if (!authorized) {
    return (
      <main className="admin-gate">
        <div className="gate-card">
          <div className="gate-brand"><GiftoraMark /><span>GIFTORA</span></div>
          <span className="eyebrow">SECURE PLATFORM CONTROL</span>
          <h1>Master Admin</h1>
          <p>{status}</p>
        </div>
        <style jsx>{`
          .admin-gate{min-height:100vh;display:grid;place-items:center;padding:24px;background:radial-gradient(circle at 15% 10%,#eee5ff,transparent 35%),#f7f5fb;color:#21163f;font-family:Arial,sans-serif}
          .gate-card{width:min(100%,440px);background:white;border:1px solid #eeeaf5;border-radius:24px;padding:34px;box-shadow:0 24px 70px #35205d12}
          .gate-brand{display:flex;align-items:center;gap:10px;font-weight:900;letter-spacing:2px;font-size:19px;margin-bottom:34px}
          .giftora-mark{display:inline-grid;place-items:center;width:42px;height:42px;border-radius:14px;background:linear-gradient(135deg,#6d35c8,#9b70ef)}
          .giftora-mark svg{width:31px;height:31px}
          .eyebrow{font-size:10px;font-weight:800;letter-spacing:1.6px;color:#8b5cf6}
          h1{font-size:32px;margin:10px 0}
          p{color:#776f8b;line-height:1.6}
        `}</style>
      </main>
    );
  }

  return (
    <main className={theme === "dark" ? "admin-app theme-dark" : "admin-app"}>
      <aside className="sidebar">
        <Link href="/" className="brand">
          <GiftoraMark />
          <span><b>GIFTORA</b><small>PLATFORM CONTROL</small></span>
        </Link>
        <div className="side-label">WORKSPACE</div>
        <button className={activeSection === "overview" ? "side-link active" : "side-link"} onClick={() => setActiveSection("overview")}><span>▦</span> Overview</button>
        <button className={activeSection === "businesses" ? "side-link active" : "side-link"} onClick={() => setActiveSection("businesses")}><span>▣</span> Business Management <i>{businesses.length}</i></button>
        <button className={activeSection === "analytics" ? "side-link active" : "side-link"} onClick={() => setActiveSection("analytics")}><span>◷</span> Platform Analytics</button>
        <div className="side-label tools-label">MANAGEMENT</div>
        {[
          ["customers","Customer Management","♙"],
          ["owners","Owner Management","♧"],
          ["rewards","Rewards Management","◇"],
          ["support","Support & Complaints","✉"],
          ["notifications","Notifications","♢"],
          ["reports","Reports & Downloads","▤"],
          ["activity","Activity Log","◷"],
          ["application","Application Control","⚙"],
        ].map(([key,label,icon]) => <button key={key} className={activeSection === key ? "side-link active" : "side-link"} onClick={() => setActiveSection(key)}><span>{icon}</span> {label}</button>)}
        <button className={activeSection === "settings" ? "side-link active" : "side-link"} onClick={() => setActiveSection("settings")}><span>⚙</span> Platform Settings</button>
        <div className="side-label tools-label">PLATFORM</div>
        <button className={activeSection === "subscriptions" ? "side-link active" : "side-link"} onClick={() => setActiveSection("subscriptions")}><span>◇</span> Plans & Payments</button>
        <div className="sidebar-bottom">
          <div className="secure-note"><span>✦</span><div><b>Secure workspace</b><small>Master Admin access</small></div></div>
          <button className="logout-button" onClick={logout}>↪ <span>Sign out</span></button>
        </div>
      </aside>

      <section className="main-area">
        <header className="topbar">
          <div><span className="crumb">GIFTORA <b>/</b> MASTER ADMIN</span><h1>{({overview:"Overview",businesses:"Business Management",analytics:"Platform Analytics",customers:"Customer Management",owners:"Owner Management",rewards:"Rewards Management",support:"Support & Complaints",notifications:"Notifications",reports:"Reports & Downloads",activity:"Activity Log",application:"Application Control",settings:"Platform Settings",subscriptions:"Plans & Payments"} as Record<string,string>)[activeSection] || "Master Admin"}</h1></div>
          <button className="admin-profile" onClick={() => setActiveSection("settings")} aria-label="Open Profile and Settings"><span className="online-dot" />{adminUser?.user_metadata?.admin_avatar_url ? <img className="profile-avatar-image" src={adminUser.user_metadata.admin_avatar_url} alt="Admin profile" /> : <span className="profile-avatar">{(adminName || "G").slice(0,1).toUpperCase()}</span>}<span className="profile-text"><b>{adminName || "Master Admin"}</b><small>Platform Owner · Profile & Settings</small></span></button>
        </header>

        <div className="content">
          <div className="welcome-banner">
            <div className="welcome-copy"><span className="welcome-kicker">YOUR PLATFORM AT A GLANCE</span><h2>Welcome To GIFTORA <span>✦</span></h2><p>Manage Your Business Network, Track Growth And Keep Everything Running Smoothly.</p></div>
            <div className="banner-art" aria-hidden="true"><div className="banner-orbit orbit-one" /><div className="banner-orbit orbit-two" /><div className="banner-gift">🎁</div><span className="spark spark-a">✦</span><span className="spark spark-b">✧</span></div>
          </div>

          <div className="section-heading"><div><h2>Platform Overview</h2><p>Your GIFTORA network in real time</p></div><span className="verified-pill"><i /> {status}</span></div>
          <div className="metrics-grid">
            <MetricCard label="Total Businesses" value={businesses.length} detail={activeBusinesses + " Active Businesses"} icon="▣" accent="#eee5ff" />
            <MetricCard label="Total Customers" value={counts.customers} detail="Across All Businesses" icon="♙" accent="#e4f5ef" />
            <MetricCard label="Total Visits" value={counts.visits} detail="Staff-Approved Visits" icon="↗" accent="#fff1d9" />
            <MetricCard label="Rewards Redeemed" value={counts.redemptions} detail="Completed Redemptions" icon="◇" accent="#e8efff" />
          </div>

          {activeSection === "overview" && <>
            <div className="two-column">
              <section className="surface-card">
                <div className="card-heading"><div><h3>Business Activity</h3><p>Current business account status</p></div><button className="text-button" onClick={() => setActiveSection("businesses")}>View All →</button></div>
                <div className="activity-list">
                  <div className="activity-row"><span className="activity-icon active-icon">✓</span><div><b>Active Businesses</b><small>Businesses currently able to receive visits</small></div><strong>{activeBusinesses}</strong></div>
                  <div className="activity-row"><span className="activity-icon paused-icon">Ⅱ</span><div><b>Suspended Businesses</b><small>Temporarily paused accounts</small></div><strong>{suspendedBusinesses}</strong></div>
                  <div className="activity-row"><span className="activity-icon new-icon">✦</span><div><b>Latest Registration</b><small>{businesses[0] ? businesses[0].business_name : "No registrations yet"}</small></div><strong>{businesses[0] ? new Date(businesses[0].created_at).toLocaleDateString() : "—"}</strong></div>
                </div>
              </section>
              <section className="surface-card">
                <div className="card-heading"><div><h3>Quick Actions</h3><p>Common platform controls</p></div></div>
                <div className="quick-actions">
                  <button onClick={() => setActiveSection("businesses")}><span>▣</span><b>Manage Businesses</b><small>Search, suspend or reactivate</small></button>
                  <button onClick={() => setActiveSection("analytics")}><span>▥</span><b>View Analytics</b><small>See platform totals</small></button>
                  <button onClick={() => setActiveSection("subscriptions")}><span>◇</span><b>Plans & Payments</b><small>View future billing setup</small></button>
                </div>
              </section>
            </div>
            <section className="surface-card recent-card">
              <div className="card-heading"><div><h3>Recently Registered Businesses</h3><p>Latest business profiles added to GIFTORA</p></div><button className="text-button" onClick={() => setActiveSection("businesses")}>Manage Businesses →</button></div>
              <BusinessTable businesses={businesses.slice(0, 5)} loading={loading} deletingId={deletingId} onToggle={toggleBusinessStatus} pendingStatusBusinessId={pendingStatusBusiness?.id ?? null} onConfirmToggle={confirmBusinessStatusChange} onCancelToggle={() => setPendingStatusBusiness(null)} onDelete={deleteBusiness} />
            </section>
          </>}

          {activeSection === "businesses" && <section className="surface-card business-section">
            <div className="card-heading"><div><h3>All Businesses</h3><p>Search and manage every registered business profile</p></div><span className="count-pill">{filteredBusinesses.length} RESULTS</span></div>
            <input className="search-input" aria-label="Search businesses" placeholder="⌕   Search by business name, address, phone or Business ID" value={search} onChange={(e) => setSearch(e.target.value)} />
            <BusinessTable businesses={filteredBusinesses} loading={loading} deletingId={deletingId} onToggle={toggleBusinessStatus} pendingStatusBusinessId={pendingStatusBusiness?.id ?? null} onConfirmToggle={confirmBusinessStatusChange} onCancelToggle={() => setPendingStatusBusiness(null)} onDelete={deleteBusiness} />
          </section>}

          {activeSection === "customers" && <section className="surface-card module-workspace">
            <div className="card-heading"><div><h3>Customer Privacy Overview</h3><p>Platform-level customer information without exposing individual records</p></div><span className="count-pill">PRIVACY PROTECTED</span></div>
            <div className="customer-overview-grid">
              <article><span>Total Customer Profiles</span><strong>{counts.customers.toLocaleString()}</strong><small>Across all registered businesses</small></article>
              <article><span>Staff-Approved Visits</span><strong>{counts.visits.toLocaleString()}</strong><small>Combined platform total</small></article>
              <article><span>Rewards Redeemed</span><strong>{counts.redemptions.toLocaleString()}</strong><small>Combined platform total</small></article>
            </div>
            <div className="privacy-callout"><b>Customer Privacy Is Protected</b><p>Master Admin Yahan Customer Ke Naam, Mobile Number, Individual Visit History Ya Reward Details Nahi Dekh Sakta. Ye Records Sirf Sambandhit Business Owner Ke Liye Available Hain. Platform Ko Sirf Aggregate Counts Dikhte Hain.</p></div>
            <p className="module-note">Is Section Mein Abhi Sirf Verified Aggregate Counts Hain. Customer Search, Individual Profile, Export Ya Contact Karne Ka Koi Option Enable Nahi Hai.</p>
          </section>}

                    {activeSection === "owners" && <section className="surface-card module-workspace">
            <div className="card-heading"><div><h3>Owner Account Overview</h3><p>Aggregate account counts only — no owner personal details</p></div><span className="count-pill">PRIVACY PROTECTED</span></div>
            <div className="customer-overview-grid">
              <article><span>Total Owner Accounts</span><strong>{ownerCounts.total.toLocaleString()}</strong><small>Unique accounts linked to businesses</small></article>
              <article><span>Owners With Active Businesses</span><strong>{ownerCounts.active.toLocaleString()}</strong><small>At least one active business profile</small></article>
              <article><span>Owners Without Active Business</span><strong>{ownerCounts.inactive.toLocaleString()}</strong><small>All linked businesses are suspended</small></article>
              <article><span>Owners With Multiple Businesses</span><strong>{ownerCounts.multiple.toLocaleString()}</strong><small>More than one registered business</small></article>
            </div>
            <div className="privacy-callout"><b>Owner Privacy Is Protected</b><p>Master Admin Ko Yahan Owner Ka Email, Phone, Personal Profile Ya Login Details Nahi Dikhte. Sirf Platform Planning Ke Liye Zaroori Combined Counts Dikhte Hain. Business-Specific Account Actions Business Management Mein Hi Rahenge.</p></div>
            <p className="module-note">Is Module Mein Koi Owner Login, Password, Email Ya Personal Data Edit Karne Ka Option Nahi Hai.</p>
          </section>}

          {activeSection === "rewards" && <section className="surface-card module-workspace">
            <div className="card-heading"><div><h3>Reward Platform Overview</h3><p>Combined reward statistics across GIFTORA businesses</p></div><span className="count-pill">PRIVACY PROTECTED</span></div>
            <div className="customer-overview-grid">
              <article><span>Total Reward Programs</span><strong>{rewardCounts.total.toLocaleString()}</strong><small>All business reward definitions combined</small></article>
              <article><span>Active Reward Programs</span><strong>{rewardCounts.active.toLocaleString()}</strong><small>Currently marked active by businesses</small></article>
              <article><span>Total Rewards Redeemed</span><strong>{rewardCounts.redeemed.toLocaleString()}</strong><small>Combined redemption count</small></article>
            </div>
            <div className="privacy-callout"><b>Business Reward Privacy Is Protected</b><p>Master Admin Ko Individual Business Ke Reward Names, Terms, Customer Redemption Details Ya Customer Identity Nahi Dikhayi Jayegi. Sirf Platform-Level Combined Counts Available Hain.</p></div>
            <p className="module-note">Is Overview Mein Reward Edit, Delete, Customer Lookup Ya Export Ka Option Enable Nahi Hai. Business Owners Apne Reward Programs Ko Apne Dashboard Se Manage Karenge.</p>
          </section>}

{activeSection === "support" && <section className="surface-card module-workspace">
            <div className="card-heading"><div><h3>Support & Complaints</h3><p>Owner-submitted support requests only</p></div><span className="count-pill">{supportTickets.length} TICKETS</span></div>
            <div className="privacy-callout"><b>Privacy Protected</b><p>Ticket Content Wahi Hai Jo Business Owner Ne Khud Support Ke Liye Bheja Hai. Customer Personal Records Yahan Load Nahi Hote.</p></div>
            {supportTickets.length === 0 ? <div className="empty-state">Abhi Koi Support Ticket Nahi Aaya.</div> : supportTickets.map((t:any) => <article className="module-row" key={t.ticket_id}>
              <div className="module-row-head"><b>{t.subject}</b><span className="status-badge status-active">{t.status}</span></div>
              <small>{t.business_name} · <span title={t.created_at ? new Date(t.created_at).toLocaleString() : ""}>{formatMessageTime(t.created_at)}</span></small><p>{t.message}</p>{t.admin_reply && <><p><b>GIFTORA Reply:</b> {t.admin_reply}</p><small title={t.admin_reply_at ? new Date(t.admin_reply_at).toLocaleString() : ""}>GIFTORA Support · {formatMessageTime(t.admin_reply_at)}</small></>}{t.owner_reply && <><p><b>Owner Reply:</b> {t.owner_reply}</p><small title={t.owner_reply_at ? new Date(t.owner_reply_at).toLocaleString() : ""}>{formatMessageTime(t.owner_reply_at)}</small></>}
              <div className="module-actions"><button disabled={moduleBusy} onClick={() => updateSupportTicket(t.ticket_id,"in_progress")}>In Progress</button><button disabled={moduleBusy} onClick={() => updateSupportTicket(t.ticket_id,"resolved")}>Resolve</button><button disabled={moduleBusy} onClick={() => updateSupportTicket(t.ticket_id,"closed")}>Close</button></div>
            </article>)}
            {moduleMessage && <p className="module-note" role="status">{moduleMessage}</p>}
          </section>}
          {activeSection === "notifications" && <section className="surface-card module-workspace">
            <div className="card-heading"><div><h3>Owner Notifications</h3><p>Send an announcement to all registered business owners</p></div><span className="count-pill">BROADCAST</span></div>
            <div className="privacy-callout"><b>Safe Delivery</b><p>Notification Sirf Business Owner Accounts Ko Jayega. Customer Ko Koi Direct Message Nahi Jayega.</p></div>
            <label className="settings-label">Notification Title</label><input className="settings-input" maxLength={100} value={notificationTitle} onChange={e=>setNotificationTitle(e.target.value)} placeholder="e.g. GIFTORA Update" />
            <label className="settings-label">Message</label><textarea className="settings-input module-textarea" maxLength={2000} value={notificationMessage} onChange={e=>setNotificationMessage(e.target.value)} placeholder="Write a short announcement for business owners..." />
            <button className="save-settings" disabled={moduleBusy || notificationTitle.trim().length<3 || notificationMessage.trim().length<3} onClick={sendPlatformNotification}>{moduleBusy ? "Sending…" : "Send To All Owners"}</button>
            {moduleMessage && <p className="module-note" role="status">{moduleMessage}</p>}
          </section>}
          {activeSection === "reports" && <section className="surface-card module-workspace">
            <div className="card-heading"><div><h3>Platform Reports</h3><p>Privacy-safe combined platform totals</p></div><span className="count-pill">AGGREGATE ONLY</span></div>
            {reportTotals && <button className="save-settings" type="button" onClick={downloadPlatformReport} style={{marginBottom:14}}>Download Aggregate CSV Report</button>}
            {reportTotals ? <div className="customer-overview-grid">
              {[[ "Businesses",reportTotals.total_businesses ],["Active Businesses",reportTotals.active_businesses],["Suspended Businesses",reportTotals.suspended_businesses],["Owners",reportTotals.total_owners],["Customers",reportTotals.total_customers],["Approved Visits",reportTotals.total_visits],["Reward Programs",reportTotals.total_rewards],["Redemptions",reportTotals.total_redemptions]].map(([label,value]:any)=><article key={label}><span>{label}</span><strong>{Number(value).toLocaleString()}</strong><small>Combined platform count</small></article>)}
            </div> : <div className="empty-state">Report Data Load Nahi Hua. Migration 038 Verify Karein.</div>}
            <div className="privacy-callout"><b>No Individual Business Reports</b><p>Is Report Mein Kisi Business Ka Private Sales Data, Customer Identity Ya Individual Visit List Include Nahi Hai.</p></div>
          </section>}
          {activeSection === "activity" && <section className="surface-card module-workspace">
            <div className="card-heading"><div><h3>Master Admin Activity Log</h3><p>Recorded business, support and notification actions</p></div><span className="count-pill">{activityRows.length} RECORDS</span></div>
            {activityRows.length === 0 ? <div className="empty-state">Abhi Koi Admin Activity Record Nahi Hai.</div> : activityRows.map((a:any,i:number)=><div className="activity-row" key={i}><span className="activity-icon new-icon">◷</span><div><b>{a.action}</b><small>{a.target_type}{a.target_id ? " · "+a.target_id : ""} · {a.details || ""}</small></div><strong title={new Date(a.created_at).toLocaleString()}>{formatMessageTime(a.created_at)}</strong></div>)}
            <p className="module-note">Activity Log Mein Business Status Changes, Support Ticket Aur Notification Actions Record Hote Hain. Purane Historical Actions Ismein Nahi Honge.</p>
          </section>}
          {activeSection === "application" && <section className="surface-card module-workspace">
            <div className="card-heading"><div><h3>Application Control</h3><p>Current platform controls and readiness</p></div><span className="count-pill">SAFE MODE</span></div>
            <button className="save-settings" type="button" onClick={refreshAdminWorkspace} disabled={loading}>Refresh Platform Data</button>
            <div className="module-info-grid"><article><span>✓</span><b>Business Accounts</b><small>Business Management Se Suspend / Reactivate Ho Sakte Hain.</small></article><article><span>✓</span><b>Privacy Controls</b><small>Customer, Visit Aur Redemption Records Owner-Scoped Hain.</small></article><article><span>◷</span><b>Payments</b><small>Billing Aur Payment Collection Abhi Not Connected Hai.</small></article></div>
            <div className="privacy-callout"><b>Dangerous Global Switches Disabled</b><p>Maintenance Mode Aur Global Login Blocking Tab Tak Enable Nahi Honge Jab Tak Har Route Par Properly Enforce Aur Test Na Ho.</p></div>
          </section>}

          {activeSection === "analytics" && <div className="analytics-grid">
            <section className="surface-card"><h3>Platform Performance</h3><p className="muted">Verified totals across all businesses</p><div className="big-total">{counts.visits.toLocaleString()}</div><b>Total Approved Visits</b><div className="simple-bars"><div><span style={{ width: businesses.length ? "100%" : "0%" }} /></div><small>{businesses.length} registered businesses</small><div><span style={{ width: counts.customers ? "100%" : "0%" }} /></div><small>{counts.customers} customer profiles</small><div><span style={{ width: counts.redemptions ? "100%" : "0%" }} /></div><small>{counts.redemptions} rewards redeemed</small></div></section>
            <section className="surface-card"><h3>Business Account Health</h3><p className="muted">Active and suspended account counts</p><div className="health-number">{activeBusinesses}<small>Active</small></div><div className="health-track"><span style={{ width: businesses.length ? (activeBusinesses / businesses.length * 100) + "%" : "0%" }} /></div><p className="muted">{suspendedBusinesses} suspended · {businesses.length} total</p></section>
          </div>}

          {activeSection === "settings" && <div className="settings-grid">
            <section className="surface-card settings-card">
              <span className="settings-kicker">MASTER ADMIN ACCOUNT</span><h2>My Profile</h2>
              <p className="muted">Yahan Se Apna Naam Aur Profile Photo Manage Karein.</p>
              <div className="profile-edit-row">{adminUser?.user_metadata?.admin_avatar_url ? <img className="profile-preview" src={adminUser.user_metadata.admin_avatar_url} alt="Admin profile preview" /> : <div className="profile-preview profile-placeholder">{(adminName || "G").slice(0,1).toUpperCase()}</div>}
                <div className="profile-actions"><label className="upload-button">{uploadingAsset === "avatar" ? "Uploading…" : "Change Profile Photo"}<input type="file" accept="image/png,image/jpeg,image/webp" disabled={!!uploadingAsset} onChange={e => { const f=e.target.files?.[0]; if(f) uploadAdminAsset(f,"avatar"); e.currentTarget.value=""; }} /></label>{adminUser?.user_metadata?.admin_avatar_url && <button type="button" className="remove-profile-button" onClick={removeAdminProfilePhoto} disabled={savingProfile}>Remove Profile Photo</button>}</div></div>
              <label className="settings-label">Admin Name</label><input className="settings-input" value={adminName} onChange={e => setAdminName(e.target.value)} placeholder="Enter Your Name" />
              <button className="save-settings" onClick={saveAdminProfile} disabled={savingProfile}>{savingProfile ? "Saving…" : "Save Profile"}</button>
            </section>
            <section className="surface-card settings-card">
              <span className="settings-kicker">GIFTORA BRANDING</span><h2>Platform Logo</h2>
              <p className="muted">Apna GIFTORA Logo Yahan Upload Kar Sakte Hain. Ye Filhal Master Admin Profile Ke Saath Save Hoga.</p>
              <div className="logo-preview-box">{adminUser?.user_metadata?.platform_logo_url ? <img src={adminUser.user_metadata.platform_logo_url} alt="GIFTORA logo" /> : <img src="/giftora-logo.svg" alt="Current GIFTORA logo" />}</div>
              <label className="upload-button">{uploadingAsset === "logo" ? "Uploading…" : "Upload / Change GIFTORA Logo"}<input type="file" accept="image/png,image/jpeg,image/webp" disabled={!!uploadingAsset} onChange={e => { const f=e.target.files?.[0]; if(f) uploadAdminAsset(f,"logo"); e.currentTarget.value=""; }} /></label><small className="settings-help">PNG, JPG Ya WEBP · Maximum 2 MB</small>{adminUser?.user_metadata?.platform_logo_url && <button type="button" className="remove-profile-button" onClick={restoreDefaultPlatformLogo} disabled={savingProfile}>Restore Default Logo</button>}
            </section>
            <section className="surface-card settings-card appearance-card">
              <span className="settings-kicker">DISPLAY PREFERENCES</span><h2>Appearance</h2><p className="muted">Master Admin Ka Background Aur Interface Apni Pasand Se Chunein.</p>
              <div className="theme-options">
                <button className={theme === "light" ? "theme-choice selected" : "theme-choice"} onClick={() => changeTheme("light")}><span className="theme-swatch light-swatch">Aa</span><b>White Mode</b><small>Light Background</small></button>
                <button className={theme === "dark" ? "theme-choice selected" : "theme-choice"} onClick={() => changeTheme("dark")}><span className="theme-swatch dark-swatch">Aa</span><b>Black Mode</b><small>Dark Background</small></button>
              </div>
            </section>
            {settingsMessage && <div className="settings-message" role="status">{settingsMessage}</div>}
          </div>}

          {activeSection === "subscriptions" && <section className="surface-card module-workspace">
            <div className="card-heading"><div><h3>Plans & Payments</h3><p>Trial, custom business pricing aur manual UPI payment verification</p></div><span className="count-pill">MANUAL PAYMENT</span></div>
            <div className="privacy-callout"><b>Important</b><p>Payment ko UPI/bank mein verify karne ke baad hi Approve karein. Existing business/customer/visit/reward data is module se delete ya reset nahi hota. Naye business ke liye default trial 3 days hai; trial start karna Master Admin ke control mein hai.</p></div>
            <div className="module-row">
              <h3>Business Subscription Settings</h3>
              <label className="settings-label">Select Business</label>
              <select className="settings-input" value={subscriptionBusinessId} onChange={e => { const id=e.target.value; setSubscriptionBusinessId(id); const row=subscriptions.find(x=>x.business_id===id); if(row){setTrialDays(String(row.trial_days));setCustomTrialDays(String(row.trial_days));setSubscriptionPrice(String(row.price_inr));setBillingCycle(row.billing_cycle);setPeriodDays(String(row.period_days ?? 30));} else {setTrialDays("3");setCustomTrialDays("3");setSubscriptionPrice("499");setBillingCycle("monthly");setPeriodDays("30");} }}><option value="">Choose a business</option>{businesses.map(b=><option key={b.id} value={b.id}>{b.business_name}</option>)}</select>
              <label className="settings-label">Free Trial Duration</label>
              <select className="settings-input" value={trialDays} onChange={e=>setTrialDays(e.target.value)}><option value="3">3 Days (Default)</option><option value="7">7 Days</option><option value="10">10 Days</option><option value="15">15 Days</option><option value="30">30 Days</option><option value="0">No Free Trial</option><option value="custom">Custom Days</option></select>
              {trialDays==="custom" && <><label className="settings-label">Custom Trial Days</label><input className="settings-input" type="number" min="0" max="3650" value={customTrialDays} onChange={e=>setCustomTrialDays(e.target.value)} /></>}
              <label className="settings-label">Subscription Price (₹)</label><input className="settings-input" type="number" min="0" step="0.01" value={subscriptionPrice} onChange={e=>setSubscriptionPrice(e.target.value)} />
              <label className="settings-label">Billing Duration</label>
              <select className="settings-input" value={billingCycle} onChange={e=>setBillingCycle(e.target.value)}><option value="monthly">Monthly (30 Days)</option><option value="six_months">6 Months</option><option value="yearly">Yearly (365 Days)</option><option value="one_time">One-time / Lifetime</option><option value="custom">Custom Duration</option><option value="free">Free Access</option></select>
              {billingCycle==="custom" && <><label className="settings-label">Custom Period Days</label><input className="settings-input" type="number" min="1" max="3650" value={periodDays} onChange={e=>setPeriodDays(e.target.value)} /></>}
              <div className="module-actions" style={{marginTop:14}}><button disabled={!subscriptionBusinessId || subscriptionBusy} onClick={saveSubscriptionSettings}>{subscriptionBusy?"Saving…":"Save Business Plan"}</button><button disabled={!subscriptionBusinessId || subscriptionBusy || !subscriptions.some(x=>x.business_id===subscriptionBusinessId)} onClick={startBusinessTrial}>Start Free Trial</button></div>
              {subscriptionBusinessId && <p className="module-note">Current status: {subscriptions.find(x=>x.business_id===subscriptionBusinessId)?.status ?? "Not configured"} · Trial expiry: {subscriptions.find(x=>x.business_id===subscriptionBusinessId)?.trial_ends_at ? new Date(subscriptions.find(x=>x.business_id===subscriptionBusinessId).trial_ends_at).toLocaleString() : "—"}</p>}
            </div>
            <div className="module-row">
              <h3>Giftora UPI Payment Details</h3>
              <label className="settings-label">Giftora UPI ID</label><input className="settings-input" value={paymentUpiId} onChange={e=>setPaymentUpiId(e.target.value)} placeholder="yourgiftora@upi" />
              <label className="settings-label">Upload / Change UPI QR (PNG/JPG/WEBP · 2 MB)</label><input className="settings-input" type="file" accept="image/png,image/jpeg,image/webp" disabled={subscriptionBusy} onChange={e=>{const file=e.target.files?.[0];if(file)uploadPaymentQr(file);e.currentTarget.value="";}} />
              {paymentQrUrl && <img src={paymentQrUrl} alt="Giftora UPI QR" style={{width:160,maxHeight:160,objectFit:"contain",display:"block",marginTop:12,border:"1px solid #eee",borderRadius:10,padding:8}} />}
              <label className="settings-label">Payment Instructions</label><textarea className="settings-input module-textarea" value={paymentInstructions} onChange={e=>setPaymentInstructions(e.target.value)} placeholder="Pay using Giftora UPI QR and submit payment request." />
              <button className="save-settings" disabled={subscriptionBusy} onClick={savePaymentSettings}>Save Payment Details</button>
            </div>
            <div className="module-row">
              <div className="module-row-head"><h3>Payment Requests</h3><span className="count-pill">{paymentRequests.filter(x=>x.status==="pending").length} PENDING</span></div>
              {paymentRequests.length===0 ? <div className="empty-state">Abhi koi payment request nahi aayi.</div> : paymentRequests.map(request=><article className="module-row" key={request.id}>
                <div className="module-row-head"><b>{request.businesses?.business_name ?? "Business"}</b><span className={"status-badge "+(request.status==="approved"?"status-active":"status-suspended")}>{request.status}</span></div>
                <p><b>Amount:</b> ₹{Number(request.amount_inr).toFixed(2)} · <b>Transaction ID:</b> {request.transaction_id || "Not provided"}</p>
                {request.owner_note && <p>{request.owner_note}</p>}{request.screenshot_url && <a href={request.screenshot_url} target="_blank" rel="noreferrer">View payment screenshot</a>}
                <small>{new Date(request.created_at).toLocaleString()}</small>
                {request.status==="pending" && <div className="module-actions"><button disabled={subscriptionBusy} onClick={()=>reviewPaymentRequest(request,"approved")}>Approve Verified Payment</button><button disabled={subscriptionBusy} onClick={()=>reviewPaymentRequest(request,"rejected")}>Reject</button></div>}
              </article>)}
            </div>
            {subscriptionMessage && <p className="module-note" role="status">{subscriptionMessage}</p>}
          </section>}

          <footer className="footer"><span>© {new Date().getFullYear()} GIFTORA · Made For Smarter Rewards</span><span>Master Admin Workspace <b>•</b> Secure Access</span></footer>
        </div>
      </section>

      <style jsx global>{`
        *{box-sizing:border-box}
        body{margin:0;background:#f7f5fb}
        .admin-app{min-height:100vh;background:#f7f5fb;color:#21163f;font-family:Arial,Helvetica,sans-serif;display:flex}
        .sidebar{width:258px;min-height:100vh;background:#211638;color:#fff;padding:27px 17px 20px;display:flex;flex-direction:column;flex-shrink:0}
        .brand{display:flex;align-items:center;gap:11px;color:#fff;text-decoration:none;padding:0 8px 35px}
        .giftora-mark{display:grid;place-items:center;width:43px;height:43px;border-radius:14px;background:linear-gradient(140deg,#7a45d2,#a47cf0);box-shadow:0 7px 20px #09031645;flex-shrink:0}
        .giftora-mark svg{width:33px;height:33px}
        .brand b{display:block;font-size:19px;letter-spacing:2px}
        .brand small{display:block;font-size:8px;letter-spacing:1.7px;color:#b9a9d3;margin-top:4px}
        .side-label{font-size:9px;letter-spacing:1.7px;color:#9385aa;font-weight:800;padding:0 12px 12px}
        .side-link{width:100%;display:flex;align-items:center;gap:12px;text-align:left;border:0;background:transparent;color:#c8bfd7;padding:13px 12px;border-radius:11px;font-size:12px;font-weight:700;cursor:pointer;margin:2px 0}
        .side-link>span{font-size:17px;width:19px;text-align:center}
        .side-link i{font-style:normal;font-size:10px;margin-left:auto;background:#ffffff18;padding:3px 7px;border-radius:20px}
        .side-link.active{background:linear-gradient(100deg,#7040bb,#8956d2);color:white;box-shadow:0 8px 20px #12092755}
        .tools-label{margin-top:30px}
        .sidebar-bottom{margin-top:auto}
        .secure-note{display:flex;align-items:center;gap:10px;padding:14px 10px;border:1px solid #ffffff18;border-radius:12px;margin-bottom:15px}
        .secure-note>span{color:#f0c36a;font-size:22px}
        .secure-note b,.secure-note small{display:block}
        .secure-note b{font-size:11px}.secure-note small{font-size:9px;color:#a99cbb;margin-top:4px}
        .logout-button{width:100%;border:0;background:transparent;color:#d7cfe3;text-align:left;padding:12px;display:flex;gap:12px;cursor:pointer;font-size:13px}
        .main-area{min-width:0;flex:1}
        .topbar{height:91px;background:#fff;border-bottom:1px solid #eeeaf5;padding:0 38px;display:flex;align-items:center;justify-content:space-between}
        .crumb{font-size:9px;font-weight:800;letter-spacing:1.5px;color:#988eaa}.crumb b{color:#c9bfd7;margin:0 7px}
        .topbar h1{font-size:22px;margin:7px 0 0;letter-spacing:-.5px}
        .admin-profile{display:flex;align-items:center;gap:10px;font-size:11px}.admin-profile>div b,.admin-profile>div small{display:block}.admin-profile>div small{color:#958ba5;margin-top:4px;font-size:10px}
        .profile-avatar{width:36px;height:36px;border-radius:50%;display:grid;place-items:center;color:white;font-weight:900;background:linear-gradient(135deg,#6d35c8,#aa83ee)}
        .online-dot{width:7px;height:7px;border-radius:50%;background:#22b879;margin-right:1px}
        .content{max-width:1500px;margin:auto;padding:29px 38px 22px}
        .welcome-banner{min-height:172px;border-radius:18px;padding:29px 34px;background:linear-gradient(110deg,#4b2487,#7140b9 60%,#9365d2);color:#fff;position:relative;overflow:hidden;display:flex;align-items:center;justify-content:space-between;box-shadow:0 12px 28px #5a319322}
        .welcome-copy{position:relative;z-index:2;max-width:620px}.welcome-kicker{font-size:9px;font-weight:800;letter-spacing:2px;color:#e3d3ff}
        .welcome-copy h2{font-size:26px;margin:11px 0 7px;letter-spacing:-.5px}.welcome-copy h2 span{color:#f6ce76}
        .welcome-copy p{font-size:11px;line-height:1.7;color:#e5d9f4;margin:0}
        .banner-art{width:210px;height:140px;position:absolute;right:50px;top:15px;display:grid;place-items:center}
        .banner-gift{font-size:73px;filter:drop-shadow(0 10px 10px #29104455);z-index:1;transform:rotate(-7deg)}
        .banner-orbit{position:absolute;border:1px solid #ffffff35;border-radius:50%;width:130px;height:130px}
        .orbit-two{width:175px;height:175px;border-style:dashed}
        .spark{position:absolute;color:#ffda85;font-size:22px}.spark-a{top:8px;right:35px}.spark-b{bottom:7px;left:30px}
        .section-heading{display:flex;align-items:center;justify-content:space-between;margin:27px 0 14px}
        .section-heading h2{font-size:16px;margin:0}.section-heading p{font-size:10px;color:#91879f;margin:5px 0 0}
        .verified-pill{font-size:9px;color:#16865b;background:#e9f8f0;padding:8px 11px;border-radius:30px;font-weight:700}
        .verified-pill i{display:inline-block;width:6px;height:6px;border-radius:50%;background:#20ad70;margin-right:5px}
        .metrics-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}
        .metric-card{background:white;border:1px solid #eeeaf5;border-radius:14px;padding:17px 18px;box-shadow:0 4px 15px #2e174c05;min-width:0}
        .metric-top{display:flex;justify-content:space-between;align-items:center}.metric-label{font-size:10px;color:#827990;font-weight:700}
        .metric-icon{width:32px;height:32px;border-radius:10px;display:grid;place-items:center;color:#6540a5;font-size:17px}
        .metric-value{display:block;font-size:27px;letter-spacing:-1px;margin:10px 0 5px}.metric-detail{font-size:9px;color:#a098ad}
        .two-column{display:grid;grid-template-columns:1.1fr .9fr;gap:15px;margin-top:16px}
        .surface-card{background:#fff;border:1px solid #eeeaf5;border-radius:15px;padding:19px;box-shadow:0 4px 16px #2e174c05;min-width:0}
        .card-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:15px}
        .card-heading h3,.surface-card h3{font-size:13px;margin:0}.card-heading p,.muted{font-size:10px;color:#978da5;margin:5px 0 0}
        .text-button{border:0;background:transparent;color:#7040bd;font-size:10px;font-weight:800;cursor:pointer;white-space:nowrap}
        .activity-row{display:flex;align-items:center;gap:11px;padding:12px 0;border-top:1px solid #f2eff6}
        .activity-icon{width:30px;height:30px;display:grid;place-items:center;border-radius:9px;font-size:13px;font-weight:800}
        .active-icon{background:#e7f7ef;color:#1a9a64}.paused-icon{background:#fff2df;color:#b77b1c}.new-icon{background:#f0eaff;color:#8052cb}
        .activity-row>div{flex:1;min-width:0}.activity-row b,.activity-row small{display:block}.activity-row b{font-size:10px}.activity-row small{font-size:9px;color:#9a91a7;margin-top:4px}.activity-row>strong{font-size:11px;white-space:nowrap}
        .quick-actions{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
        .quick-actions button{border:1px solid #eeeaf5;background:#fff;border-radius:11px;padding:13px 9px;text-align:left;cursor:pointer;min-width:0}
        .quick-actions button>span{display:grid;place-items:center;width:29px;height:29px;border-radius:9px;background:#f1eaff;color:#7040bd;font-size:15px;margin-bottom:10px}
        .quick-actions b,.quick-actions small{display:block}.quick-actions b{font-size:9px}.quick-actions small{font-size:8px;color:#978da5;line-height:1.5;margin-top:5px}
        .recent-card{margin-top:15px}.business-section{margin-top:0}.count-pill{font-size:9px;font-weight:800;color:#7547bd;background:#f2ebff;border-radius:20px;padding:7px 9px;white-space:nowrap}
        .search-input{width:100%;border:1px solid #eae5f1;border-radius:10px;padding:13px 14px;font:inherit;font-size:11px;outline:none;margin:0 0 13px;background:#fcfbfe;color:#21163f}
        .search-input:focus{border-color:#9971d5;box-shadow:0 0 0 3px #8b5cf61a}
        .business-table-wrap{overflow-x:auto}.business-table{width:100%;border-collapse:collapse;min-width:620px}
        .business-table th{text-align:left;font-size:9px;letter-spacing:.5px;color:#9b91a9;background:#faf9fc;padding:11px 10px;font-weight:800}
        .business-table td{padding:12px 10px;border-bottom:1px solid #f1eef5;font-size:10px;color:#514765;vertical-align:middle}
        .business-name{font-weight:800;color:#2b2040!important}.business-sub{display:block;color:#a098ad;font-size:9px;margin-top:4px;max-width:230px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .status-badge{display:inline-flex;align-items:center;gap:5px;padding:5px 8px;border-radius:20px;font-size:9px;font-weight:800}
        .status-badge:before{content:"";width:5px;height:5px;border-radius:50%;background:currentColor}
        .status-confirm-box{margin-top:10px;padding:10px;border:1px solid #d9b66b;border-radius:10px;background:#fff9e9;min-width:190px}.status-confirm-box strong{display:block;font-size:12px;color:#49360f}.status-confirm-box small{display:block;margin:5px 0 8px;color:#66552f;line-height:1.4}.status-active{background:#e8f8f0;color:#178a5b}.status-suspended{background:#fff2e4;color:#b4751b}
        .table-actions{display:flex;gap:6px;white-space:nowrap}.table-actions button{border:1px solid #e9e3f0;background:white;border-radius:7px;padding:7px 8px;font-size:9px;font-weight:700;cursor:pointer;color:#6740a7}.table-actions button.danger{color:#b42318}.table-actions button:disabled{opacity:.5;cursor:wait}
        .empty-state{text-align:center;color:#9288a0;font-size:11px;padding:30px 10px}
        .analytics-grid{display:grid;grid-template-columns:1.3fr 1fr;gap:15px}.big-total{font-size:40px;font-weight:900;margin:25px 0 4px}.analytics-grid .surface-card>b{font-size:11px}
        .simple-bars{margin-top:22px}.simple-bars>div{height:7px;background:#f0edf5;border-radius:10px;margin:8px 0 5px;overflow:hidden}.simple-bars>div span{height:100%;display:block;background:linear-gradient(90deg,#6d35c8,#b18bed);border-radius:10px}.simple-bars small{font-size:9px;color:#948aa2}
        .health-number{font-size:43px;font-weight:900;color:#19895e;margin-top:30px}.health-number small{font-size:11px;color:#8e849b;margin-left:8px;font-weight:600}
        .health-track{height:9px;background:#f1edf5;border-radius:20px;margin:17px 0 10px;overflow:hidden}.health-track span{height:100%;display:block;background:linear-gradient(90deg,#1b9b69,#7bd4a7);border-radius:20px}
        .payments-card{text-align:center;padding:38px 25px}.coming-icon{display:grid;place-items:center;margin:0 auto 15px;width:54px;height:54px;border-radius:17px;background:#f1eaff;color:#7040bd;font-size:27px}
        .coming-label{font-size:9px;letter-spacing:1.8px;font-weight:900;color:#8a5bc9}.payments-card h2{font-size:23px;margin:9px 0}.payments-card>p{max-width:610px;margin:0 auto;color:#8c8299;font-size:11px;line-height:1.8}
        .planned-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;max-width:750px;margin:25px auto}.planned-grid article{padding:15px;border:1px solid #eeeaf5;border-radius:11px;text-align:left}.planned-grid b,.planned-grid small{display:block}.planned-grid b{font-size:10px}.planned-grid small{font-size:9px;color:#958ba3;margin-top:7px;line-height:1.5}
        .not-connected{display:inline-block;padding:8px 12px;border-radius:30px;background:#fff5e6;color:#a66b14;font-size:9px;font-weight:800}
        .footer{display:flex;justify-content:space-between;gap:12px;color:#a39aaf;font-size:9px;padding:23px 2px 5px}.footer b{color:#c1a2ed;margin:0 4px}
        .admin-profile{border:0;background:transparent;cursor:pointer;color:#21163f;padding:0;text-align:left}
        .profile-avatar-image{width:36px;height:36px;border-radius:50%;object-fit:cover}
        .settings-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:15px}
        .settings-card h2{font-size:17px;margin:9px 0 5px}
        .settings-kicker{font-size:9px;font-weight:900;letter-spacing:1.5px;color:#8b5cf6}
        .profile-actions{display:flex;flex-wrap:wrap;gap:9px;align-items:center}.remove-profile-button{border:1px solid #f0caca;background:#fff5f5;color:#b42318;border-radius:11px;padding:11px 14px;font-weight:700;cursor:pointer}.remove-profile-button:disabled{opacity:.55;cursor:not-allowed}
        .profile-edit-row{display:flex;align-items:center;gap:14px;margin:20px 0}
        .profile-preview{width:64px;height:64px;border-radius:18px;object-fit:cover}
        .profile-placeholder{display:grid;place-items:center;background:linear-gradient(135deg,#6d35c8,#aa83ee);color:#fff;font-size:26px;font-weight:900}
        .upload-button,.save-settings{display:inline-flex;align-items:center;justify-content:center;border:0;border-radius:9px;background:#7040bd;color:#fff;padding:11px 14px;font-size:10px;font-weight:800;cursor:pointer}
        .upload-button input{display:none}
        .settings-label{display:block;font-size:10px;font-weight:800;margin:12px 0 7px}
        .settings-input{width:100%;padding:12px;border:1px solid #e9e3f0;border-radius:9px;font:inherit;font-size:12px;color:#21163f;background:#fff}
        .save-settings{margin-top:12px}.save-settings:disabled{opacity:.6}
        .logo-preview-box{height:90px;display:flex;align-items:center;justify-content:flex-start;margin:18px 0}
        .logo-preview-box img{max-width:100%;max-height:75px;object-fit:contain}
        .settings-help{display:block;color:#958ba3;font-size:9px;margin-top:10px}
        .theme-options{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:18px}
        .theme-choice{border:1px solid #e9e3f0;border-radius:12px;background:#fff;padding:12px;text-align:left;cursor:pointer;color:#21163f}
        .theme-choice.selected{border:2px solid #8252ce;box-shadow:0 0 0 3px #8b5cf61a}
        .theme-swatch{height:58px;border-radius:8px;display:grid;place-items:center;font-size:20px;font-weight:900;margin-bottom:10px}
        .light-swatch{background:#fff;color:#21163f;border:1px solid #eee}.dark-swatch{background:#171321;color:#fff}
        .theme-choice b,.theme-choice small{display:block;font-size:10px}.theme-choice small{font-size:9px;color:#958ba3;margin-top:4px}
        .settings-message{grid-column:1/-1;background:#eaf8f0;color:#16764e;padding:12px;border-radius:9px;font-size:11px}
        .customer-overview-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:22px 0}
        .customer-overview-grid article{border:1px solid #eeeaf5;border-radius:13px;padding:18px;display:flex;flex-direction:column;gap:8px}
        .customer-overview-grid article span{font-size:10px;color:#817790;font-weight:700}
        .customer-overview-grid article strong{font-size:28px;color:#2b2040}
        .customer-overview-grid article small{font-size:9px;color:#978da5}
        .theme-dark .customer-overview-grid article{background:#211c2c;border-color:#40364f}
        .theme-dark .customer-overview-grid article span,.theme-dark .customer-overview-grid article small{color:#b6abc8}
        .theme-dark .customer-overview-grid article strong{color:#fff}
        .module-workspace{min-height:360px}.module-row{border:1px solid #eeeaf5;border-radius:12px;padding:15px;margin:12px 0}.module-row-head{display:flex;justify-content:space-between;gap:12px;align-items:center}.module-row>small{display:block;color:#958ba3;margin-top:6px;font-size:9px}.module-row p{font-size:11px;line-height:1.6;color:#625873}.module-actions{display:flex;flex-wrap:wrap;gap:8px}.module-actions button{border:1px solid #e8e0f1;background:#fff;color:#6940a6;border-radius:8px;padding:8px 11px;font-size:10px;font-weight:700}.module-actions button:disabled{opacity:.5}.module-textarea{min-height:120px;resize:vertical}.theme-dark .module-row{border-color:#40364f}.theme-dark .module-row p{color:#c8bfd7}.theme-dark .module-actions button{background:#211c2c;border-color:#40364f;color:#f4efff}.privacy-callout{margin:18px 0;padding:16px 18px;border-radius:13px;background:#f1eaff;border:1px solid #e4d8ff;color:#38205f}.privacy-callout b{font-size:13px}.privacy-callout p{margin:7px 0 0;font-size:11px;line-height:1.7;color:#655080}.module-info-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:18px 0}.module-info-grid article{border:1px solid #eeeaf5;border-radius:12px;padding:16px;display:flex;flex-direction:column;gap:8px}.module-info-grid article>span{width:28px;height:28px;border-radius:9px;background:#e9f7ef;color:#21845a;display:grid;place-items:center}.module-info-grid b{font-size:12px}.module-info-grid small,.module-note{font-size:10px;line-height:1.6;color:#776f8b}.module-note{padding-top:12px;border-top:1px solid #eeeaf5}
        @media(max-width:760px){.module-info-grid{grid-template-columns:1fr}}
        .admin-app.theme-dark{background:#111018;color:#f4efff}
        .theme-dark .topbar,.theme-dark .surface-card,.theme-dark .metric-card{background:#1d1927;border-color:#342d40;color:#f4efff}
        .theme-dark .topbar h1,.theme-dark .metric-value,.theme-dark .card-heading h3,.theme-dark .surface-card h2,.theme-dark .surface-card h3,.theme-dark .activity-row b,.theme-dark .quick-actions b{color:#f4efff}
        .theme-dark .content{color:#f4efff}
        .theme-dark .metric-label,.theme-dark .metric-detail,.theme-dark .card-heading p,.theme-dark .muted,.theme-dark .activity-row small,.theme-dark .quick-actions small{color:#b6abc8}
        .theme-dark .activity-row,.theme-dark .business-table td{border-color:#342d40}
        .theme-dark .business-table th{background:#282333;color:#c2b7d3}
        .theme-dark .business-table td{color:#d8cfe5}.theme-dark .business-name{color:#fff!important}
        .theme-dark .search-input,.theme-dark .settings-input{background:#15121d;border-color:#40364f;color:#fff}
        .theme-dark .quick-actions button,.theme-dark .theme-choice,.theme-dark .table-actions button{background:#211c2c;border-color:#40364f;color:#f4efff}
        .theme-dark .theme-choice.selected{border-color:#a77be9}
        .theme-dark .planned-grid article{border-color:#40364f}.theme-dark .planned-grid b{color:#fff}
        .theme-dark .footer{color:#a99dbb}.theme-dark .admin-profile{color:#fff}.theme-dark .text-button{color:#c6a6ff}
        @media(max-width:1100px){.sidebar{width:220px}.content{padding:25px 23px}.topbar{padding:0 23px}.metrics-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
        @media(max-width:760px){.settings-grid{grid-template-columns:1fr}.admin-app{display:block}.sidebar{width:100%;min-height:0;padding:12px 13px;display:block}.brand{padding:0 3px 12px}.brand .giftora-mark{width:36px;height:36px}.brand b{font-size:16px}.side-label,.tools-label,.sidebar-bottom{display:none}.sidebar .side-link{display:inline-flex;width:auto;padding:9px 10px;margin:0 3px 3px 0;font-size:10px;gap:7px}.side-link>span{font-size:14px;width:auto}.side-link i{display:none}.topbar{height:75px;padding:0 16px}.topbar h1{font-size:18px}.admin-profile>div,.online-dot{display:none}.profile-avatar{width:32px;height:32px}.content{padding:16px 13px}.welcome-banner{min-height:150px;padding:23px 20px}.welcome-copy{max-width:75%}.welcome-copy h2{font-size:21px}.welcome-copy p{font-size:10px}.banner-art{right:-35px;opacity:.55}.section-heading{align-items:flex-start;gap:8px}.verified-pill{font-size:8px}.metrics-grid{gap:9px}.metric-card{padding:13px}.metric-value{font-size:23px}.metric-label{font-size:9px}.metric-detail{font-size:8px}.two-column,.analytics-grid{grid-template-columns:1fr}.quick-actions{gap:6px}.quick-actions button{padding:10px 7px}.quick-actions b{font-size:8px}.quick-actions small{font-size:7px}.surface-card{padding:14px}.footer{flex-direction:column;font-size:8px}.planned-grid{grid-template-columns:1fr}.payments-card{padding:27px 17px}}
        @media(max-width:390px){.welcome-copy{max-width:90%}.banner-art{right:-75px}.verified-pill{max-width:135px;line-height:1.4}.quick-actions{grid-template-columns:1fr}.quick-actions button{display:grid;grid-template-columns:30px 1fr;column-gap:8px;align-items:center}.quick-actions button>span{grid-row:span 2;margin:0}.quick-actions small{margin:2px 0 0}}
      `}</style>
    </main>
  );
}

function BusinessTable({ businesses, loading, deletingId, onToggle, pendingStatusBusinessId, onConfirmToggle, onCancelToggle, onDelete }: {
  businesses: Business[];
  loading: boolean;
  deletingId: string | null;
  onToggle: (business: Business) => void;
  pendingStatusBusinessId: string | null;
  onConfirmToggle: () => void;
  onCancelToggle: () => void;
  onDelete: (business: Business) => void;
}) {
  if (loading) return <div className="empty-state">Loading platform data…</div>;
  if (!businesses.length) return <div className="empty-state">No business profiles found.</div>;
  return (
    <div className="business-table-wrap"><table className="business-table">
      <thead><tr><th>BUSINESS</th><th>CONTACT</th><th>REGISTERED</th><th>STATUS</th><th>ACTIONS</th></tr></thead>
      <tbody>{businesses.map((business) => {
        const active = (business.account_status ?? "active") === "active";
        return <tr key={business.id}>
          <td><span className="business-name">{business.business_name}</span><span className="business-sub">{business.address || "Address not added"}</span><span className="business-sub">ID: {business.id}</span></td>
          <td>{business.phone || "—"}<span className="business-sub">{business.opening_hours || "Hours not added"}</span></td>
          <td>{new Date(business.created_at).toLocaleDateString()}</td>
          <td><span className={active ? "status-badge status-active" : "status-badge status-suspended"}>{active ? "Active" : "Suspended"}</span></td>
          <td><div className="table-actions"><button disabled={deletingId === business.id || pendingStatusBusinessId !== null} onClick={() => onToggle(business)}>{active ? "Suspend" : "Reactivate"}</button><button className="danger" disabled={deletingId === business.id} onClick={() => onDelete(business)}>{deletingId === business.id ? "Working…" : "Delete"}</button></div>{pendingStatusBusinessId === business.id && <div className="status-confirm-box"><strong>{active ? "Suspend" : "Reactivate"} {business.business_name}?</strong><small>{active ? "Public QR check-ins and new customer activity will stop." : "Public QR check-ins and customer activity will resume."} This action can be reversed.</small><div className="table-actions"><button disabled={deletingId === business.id} onClick={onConfirmToggle}>{deletingId === business.id ? "Working…" : "Yes, Confirm"}</button><button onClick={onCancelToggle}>Cancel</button></div></div>}</td>
        </tr>;
      })}</tbody>
    </table></div>
  );
}
