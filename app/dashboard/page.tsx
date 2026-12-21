"use client";
import { Fragment, useEffect, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { supabase } from "@/lib/supabase";

function formatMessageTime(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  const units: [number, Intl.RelativeTimeFormatUnit][] = [[60,"second"],[3600,"minute"],[86400,"hour"],[604800,"day"],[2629800,"week"],[31557600,"month"],[Infinity,"year"]];
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  if (seconds < 10) return "Just Now";
  let amount = seconds, unit: Intl.RelativeTimeFormatUnit = "second";
  for (const [limit, nextUnit] of units) { if (seconds < limit) { unit = nextUnit; break; } amount = Math.floor(seconds / (limit === 60 ? 60 : limit === 3600 ? 3600 : limit === 86400 ? 86400 : limit === 604800 ? 604800 : limit === 2629800 ? 2629800 : 31557600)); }
  const divisor = unit === "second" ? 1 : unit === "minute" ? 60 : unit === "hour" ? 3600 : unit === "day" ? 86400 : unit === "week" ? 604800 : unit === "month" ? 2629800 : 31557600;
  amount = Math.max(1, Math.floor(seconds / divisor));
  return rtf.format(-amount, unit);
}


type Business = {
  id: string;
  business_name: string;
  address: string | null;
  phone: string | null;
  owner_name: string | null;
  owner_phone: string | null;
  opening_hours: string | null;
  logo_url: string | null;
  instagram_url: string | null;
  google_reviews_url: string | null;
  minimum_bill_amount: number;
  account_status: string | null;
};
type PendingVisit = { id: string; customer_name: string; customer_phone: string; created_at: string; };
type CustomerBillEntry = { id: string; visit_date: string; created_at: string; bill_amount: number };
type CustomerBillCycle = { label: string; visits: number; required: number; total: number; current: boolean };
type RewardRedemptionBoundary = { reward_id: string; visits_at_redemption: number };
type Customer = { id: string; name: string; phone: string; totalBill: number; billHistory: CustomerBillEntry[]; billCycles: CustomerBillCycle[]; };

function buildCustomerBillCycles(billHistory: CustomerBillEntry[], redemptions: RewardRedemptionBoundary[], rewards: Reward[], activeRequired: number): CustomerBillCycle[] {
  const cycles: CustomerBillCycle[] = [];
  let cursor = 0;
  const boundaries = [...redemptions].sort((a, b) => Number(a.visits_at_redemption) - Number(b.visits_at_redemption));
  boundaries.forEach((redemption, index) => {
    const end = Math.min(billHistory.length, Math.max(cursor, Number(redemption.visits_at_redemption) || cursor));
    if (end > cursor) {
      const entries = billHistory.slice(cursor, end);
      const oldReward = rewards.find(reward => reward.id === redemption.reward_id);
      cycles.push({ label: `Completed Reward Cycle ${cycles.length + 1}`, visits: entries.length, required: Math.max(1, Number(oldReward?.visits_required || activeRequired)), total: entries.reduce((sum, item) => sum + item.bill_amount, 0), current: false });
    }
    cursor = end;
  });
  const currentEntries = billHistory.slice(cursor);
  cycles.push({ label: "Current Reward Cycle", visits: currentEntries.length, required: activeRequired, total: currentEntries.reduce((sum, item) => sum + item.bill_amount, 0), current: true });
  return cycles;
}
type Reward = {
  id: string;
  reward_name: string;
  visits_required: number;
  description: string | null;
  category: string;
  validity_days: number;
  start_date: string | null;
  end_date: string | null;
  terms_conditions: string | null;
  photo_mode: string;
  photo_url: string | null;
  active: boolean;
};
type ReadyRewardCustomer = { customer_id: string; customer_name: string; customer_phone: string; reward_id: string; reward_name: string; visits_required: number; new_visits: number };
type BusinessOffer = { id: string; offer_name: string; description: string | null; offer_type: string; start_date: string; end_date: string; terms_conditions: string | null; is_active: boolean; created_at: string };

export default function Dashboard() {
  const [authChecking, setAuthChecking] = useState(true);
  const [email, setEmail] = useState("");
  const [business, setBusiness] = useState<Business | null>(null);
  const [message, setMessage] = useState("");
  const [needsSetup, setNeedsSetup] = useState(false);
  const [stats, setStats] = useState({ customers: 0, visits: 0, redeemed: 0, sales: 0 });
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [offers, setOffers] = useState<BusinessOffer[]>([]);
  const [offerName, setOfferName] = useState("");
  const [offerDescription, setOfferDescription] = useState("");
  const [offerType, setOfferType] = useState("Special Offer");
  const [offerStartDate, setOfferStartDate] = useState("2026-12-17");
  const [offerEndDate, setOfferEndDate] = useState("2026-12-17");
  const [offerTerms, setOfferTerms] = useState("");
  const [editingOfferId, setEditingOfferId] = useState("");
  const [savingOffer, setSavingOffer] = useState(false);
  const [showOfferEditor, setShowOfferEditor] = useState(false);
  const [rewardName, setRewardName] = useState("");
  const [visitsRequired, setVisitsRequired] = useState("6");
  const [rewardDescription, setRewardDescription] = useState("");
  const [rewardCategory, setRewardCategory] = useState("Food");
  const [rewardValidityDays, setRewardValidityDays] = useState("15");
  const todayDate = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; };
  const [rewardStartDate, setRewardStartDate] = useState(todayDate);
  const [rewardEndDate, setRewardEndDate] = useState(todayDate);
  const [rewardTerms, setRewardTerms] = useState("");
  const [rewardPhotoMode, setRewardPhotoMode] = useState("none");
  const [rewardPhotoFile, setRewardPhotoFile] = useState<File | null>(null);
  const [customerSearch, setCustomerSearch] = useState("");
  const [savingReward, setSavingReward] = useState(false);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [savingLogo, setSavingLogo] = useState(false);
  const [instagramUrl, setInstagramUrl] = useState("");
  const [businessAddress, setBusinessAddress] = useState("");
  const [businessPhone, setBusinessPhone] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [ownerPhone, setOwnerPhone] = useState("");
  const [savingSettings, setSavingSettings] = useState(false);
  const [openingHours, setOpeningHours] = useState("");
  const [editingBusinessProfile, setEditingBusinessProfile] = useState(false);
  const [googleReviewsUrl, setGoogleReviewsUrl] = useState("");
  const [minimumBillAmount, setMinimumBillAmount] = useState("0");
  const [savingMinimumBill, setSavingMinimumBill] = useState(false);
  const [savingBusinessLinks, setSavingBusinessLinks] = useState(false);
  const [qrImage, setQrImage] = useState("");
  const [pendingVisits, setPendingVisits] = useState<PendingVisit[]>([]);
  const [customersList, setCustomersList] = useState<Customer[]>([]);
  const [expandedCustomerBillId, setExpandedCustomerBillId] = useState<string | null>(null);
  const [processingVisit, setProcessingVisit] = useState("");
  const [readyRewardCustomers, setReadyRewardCustomers] = useState<ReadyRewardCustomer[]>([]);
  const [redeemingReward, setRedeemingReward] = useState("");
  const [editingRewardId, setEditingRewardId] = useState("");
  const [editRewardName, setEditRewardName] = useState("");
  const [editVisitsRequired, setEditVisitsRequired] = useState("6");
  const [editRewardDescription, setEditRewardDescription] = useState("");
  const [editRewardCategory, setEditRewardCategory] = useState("Food");
  const [editRewardValidityDays, setEditRewardValidityDays] = useState("15");
  const [editRewardStartDate, setEditRewardStartDate] = useState(todayDate);
  const [editRewardEndDate, setEditRewardEndDate] = useState(todayDate);
  const [editRewardTerms, setEditRewardTerms] = useState("");
  const [editRewardPhotoMode, setEditRewardPhotoMode] = useState("none");
  const [editRewardPhotoFile, setEditRewardPhotoFile] = useState<File | null>(null);
  const [savingRewardEdit, setSavingRewardEdit] = useState(false);
  const [supportSubject, setSupportSubject] = useState("");
  const [supportMessage, setSupportMessage] = useState("");
  const [supportBusy, setSupportBusy] = useState(false);
  const [supportNotice, setSupportNotice] = useState("");
  const [ownerNotifications, setOwnerNotifications] = useState<any[]>([]);
  const [ownerSupportTickets, setOwnerSupportTickets] = useState<any[]>([]);
  const [activeSection, setActiveSection] = useState("overview");
  function selectOwnerSection(section: string) {
    setActiveSection(section);
    window.localStorage.setItem("giftora-owner-active-section", section);
  }
  const [ownerTheme, setOwnerTheme] = useState<"light" | "dark">("light");
  const [ownerPlans, setOwnerPlans] = useState<any[]>([]);
  const [ownerSubscription, setOwnerSubscription] = useState<any>(null);
  const [ownerPaymentRequests, setOwnerPaymentRequests] = useState<any[]>([]);
  const [ownerPaymentSettings, setOwnerPaymentSettings] = useState<any>(null);
  const [selectedPaymentPlan, setSelectedPaymentPlan] = useState("");
  const [paymentReference, setPaymentReference] = useState("");
  const [paymentNote, setPaymentNote] = useState("");
  const [paymentProof, setPaymentProof] = useState<File | null>(null);
  const [paymentBusy, setPaymentBusy] = useState(false);
  const [paymentMessage, setPaymentMessage] = useState("");


  
  async function downloadBusinessQrPoster() {
    if (!business || !qrImage) return;
    const canvas = document.createElement("canvas");
    canvas.width = 1000;
    canvas.height = 1400;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Colorful Giftora poster; keep the QR itself pure black on white for easy scanning.
    const bg = ctx.createLinearGradient(0, 0, 1000, 1400);
    bg.addColorStop(0, "#5427B8");
    bg.addColorStop(0.52, "#1769C2");
    bg.addColorStop(1, "#0B9B91");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1000, 1400);

    ctx.fillStyle = "rgba(255,255,255,0.13)";
    ctx.beginPath(); ctx.arc(930, 115, 210, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(65, 1290, 190, 0, Math.PI * 2); ctx.fill();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#FFFFFF";
    let titleSize = 76;
    ctx.font = `bold ${titleSize}px Arial, sans-serif`;
    while (ctx.measureText(business.business_name || "BUSINESS").width > 900 && titleSize > 38) {
      titleSize -= 2;
      ctx.font = `bold ${titleSize}px Arial, sans-serif`;
    }
    ctx.fillText((business.business_name || "BUSINESS").toUpperCase(), 500, 145, 900);
    ctx.font = "bold 43px Arial, sans-serif";
    ctx.fillText("SCAN TO OPEN & JOIN", 500, 235);
    ctx.font = "28px Arial, sans-serif";
    ctx.fillText("Discover rewards with every visit", 500, 292);

    const qr = new Image();
    qr.onload = () => {
      ctx.shadowColor = "rgba(0,0,0,0.20)";
      ctx.shadowBlur = 30;
      ctx.shadowOffsetY = 12;
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.roundRect(105, 355, 790, 790, 38);
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.drawImage(qr, 155, 405, 690, 690);

      ctx.fillStyle = "#FFFFFF";
      ctx.font = "bold 35px Arial, sans-serif";
      ctx.fillText("POWERED BY GIFTORA", 500, 1225);

      const link = document.createElement("a");
      link.href = canvas.toDataURL("image/png");
      link.download = (business.business_name || "business").replace(/[^a-z0-9]+/gi, "-").toLowerCase() + "-giftora-qr-poster.png";
      link.click();
    };
    qr.src = qrImage;
  }

  async function submitSubscriptionPayment() {
    if (!supabase || !business || paymentBusy) return;
    const plan = ownerPlans.find(p => p.id === selectedPaymentPlan);
    if (!plan) { setPaymentMessage("Pehle plan select karein."); return; }
    if (!paymentReference.trim()) { setPaymentMessage("UPI transaction ID / reference number daalein."); return; }
    if (!paymentProof || !["image/png","image/jpeg","image/webp"].includes(paymentProof.type) || paymentProof.size > 3*1024*1024) {
      setPaymentMessage("Payment screenshot/PDF select karein (maximum 3 MB)."); return;
    }
    setPaymentBusy(true); setPaymentMessage("");
    const ext = paymentProof.type === "application/pdf" ? "pdf" : paymentProof.type === "image/png" ? "png" : paymentProof.type === "image/webp" ? "webp" : "jpg";
    const proofPath = business.id + "/" + Date.now() + "-payment-proof." + ext;
    const { error: uploadError } = await supabase.storage.from("subscription-payment-proofs").upload(proofPath,paymentProof,{upsert:false,contentType:paymentProof.type});
    if (uploadError) { setPaymentBusy(false); setPaymentMessage("Proof upload nahi hua: "+uploadError.message); return; }
    const { error } = await supabase.from("giftora_subscription_payment_requests").insert({
      business_id:business.id,plan_id:plan.id,amount_inr:plan.price_inr,duration_days:plan.duration_days,
      payment_method:"upi_manual",transaction_reference:paymentReference.trim(),proof_path:proofPath,owner_note:paymentNote.trim()||null
    });
    setPaymentBusy(false);
    if (error) { await supabase.storage.from("subscription-payment-proofs").remove([proofPath]); setPaymentMessage("Payment request submit nahi hui: "+error.message); return; }
    setPaymentReference(""); setPaymentNote(""); setPaymentProof(null);
    setPaymentMessage("Payment request submit ho gayi. Master Admin verification ke baad subscription activate hoga.");
    const { data: rows } = await supabase.from("giftora_subscription_payment_requests").select("id,amount_inr,status,transaction_reference,created_at,admin_note").eq("business_id",business.id).order("created_at",{ascending:false});
    setOwnerPaymentRequests(rows ?? []);
  }

  async function loadWorkspace(userId: string) {
    if (!supabase) return;
    const { data, error } = await supabase
      .from("businesses")
      .select("id,business_name,address,phone,owner_name,owner_phone,opening_hours,logo_url,instagram_url,google_reviews_url,minimum_bill_amount,account_status")
      .eq("owner_id", userId)
      .maybeSingle();
    if (error) {
      setMessage("Business Profile Load Nahi Hua: " + error.message);
      return;
    }
    if (!data) {
      setNeedsSetup(true);
      setMessage("Aapka Account Login Ho Gaya Hai. Shuru Karne Ke Liye Business Details Add Karein.");
      return;
    }
    if ((data.account_status ?? "active") !== "active") {
      setMessage("Aapka GIFTORA Business Account Filhaal Suspended Hai. Platform Admin Se Sampark Karein.");
      return;
    }
    setBusiness(data);
    const [planResult, subscriptionResult, requestResult, instructionResult] = await Promise.all([
      supabase.from("giftora_subscription_plans").select("id,plan_name,duration_days,price_inr,is_lifetime,business_category").eq("is_active", true).order("price_inr"),
      supabase.from("giftora_business_subscriptions").select("status,starts_at,ends_at,is_lifetime,trial_ends_at").eq("business_id", data.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
      supabase.from("giftora_subscription_payment_requests").select("id,amount_inr,status,transaction_reference,created_at,admin_note").eq("business_id", data.id).order("created_at", { ascending: false }),
      supabase.from("giftora_platform_payment_settings").select("upi_id,payee_name,instructions,upi_qr_url").eq("id", true).maybeSingle()
    ]);
    if (!planResult.error) setOwnerPlans((planResult.data ?? []).filter((p:any)=>!p.is_lifetime));
    if (!subscriptionResult.error) setOwnerSubscription(subscriptionResult.data);
    if (!requestResult.error) setOwnerPaymentRequests(requestResult.data ?? []);
    if (!instructionResult.error) setOwnerPaymentSettings(instructionResult.data);
    setOwnerName(data.owner_name ?? "");
    setOwnerPhone(data.owner_phone ?? "");
    const { data: offerRows, error: offerLoadError } = await supabase.from("business_offers").select("id,offer_name,description,offer_type,start_date,end_date,terms_conditions,is_active,created_at").eq("business_id", data.id).order("created_at", { ascending: false });
    if (!offerLoadError) setOffers((offerRows ?? []) as BusinessOffer[]);
    const [{ data: notificationRows }, { data: supportTicketRows }] = await Promise.all([
      supabase.rpc("giftora_owner_notifications"),
      supabase.rpc("giftora_owner_support_tickets", { p_business_id: data.id })
    ]);
    setOwnerNotifications(notificationRows ?? []);
    setOwnerSupportTickets(supportTicketRows ?? []);
    setInstagramUrl(data.instagram_url ?? "");
    setBusinessAddress(data.address ?? "");
    setBusinessPhone(data.phone ?? "");
    setOpeningHours(data.opening_hours ?? "");
    setGoogleReviewsUrl(data.google_reviews_url ?? "");
    setMinimumBillAmount(String(data.minimum_bill_amount ?? 0));
    const visitUrl = window.location.origin + "/visit/" + data.id;
    try { setQrImage(await QRCode.toDataURL(visitUrl, { width: 280, margin: 2, errorCorrectionLevel: "H" })); } catch { setQrImage(""); }
    setNeedsSetup(false);
    const [customers, visits, redeemed, rewardRows, pendingRows, customerRows, redemptionRows] = await Promise.all([
      supabase.from("customers").select("id", { count: "exact", head: true }).eq("business_id", data.id),
      supabase.from("visits").select("id,customer_id,bill_amount,visit_date", { count: "exact" }).eq("business_id", data.id).order("visit_date", { ascending: true }).order("id", { ascending: true }),
      supabase.from("reward_redemptions").select("id", { count: "exact", head: true }).eq("business_id", data.id),
      supabase.from("rewards").select("id,reward_name,visits_required,description,category,validity_days,start_date,end_date,terms_conditions,photo_mode,photo_url,active").eq("business_id", data.id).order("visits_required", { ascending: true }),
      supabase.from("pending_visits").select("id,customer_name,customer_phone,created_at").eq("business_id", data.id).eq("status", "pending").order("created_at", { ascending: true }),
      supabase.from("customers").select("id,name,phone").eq("business_id", data.id).order("created_at", { ascending: true }),
      supabase.from("reward_redemptions").select("customer_id,reward_id,visits_at_redemption").eq("business_id", data.id).order("visits_at_redemption", { ascending: true })
    ]);
    setStats({
      customers: customers.count ?? 0,
      visits: visits.count ?? 0,
      redeemed: redeemed.count ?? 0,
      sales: (visits.data ?? []).reduce((sum: number, row: { bill_amount: number | null }) => sum + Number(row.bill_amount ?? 0), 0)
    });
    const countErrors = [
      customers.error ? "Customers: " + customers.error.message : "",
      visits.error ? "Visits: " + visits.error.message : "",
      redeemed.error ? "Rewards Redeemed: " + redeemed.error.message : ""
    ].filter(Boolean);
    if (countErrors.length) {
      setMessage("Dashboard Data Access Error — " + countErrors.join(" | "));
    } else if (customers.count === 0 && visits.count === 0) {
      setMessage("Dashboard Ready Hai. Abhi Is Business Ke Liye Koi Approved Visit Record Nahi Mila.");
    }
    if (rewardRows.error) setMessage("Rewards Load Nahi Hue: " + rewardRows.error.message);
    else setRewards((rewardRows.data ?? []) as Reward[]);
    if (!pendingRows.error) setPendingVisits((pendingRows.data ?? []) as PendingVisit[]);
    else setMessage("Visit Requests Load Nahi Hui: " + pendingRows.error.message);
    if (!customerRows.error) {
      const billsByCustomer = new Map<string, CustomerBillEntry[]>();
      (visits.data ?? []).forEach((row: { id: string; customer_id: string; bill_amount: number | null; visit_date: string | null; created_at?: string | null }) => {
        const entries = billsByCustomer.get(row.customer_id) ?? [];
        entries.push({ id: row.id, visit_date: row.visit_date || "Date Not Available", created_at: row.created_at || row.visit_date || "", bill_amount: Number(row.bill_amount ?? 0) });
        billsByCustomer.set(row.customer_id, entries);
      });
      setCustomersList((customerRows.data ?? []).map((customer: { id: string; name: string; phone: string }) => {
        const billHistory = billsByCustomer.get(customer.id) ?? [];
        const activeReward = (rewardRows.data ?? []).find((reward: Reward) => reward.active);
        const required = Math.max(1, Number(activeReward?.visits_required || 6));
        const customerRedemptions = (redemptionRows.data ?? []).filter((row: { customer_id: string }) => row.customer_id === customer.id);
        const billCycles = buildCustomerBillCycles(billHistory, customerRedemptions, (rewardRows.data ?? []) as Reward[], required);
        return { ...customer, billHistory, billCycles, totalBill: billHistory.reduce((sum, item) => sum + item.bill_amount, 0) };
      }));
    }
    const { data: readyRows, error: readyError } = await supabase.rpc("giftora_owner_reward_ready_customers", { p_business_id: data.id });
    if (!readyError) setReadyRewardCustomers((readyRows ?? []) as ReadyRewardCustomer[]);
  }

  useEffect(() => {
    const savedSection = window.localStorage.getItem("giftora-owner-active-section");
    const validSections = ["overview", "customers", "rewards", "profile", "settings", "qr", "support", "billing"];
    if (savedSection && validSections.includes(savedSection)) setActiveSection(savedSection);
    const savedTheme = window.localStorage.getItem("giftora-owner-theme");
    if (savedTheme === "dark" || savedTheme === "light") setOwnerTheme(savedTheme);
  }, []);

  function changeOwnerTheme(nextTheme: "light" | "dark") {
    setOwnerTheme(nextTheme);
    window.localStorage.setItem("giftora-owner-theme", nextTheme);
  }

  useEffect(() => {
    let active = true;
    async function load() {
      if (!supabase) { setMessage("App Connection Setup Nahi Hai."); setAuthChecking(false); return; }
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (!active) return;
      if (userError || !user) { window.location.replace("/login"); return; }
      const { data: roleData } = await supabase.from("user_roles").select("role").eq("user_id", user.id).maybeSingle();
      if (!active) return;
      if (roleData?.role === "master_admin") { window.location.replace("/admin"); return; }
      setEmail(user.email ?? "");
      await loadWorkspace(user.id);
      if (active) setAuthChecking(false);
    }
    load();
    return () => { active = false; };
  }, []);

  // Keep incoming customer QR visit requests current without requiring Owner refresh.
  useEffect(() => {
    if (!supabase || !business?.id) return;
    let active = true;
    const refreshPendingVisits = async () => {
      if (!supabase) return;
      const { data: rows, error } = await supabase
        .from("pending_visits")
        .select("id,customer_name,customer_phone,created_at")
        .eq("business_id", business.id)
        .eq("status", "pending")
        .order("created_at", { ascending: true });
      if (!active) return;
      if (error) {
        setMessage("Visit Requests Auto-Refresh Error: " + error.message);
        return;
      }
      setPendingVisits((rows ?? []) as PendingVisit[]);
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") refreshPendingVisits();
    };
    refreshPendingVisits();
    const timer = window.setInterval(refreshPendingVisits, 2000);
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    const channel = supabase
      .channel("owner-pending-visits-" + business.id)
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "pending_visits",
        filter: "business_id=eq." + business.id
      }, refreshPendingVisits)
      .subscribe();
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      void supabase?.removeChannel(channel);
    };
  }, [business?.id]);

  function offerStatus(offer: BusinessOffer) {
    if (!offer.is_active) return "Paused";
    const today = new Date().toLocaleDateString("en-CA");
    if (offer.end_date < today) return "Expired";
    if (offer.start_date > today) return "Scheduled";
    return "Active";
  }

  function resetOfferForm() {
    const today = new Date().toLocaleDateString("en-CA");
    setOfferName(""); setOfferDescription(""); setOfferType("Special Offer");
    setOfferStartDate(today); setOfferEndDate(today); setOfferTerms(""); setEditingOfferId("");
  }

  function startOfferEdit(offer: BusinessOffer) {
    setEditingOfferId(offer.id); setOfferName(offer.offer_name);
    setOfferDescription(offer.description ?? ""); setOfferType(offer.offer_type);
    setOfferStartDate(offer.start_date); setOfferEndDate(offer.end_date);
    setOfferTerms(offer.terms_conditions ?? "");
  }

  async function saveOffer(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !business || savingOffer) return;
    if (offerName.trim().length < 2 || !offerStartDate || !offerEndDate || offerEndDate < offerStartDate) {
      setMessage("Offer Ka Naam Aur Sahi Start/End Date Dalein."); return;
    }
    setSavingOffer(true);
    const payload = { offer_name: offerName.trim(), description: offerDescription.trim() || null, offer_type: offerType, start_date: offerStartDate, end_date: offerEndDate, terms_conditions: offerTerms.trim() || null };
    const result = editingOfferId
      ? await supabase.from("business_offers").update(payload).eq("id", editingOfferId).eq("business_id", business.id).select("id,offer_name,description,offer_type,start_date,end_date,terms_conditions,is_active,created_at").single()
      : await supabase.from("business_offers").insert({ ...payload, business_id: business.id, is_active: true }).select("id,offer_name,description,offer_type,start_date,end_date,terms_conditions,is_active,created_at").single();
    setSavingOffer(false);
    if (result.error) { setMessage("Offer Save Nahi Hua: " + result.error.message); return; }
    setOffers(rows => editingOfferId ? rows.map(row => row.id === editingOfferId ? result.data as BusinessOffer : row) : [result.data as BusinessOffer, ...rows]);
    resetOfferForm();
    setShowOfferEditor(false);
    setMessage(editingOfferId ? "Offer Update Ho Gaya." : "Offer Successfully Create Ho Gaya.");
  }

  async function toggleOffer(offer: BusinessOffer) {
    if (!supabase || !business) return;
    const { error } = await supabase.from("business_offers").update({ is_active: !offer.is_active }).eq("id", offer.id).eq("business_id", business.id);
    if (error) { setMessage("Offer Status Update Nahi Hua: " + error.message); return; }
    setOffers(rows => rows.map(row => row.id === offer.id ? { ...row, is_active: !offer.is_active } : row));
    setMessage("Offer Status Update Ho Gaya.");
  }

  async function deleteOffer(offer: BusinessOffer) {
    if (!supabase || !business) return;
    if (!window.confirm("Are You Sure?")) return;
    const { error } = await supabase.from("business_offers").delete().eq("id", offer.id).eq("business_id", business.id);
    if (error) { setMessage("Offer Delete Nahi Hua: " + error.message); return; }
    setOffers(rows => rows.filter(row => row.id !== offer.id));
    if (editingOfferId === offer.id) resetOfferForm();
    setMessage("Offer Delete Ho Gaya.");
  }

  async function submitSupportTicket(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !business || supportBusy) return;
    setSupportBusy(true);
    const { error } = await supabase.rpc("giftora_owner_create_support_ticket", {
      p_business_id: business.id,
      p_subject: supportSubject,
      p_message: supportMessage
    });
    setSupportBusy(false);
    if (error) { setSupportNotice("Request Send Nahi Hui: " + error.message); return; }
    setSupportNotice("Aapki Support Request GIFTORA Ko Bhej Di Gayi Hai.");
    setSupportSubject("");
    setSupportMessage("");
    const { data: ticketRows } = await supabase.rpc("giftora_owner_support_tickets", { p_business_id: business.id });
    setOwnerSupportTickets(ticketRows ?? []);
  }

  async function replyToSupportTicket(ticketId: string, reply: string) {
    if (!supabase || !business || reply.trim().length < 2) return;
    setSupportBusy(true);
    const { error } = await supabase.rpc("giftora_owner_reply_support_ticket", { p_ticket_id: ticketId, p_reply: reply.trim() });
    setSupportBusy(false);
    if (error) { setSupportNotice("Reply Send Nahi Hua: " + error.message); return; }
    setSupportNotice("Aapka Reply GIFTORA Ko Bhej Diya Gaya Hai.");
    const { data: ticketRows } = await supabase.rpc("giftora_owner_support_tickets", { p_business_id: business.id });
    setOwnerSupportTickets(ticketRows ?? []);
  }

  async function markOwnerNotificationRead(notificationId: string) {
    if (!supabase) return;
    const { error } = await supabase.rpc("giftora_owner_mark_notification_read", { p_notification_id: notificationId });
    if (error) { setSupportNotice("Notification Update Nahi Hua: " + error.message); return; }
    setOwnerNotifications(rows => rows.map(row => row.notification_id === notificationId ? { ...row, read_at: new Date().toISOString() } : row));
  }

  async function uploadRewardPhoto(file: File) {
    if (!supabase || !business) throw new Error("Business Login Required.");
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) throw new Error("Photo PNG, JPG Ya WEBP Ho Aur 5 MB Se Kam Ho.");
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("Kripya Dobara Login Karein.");
    const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
    const path = user.id + "/" + business.id + "/reward-" + Date.now() + "." + ext;
    const { error } = await supabase.storage.from("reward-photos").upload(path, file, { upsert: true, contentType: file.type });
    if (error) throw error;
    return supabase.storage.from("reward-photos").getPublicUrl(path).data.publicUrl;
  }

  async function addReward(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !business) return;
    const required = Number(visitsRequired);
    const validity = Number(rewardValidityDays);
    if (!rewardName.trim() || !Number.isInteger(required) || required < 1 || required > 100 || !Number.isInteger(validity) || validity < 1 || validity > 100 || !rewardStartDate || !rewardEndDate || rewardEndDate < rewardStartDate) {
      setMessage("Reward Name Aur 1 Se 100 Tak Visits Ki Sankhya Dalein.");
      return;
    }
    setSavingReward(true);
    let photoUrl: string | null = null;
    try {
      if (rewardPhotoMode === "upload") {
        if (!rewardPhotoFile) throw new Error("Real Photo Upload Karein.");
        photoUrl = await uploadRewardPhoto(rewardPhotoFile);
      }
    } catch (photoError: any) {
      setSavingReward(false); setMessage("Photo Upload Nahi Hua: " + (photoError.message || "Error")); return;
    }
    const { data, error } = await supabase.from("rewards").insert({
      business_id: business.id,
      reward_name: rewardName.trim(),
      visits_required: required,
      description: rewardDescription.trim() || null,
      category: rewardCategory,
      validity_days: validity,
      start_date: rewardStartDate,
      end_date: rewardEndDate,
      terms_conditions: rewardTerms.trim() || null,
      photo_mode: rewardPhotoMode,
      photo_url: photoUrl,
      active: true
    }).select("id,reward_name,visits_required,description,category,validity_days,start_date,end_date,terms_conditions,photo_mode,photo_url,active").single();
    setSavingReward(false);
    if (error) { setMessage("Reward Save Nahi Hua: " + error.message); return; }
    setRewards((current) => [...current, data as Reward].sort((a, b) => a.visits_required - b.visits_required));
    setRewardName("");
    setVisitsRequired("6");
    setRewardDescription("");
    setRewardCategory("Food");
    setRewardValidityDays("15");
    setRewardStartDate(todayDate()); setRewardEndDate(todayDate());
    setRewardTerms("");
    setRewardPhotoMode("none");
    setRewardPhotoFile(null);
    setMessage("Reward Successfully Save Ho Gaya.");
  }

  async function toggleReward(reward: Reward) {
    if (!supabase || !business) return;
    const { error } = await supabase.from("rewards").update({ active: !reward.active }).eq("id", reward.id).eq("business_id", business.id);
    if (error) { setMessage("Reward Update Nahi Hua: " + error.message); return; }
    setRewards((current) => current.map((item) => item.id === reward.id ? { ...item, active: !item.active } : item));
    setMessage("Reward Status Update Ho Gaya Hai.");
  }


  async function deleteReward(reward: Reward) {
    if (!supabase || !business) return;
    if (!window.confirm("Are You Sure?")) return;
    const { error } = await supabase.from("rewards").delete().eq("id", reward.id).eq("business_id", business.id);
    if (error) { setMessage("Reward Delete Nahi Hua: " + error.message); return; }
    setRewards(current => current.filter(item => item.id !== reward.id));
    if (editingRewardId === reward.id) cancelRewardEdit();
    setMessage("Reward Delete Ho Gaya.");
  }

  function startRewardEdit(reward: Reward) {
    setEditingRewardId(reward.id);
    setEditRewardName(reward.reward_name);
    setEditVisitsRequired(String(reward.visits_required));
    setEditRewardDescription(reward.description ?? "");
    setEditRewardCategory(reward.category || "Other");
    setEditRewardValidityDays(String(reward.validity_days || 15));
    setEditRewardStartDate(reward.start_date || todayDate()); setEditRewardEndDate(reward.end_date || todayDate());
    setEditRewardTerms(reward.terms_conditions ?? "");
    setEditRewardPhotoMode(reward.photo_mode || "none");
    setEditRewardPhotoFile(null);
  }

  function cancelRewardEdit() {
    setEditingRewardId("");
    setEditRewardName("");
    setEditVisitsRequired("6");
    setEditRewardDescription("");
    setEditRewardCategory("Food");
    setEditRewardValidityDays("15");
    setEditRewardStartDate(todayDate()); setEditRewardEndDate(todayDate());
    setEditRewardTerms("");
    setEditRewardPhotoMode("none");
    setEditRewardPhotoFile(null);
  }

  async function saveRewardEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !business || !editingRewardId) return;
    const required = Number(editVisitsRequired);
    const validity = Number(editRewardValidityDays);
    if (!editRewardName.trim() || !Number.isInteger(required) || required < 1 || required > 100 || !Number.isInteger(validity) || validity < 1 || validity > 100 || !editRewardStartDate || !editRewardEndDate || editRewardEndDate < editRewardStartDate) {
      setMessage("Reward Name Aur 1 Se 100 Tak Visits Ki Sankhya Dalein.");
      return;
    }
    setSavingRewardEdit(true);
    let photoUrl: string | null = null;
    try {
      if (editRewardPhotoMode === "upload") {
        photoUrl = editRewardPhotoFile ? await uploadRewardPhoto(editRewardPhotoFile) : (rewards.find(item => item.id === editingRewardId)?.photo_url ?? null);
        if (!photoUrl) throw new Error("Real Photo Upload Karein.");
      }
    } catch (photoError: any) {
      setSavingRewardEdit(false); setMessage("Photo Update Nahi Hua: " + (photoError.message || "Error")); return;
    }
    const { data, error } = await supabase.from("rewards")
      .update({
        reward_name: editRewardName.trim(),
        visits_required: required,
        description: editRewardDescription.trim() || null,
        category: editRewardCategory,
        validity_days: validity,
        start_date: editRewardStartDate,
        end_date: editRewardEndDate,
        terms_conditions: editRewardTerms.trim() || null,
        photo_mode: editRewardPhotoMode,
        photo_url: editRewardPhotoMode === "upload" ? photoUrl : null
      })
      .eq("id", editingRewardId)
      .eq("business_id", business.id)
      .select("id,reward_name,visits_required,description,category,validity_days,start_date,end_date,terms_conditions,photo_mode,photo_url,active")
      .single();
    setSavingRewardEdit(false);
    if (error) { setMessage("Reward Edit Nahi Hua: " + error.message); return; }
    setRewards(current => current.map(item => item.id === editingRewardId ? data as Reward : item).sort((a,b) => a.visits_required - b.visits_required));
    cancelRewardEdit();
    setMessage("Reward Successfully Update Ho Gaya. Customer Page Par Nayi Settings Agli Login/Refresh Par Dikhegi.");
  }

  async function uploadLogo(selectedFile: File = logoFile as File) {
    if (!supabase || !business || !selectedFile) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(selectedFile.type) || selectedFile.size > 2 * 1024 * 1024) {
      setMessage("Logo PNG, JPG Ya WEBP Format Mein Ho Aur Size 2 MB Se Kam Ho.");
      return;
    }
    setSavingLogo(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setSavingLogo(false); setMessage("Kripya Dobara Login Karein."); return; }
    const ext = selectedFile.name.split(".").pop()?.toLowerCase() || "png";
    const path = user.id + "/" + business.id + "/logo-" + Date.now() + "." + ext;
    const { error: uploadError } = await supabase.storage.from("business-logos").upload(path, selectedFile, { upsert: true, contentType: selectedFile.type });
    if (uploadError) { setSavingLogo(false); setMessage("Logo Upload Karne Ke Liye Storage Setup Zaroori Hai: " + uploadError.message); return; }
    const { data: publicUrl } = supabase.storage.from("business-logos").getPublicUrl(path);
    const { error: saveError } = await supabase.from("businesses").update({ logo_url: publicUrl.publicUrl }).eq("id", business.id);
    setSavingLogo(false);
    if (saveError) { setMessage("Logo Upload Ho Gaya, Lekin Save Nahi Hua: " + saveError.message); return; }
    setBusiness({ ...business, logo_url: publicUrl.publicUrl });
    setLogoFile(null);
    setMessage("Business Logo Successfully Update Ho Gaya.");
  }


  async function saveOwnerSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !business || savingSettings) return;
    setSavingSettings(true);
    const updates = {
      owner_name: ownerName.trim() || null,
      owner_phone: ownerPhone.trim() || null
    };
    const { error } = await supabase.from("businesses").update(updates).eq("id", business.id).eq("owner_id", (await supabase.auth.getUser()).data.user?.id);
    setSavingSettings(false);
    if (error) { setMessage("Settings Save Nahi Hui: " + error.message); return; }
    setBusiness({ ...business, ...updates });
    setMessage("Settings Successfully Update Ho Gayi.");
  }

  async function saveBusinessProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !business) return;
    const validUrl = (value: string) => !value.trim() || /^https:\/\//i.test(value.trim());
    if (!validUrl(instagramUrl) || !validUrl(googleReviewsUrl)) {
      setMessage("Instagram Aur Google Reviews Ke Liye Valid https:// Link Dalein.");
      return;
    }
    setSavingBusinessLinks(true);
    const amount = Number(minimumBillAmount);
    if (!Number.isFinite(amount) || amount < 0 || amount > 10000000) {
      setSavingBusinessLinks(false);
      setMessage("Minimum Bill Amount Sahi Dalein. Zero Ka Matlab Koi Minimum Nahi.");
      return;
    }
    const updates = {
      address: businessAddress.trim() || null,
      phone: businessPhone.trim() || null,
      opening_hours: openingHours.trim() || null,
      instagram_url: instagramUrl.trim() || null,
      google_reviews_url: googleReviewsUrl.trim() || null,
      minimum_bill_amount: amount
    };
    const { error } = await supabase.from("businesses").update(updates).eq("id", business.id);
    setSavingBusinessLinks(false);
    if (error) { setMessage("Business Profile Save Nahi Hua: " + error.message); return; }
    setBusiness({ ...business, ...updates });
    setEditingBusinessProfile(false);
    setMessage("Business Profile Successfully Update Ho Gaya.");
  }

  async function processVisit(visitId: string, approve: boolean) {
    if (!supabase || !business) return;
    let billAmount: number | null = null;
    if (approve) {
      const entered = window.prompt("Is Visit Ka Bill Amount ₹ Mein Dalein. Amount Nahi Dalenge To ₹0 Save Hoga. Minimum Bill: ₹" + Number(business.minimum_bill_amount || 0).toFixed(2));
      if (entered === null) return;
      billAmount = entered.trim() === "" ? 0 : Number(entered);
      if (!Number.isFinite(billAmount) || billAmount < 0) { setMessage("Valid Bill Amount Dalein."); return; }
      if (billAmount > 0 && billAmount < Number(business.minimum_bill_amount || 0)) {
        setMessage("Bill Minimum ₹" + Number(business.minimum_bill_amount).toFixed(2) + " Hona Chahiye.");
        return;
      }
    }
    setProcessingVisit(visitId);
    const { error } = await supabase.rpc("giftora_process_pending_visit", { p_pending_id: visitId, p_approve: approve, p_bill_amount: billAmount });
    if (error) {
      setProcessingVisit("");
      setMessage("Visit Update Nahi Hui: " + error.message + ". Kya Supabase Migration 004 Run Hui Hai?");
      return;
    }
    setPendingVisits(current => current.filter(item => item.id !== visitId));
    if (approve) {
      const [customerCount, visitCount, customerRows, redemptionRows] = await Promise.all([
        supabase.from("customers").select("id", { count: "exact", head: true }).eq("business_id", business.id),
        supabase.from("visits").select("id,customer_id,bill_amount,visit_date", { count: "exact" }).eq("business_id", business.id).order("visit_date", { ascending: true }).order("id", { ascending: true }),
        supabase.from("customers").select("id,name,phone").eq("business_id", business.id).order("created_at", { ascending: true }),
        supabase.from("reward_redemptions").select("customer_id,reward_id,visits_at_redemption").eq("business_id", business.id).order("visits_at_redemption", { ascending: true })
      ]);
      setStats(current => ({
        ...current,
        customers: customerCount.count ?? current.customers,
        visits: visitCount.count ?? current.visits,
        sales: (visitCount.data ?? []).reduce((sum: number, row: { bill_amount: number | null }) => sum + Number(row.bill_amount ?? 0), 0)
      }));
      if (!customerRows.error) {
        const billsByCustomer = new Map<string, CustomerBillEntry[]>();
        (visitCount.data ?? []).forEach((row: { id: string; customer_id: string; bill_amount: number | null; visit_date: string | null; created_at?: string | null }) => {
          const entries = billsByCustomer.get(row.customer_id) ?? [];
          entries.push({ id: row.id, visit_date: row.visit_date || "Date Not Available", created_at: row.created_at || row.visit_date || "", bill_amount: Number(row.bill_amount ?? 0) });
          billsByCustomer.set(row.customer_id, entries);
        });
        setCustomersList((customerRows.data ?? []).map((customer: { id: string; name: string; phone: string }) => {
          const billHistory = billsByCustomer.get(customer.id) ?? [];
          const activeReward = rewards.find(reward => reward.active);
          const required = Math.max(1, Number(activeReward?.visits_required || 6));
          const customerRedemptions = (redemptionRows.data ?? []).filter((row: { customer_id: string }) => row.customer_id === customer.id);
          const billCycles = buildCustomerBillCycles(billHistory, customerRedemptions, rewards, required);
          return { ...customer, billHistory, billCycles, totalBill: billHistory.reduce((sum, item) => sum + item.bill_amount, 0) };
        }));
      }
    }
    setProcessingVisit("");
    if (approve) {
      const { data: readyRows, error: readyError } = await supabase.rpc("giftora_owner_reward_ready_customers", { p_business_id: business.id });
      if (!readyError) setReadyRewardCustomers((readyRows ?? []) as ReadyRewardCustomer[]);
    }
    setMessage(approve ? "Visit Approve Ho Gayi. Customer Ki Visit Successfully Add Ho Gayi." : "Visit Request Reject Kar Di Gayi.");
  }

  async function setCustomerPin(customer: Customer) {
    if (!supabase) return;
    const pin = window.prompt("Customer Ko 4-Digit Temporary PIN Dein. PIN Customer Ko Private Mein Batayein.");
    if (pin === null) return;
    if (!/^[0-9]{4}$/.test(pin)) { setMessage("PIN Bilkul 4 Digit Ka Hona Chahiye."); return; }
    const { error } = await supabase.rpc("giftora_owner_set_customer_pin", { p_customer_id: customer.id, p_pin: pin });
    if (error) { setMessage("PIN Save Nahi Hua: " + error.message); return; }
    setMessage(customer.name + " Ka Customer PIN Set Ho Gaya. Customer Ko PIN Private Mein De Dein.");
  }

  async function redeemReward(customer: ReadyRewardCustomer) {
    if (!supabase || !business || redeemingReward) return;
    const key = customer.customer_id + ":" + customer.reward_id;
    setRedeemingReward(key);
    const { error } = await supabase.rpc("giftora_redeem_customer_reward", {
      p_customer_id: customer.customer_id,
      p_reward_id: customer.reward_id
    });
    setRedeemingReward("");
    if (error) { setMessage("Reward Redeem Nahi Hua: " + error.message); return; }
    const { data: readyRows, error: readyError } = await supabase.rpc("giftora_owner_reward_ready_customers", { p_business_id: business.id });
    if (!readyError) setReadyRewardCustomers((readyRows ?? []) as ReadyRewardCustomer[]);
    const { count } = await supabase.from("reward_redemptions").select("id", { count: "exact", head: true }).eq("business_id", business.id);
    setStats(current => ({ ...current, redeemed: count ?? current.redeemed }));
    setMessage("Reward Successfully Redeem Ho Gaya. Customer Ke Next Reward Cycle Ki Counting Shuru Ho Gayi.");
  }

  async function logout() {
    await supabase?.auth.signOut();
    window.location.href = "/login";
  }

  if (authChecking) {
    return <main className="shell dashboard-shell" aria-live="polite" />;
  }

  return (
    <main className={ownerTheme === "dark" ? "shell dashboard-shell owner-theme-dark" : "shell dashboard-shell"}>
      <nav className="nav dashboard-nav"><div className="business-brand-wrap"><label className="business-avatar-edit" title="Change Logo" style={{width:44,height:44,minWidth:44,maxWidth:44,flex:"0 0 44px",overflow:"hidden",borderRadius:12,position:"relative",display:"block"}}>{business?.logo_url ? <img src={business.logo_url} alt={business.business_name + " Logo"} style={{display:"block",width:44,height:44,minWidth:44,maxWidth:44,minHeight:44,maxHeight:44,objectFit:"cover",borderRadius:12}} /> : <span className="brand-placeholder" style={{width:44,height:44,minWidth:44,maxWidth:44,borderRadius:12}}>{(business?.business_name || "G").slice(0,1).toUpperCase()}</span>}<span className="avatar-camera">✎</span><input type="file" accept="image/png,image/jpeg,image/webp" aria-label="Change Logo" onChange={e => { const file = e.target.files?.[0]; if (file) uploadLogo(file); e.currentTarget.value = ""; }} /></label><span className="business-brand-text"><strong>{business?.business_name || "GIFTORA"}</strong><small>{business ? "Business Dashboard" : "Loyalty Platform"}</small></span></div><button className="ghost" onClick={logout}>Logout</button></nav>
      <div className="dashhead dashboard-hero">
        <span className="tag">BUSINESS DASHBOARD</span>
        <h1>{business?.business_name ?? "Aapka Business"}</h1>
        <p>{email}</p>
        <p>{message}</p>
        {needsSetup && <Link className="button" href="/business-setup">Add Business Details →</Link>}
        {business && <div style={{ marginTop: 18, padding: "14px 16px", borderRadius: 16, background: "rgba(255,255,255,.14)", border: "1px solid rgba(255,255,255,.25)", maxWidth: 620 }}>
          <small style={{ letterSpacing: 1, fontWeight: 700, opacity: .85 }}>LIVE ACTIVE REWARDS</small>
          {rewards.filter(reward => reward.active).length > 0 ? <div style={{ display: "grid", gap: 8, marginTop: 7 }}>
            {rewards.filter(reward => reward.active).map(reward => <div key={reward.id}>
              <h3 style={{ margin: "2px 0 3px", fontSize: 20 }}>{reward.reward_name}</h3>
              <small>{reward.visits_required} Box • Validity: {reward.validity_days} Days</small>
              {reward.start_date && reward.end_date && <small style={{ display: "block", marginTop: 3 }}>Validity Dates: {reward.start_date} — {reward.end_date}</small>}
            </div>)}
          </div> : <p style={{ margin: "5px 0 0" }}>Abhi Reward Settings Mein Koi Active Reward Nahi Hai.</p>}
        </div>}
      </div>
      {business && <>
        <div className="owner-workspace">
          <aside className="owner-sidebar">
            <div className="owner-sidebar-heading"><span>WORKSPACE</span><strong>Manage Business</strong></div>
            {[
              { id: "overview", icon: "⌂", label: "Dashboard" },
              { id: "customers", icon: "♙", label: "Customers" },
              { id: "rewards", icon: "✧", label: "Reward Settings" },
              { id: "profile", icon: "▣", label: "Business Profile" },
              { id: "settings", icon: "⚙", label: "Settings" },
              { id: "qr", icon: "▦", label: "QR Code" },
              { id: "support", icon: "◉", label: "Support & Updates" },
              { id: "billing", icon: "₹", label: "Plans & Payments" }
            ].map(item => <button key={item.id} type="button" className={activeSection === item.id ? "owner-menu-item active" : "owner-menu-item"} onClick={() => selectOwnerSection(item.id)}><span className="owner-menu-icon">{item.icon}</span><span>{item.label}</span>{item.id === "customers" && pendingVisits.length > 0 && <small className="owner-menu-count">{pendingVisits.length}</small>}</button>)}
            <div className="owner-sidebar-foot"><span className="owner-online-dot"></span>Business Account Active</div>
          </aside>
          <div className="owner-content">
            <div className="owner-section-heading"><div><span className="owner-section-kicker">GIFTORA BUSINESS</span><h2>{({ overview: "Dashboard Overview", customers: "Customer Management", rewards: "Reward Settings", profile: "Business Profile", settings: "Owner Settings", qr: "Your Business QR Code", support: "Support & Notifications", billing: "Plans & Payments" } as Record<string,string>)[activeSection]}</h2><p>{({ overview: "", customers: "Visit Requests, Customer PIN Aur Reward Redemption Manage Karein.", rewards: "Apne Customers Ke Liye Visit-Based Rewards Banayein Aur Manage Karein.", profile: "Business Ki Basic Information Aur Online Details Update Karein.", settings: "Owner Ki Personal Details Aur Dashboard Appearance Manage Karein.", qr: "Customer Is QR Ko Scan Karke Aapke Business Se Connect Honge.", support: "GIFTORA Team Se Help Aur Important Updates Yahan Milega.", billing: "Subscription status, UPI payment aur renewal request yahan manage karein." } as Record<string,string>)[activeSection]}</p></div></div>
            {activeSection === "overview" && <section className="panel dashboard-panel" style={{maxWidth:"none",marginTop:18,border:"1px solid rgba(112,64,189,.28)"}}>
              <div style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap",alignItems:"center"}}>
                <div>
                  <span style={{fontSize:11,fontWeight:800,letterSpacing:".08em",color:"#8b5cf6"}}>GIFTORA SUBSCRIPTION</span>
                  <h2 style={{margin:"5px 0 8px"}}>{ownerSubscription?.status === "trial" ? "Free Trial: 3 Days" : "Your Current Plan"}</h2>
                  <p style={{margin:0,fontSize:13}}>
                    <b>Status:</b> {ownerSubscription?.status || "Trial details loading"}
                    {" · "}<b>Expiry:</b> {ownerSubscription?.is_lifetime ? "Lifetime" : (ownerSubscription?.status === "trial" ? ownerSubscription?.trial_ends_at : ownerSubscription?.ends_at) ? new Date(ownerSubscription.status === "trial" ? ownerSubscription.trial_ends_at : ownerSubscription.ends_at).toLocaleDateString("en-IN") : "Not available"}
                  </p>
                  {ownerSubscription?.status === "trial" && ownerSubscription?.starts_at && <small style={{display:"block",marginTop:5,opacity:.8}}>Trial started: {new Date(ownerSubscription.starts_at).toLocaleDateString("en-IN")}</small>}
                </div>
                <button className="button" type="button" onClick={()=>selectOwnerSection("billing")}>View Plans & Payments</button>
              </div>
              <div style={{marginTop:16}}>
                <b style={{fontSize:13}}>Available Plans</b>
                {ownerPlans.length ? <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(145px,1fr))",gap:10,marginTop:9}}>
                  {ownerPlans.map((p:any)=><article key={p.id} style={{padding:12,border:"1px solid rgba(140,120,170,.28)",borderRadius:12}}>
                    <b style={{display:"block",fontSize:13}}>{p.plan_name}</b>
                    <strong style={{display:"block",fontSize:21,marginTop:4}}>₹{Number(p.price_inr).toLocaleString("en-IN")}</strong>
                    <small style={{opacity:.8}}>{p.is_lifetime ? "Lifetime" : (Number(p.duration_days) === 30 ? "Monthly · 30 Days" : Number(p.duration_days) === 90 ? "3 Months · 90 Days" : Number(p.duration_days)+" Days")}</small>
                  </article>)}
                </div> : <p style={{fontSize:13,marginBottom:0}}>Paid plans abhi available nahi hain.</p>}
              </div>
            </section>}
            {activeSection === "overview" && <section className="stats dashboard-stats">
          <article><span>Total Customers</span><strong>{stats.customers}</strong></article>
          <article><span>Total Visits</span><strong>{stats.visits}</strong></article>
          <article><span>Rewards Redeemed</span><strong>{stats.redeemed}</strong></article>
          <article><span>Total Sales (Private)</span><strong>₹{stats.sales.toFixed(2)}</strong></article>
        </section>}

        {activeSection === "customers" && <>
        <section className="panel dashboard-panel" style={{ maxWidth: "none", marginTop: 20 }}>
          <h2>Customer Visit Requests</h2>
          
          {pendingVisits.length === 0 ? null : <div style={{ display: "grid", gap: 10 }}>
            {pendingVisits.map(visit => <article key={visit.id} style={{ border: "1px solid #ececf2", borderRadius: 12, padding: 14, display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
              <div><b>{visit.customer_name}</b><p style={{ margin: "4px 0" }}>{visit.customer_phone}</p><small>{new Date(visit.created_at).toLocaleString()}</small></div>
              <div style={{ display: "flex", gap: 8 }}><button className="button" type="button" disabled={!!processingVisit} onClick={() => processVisit(visit.id, true)}>{processingVisit === visit.id ? "Please Wait..." : "Approve Visit"}</button><button className="ghost" type="button" disabled={!!processingVisit} onClick={() => processVisit(visit.id, false)}>Reject</button></div>
            </article>)}
          </div>}
        </section>
        <section className="panel" style={{ maxWidth: "none", marginTop: 20 }}>
          <h2>Customer PIN Setup</h2>
          <p>Visit Approve Hone Ke Baad Customer Ka 4-Digit PIN Set Karein.</p>
          {customersList.length === 0 ? (
            <p>Abhi Koi Customer Nahi Hai.</p>
          ) : (
            <>
              <div style={{ position: "relative", maxWidth: 420, marginBottom: 12 }}>
                <span style={{ position: "absolute", left: 13, top: 12, fontSize: 18, color: "#777" }}>⌕</span>
                <input
                  aria-label="Search customers by mobile number or name"
                  value={customerSearch}
                  onChange={e => setCustomerSearch(e.target.value)}
                  placeholder="Search By Mobile Number Or Name..."
                  style={{ width: "100%", padding: "12px 14px 12px 42px", border: "1px solid var(--line)", borderRadius: 12 }}
                />
              </div>
              <div style={{ display: "grid", gap: 10 }}>
                {customersList
                  .filter(customer => (customer.phone + " " + customer.name).toLowerCase().includes(customerSearch.trim().toLowerCase()))
                  .map(customer => (
                    <article key={customer.id} style={{ border: "1px solid var(--line)", borderRadius: 12, padding: 12, display: "grid", gap: 10 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                        <div>
                          <b>{customer.name}</b>
                          <p style={{ margin: "4px 0" }}>{customer.phone}</p>
                        </div>
                        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                          <button className="ghost" type="button" onClick={() => setExpandedCustomerBillId(current => current === customer.id ? null : customer.id)} aria-expanded={expandedCustomerBillId === customer.id}>
                            Total Bill: ₹{customer.totalBill.toFixed(2)} {expandedCustomerBillId === customer.id ? "▲" : "▼"}
                          </button>
                          <button className="button" type="button" onClick={() => setCustomerPin(customer)}>Set / Reset PIN</button>
                        </div>
                      </div>
                      {expandedCustomerBillId === customer.id && (
                        <div className="customer-bill-history" style={{ borderRadius: 10, padding: 12 }}>
                          <b>Customer Bill History</b>
                          {customer.billHistory.length === 0 ? (
                            <p style={{ margin: "8px 0 0" }}>Abhi Koi Approved Bill Record Nahi Hai.</p>
                          ) : (
                            <>
                              {(() => {
                                const currentCycle = customer.billCycles.find(cycle => cycle.current);
                                const newestFirstBills = [...customer.billHistory].reverse();
                                return (
                                  <>
                                    <div style={{ display: "flex", justifyContent: "space-between", marginTop: 8, marginBottom: 10 }}>
                                      <b>Total ({customer.billHistory.length} Visits)</b>
                                      <b>₹{customer.totalBill.toFixed(2)}</b>
                                    </div>
                                    <div style={{ display: "grid", gap: 7, marginTop: 8 }}>
                                      {newestFirstBills.map((bill, index) => (
                                        <Fragment key={customer.id + "-" + bill.id + "-" + index}>
                                          <div className="customer-bill-row" style={{ display: "flex", justifyContent: "space-between", gap: 10, borderBottom: "1px solid #e8defa", paddingBottom: 6 }}>
                                            <span>{Number.isNaN(new Date(bill.visit_date.includes("T") ? bill.visit_date : bill.visit_date + "T00:00:00").getTime()) ? "Date Not Available" : new Date(bill.visit_date.includes("T") ? bill.visit_date : bill.visit_date + "T00:00:00").toLocaleDateString("en-IN")}</span>
                                            <b>₹{bill.bill_amount.toFixed(2)}</b>
                                          </div>
                                          {currentCycle && index + 1 === currentCycle.visits && (
                                            <div className="customer-bill-cycle current" style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center", borderRadius: 8, padding: "8px 10px", marginTop: 8, marginBottom: 8 }}>
                                              <span><b>{currentCycle.label}</b><small style={{ display: "block" }}>{currentCycle.visits}/{currentCycle.required} Visits</small></span>
                                              <b>₹{currentCycle.total.toFixed(2)}</b>
                                            </div>
                                          )}
                                        </Fragment>
                                      ))}
                                    </div>
                                  </>
                                );
                              })()}
                            </>
                          )}
                        </div>
                      )}
                    </article>
                  ))}
              </div>
              {customersList.filter(customer => (customer.phone + " " + customer.name).toLowerCase().includes(customerSearch.trim().toLowerCase())).length === 0 && (
                <p>Koi Customer Match Nahi Hua.</p>
              )}
            </>
          )}
          <h2>Rewards Ready For Redemption</h2>
          
          {readyRewardCustomers.length === 0 ? <p>Abhi Koi Customer Reward Redemption Ke Liye Ready Nahi Hai.</p> : <div style={{ display: "grid", gap: 10 }}>
            {readyRewardCustomers.map(customer => {
              const key = customer.customer_id + ":" + customer.reward_id;
              return <article key={key} style={{ border: "1px solid #ececf2", borderRadius: 12, padding: 14, display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                <div><b>{customer.customer_name}</b><p style={{ margin: "4px 0" }}>{customer.customer_phone}</p><small>{customer.reward_name} • {customer.new_visits}/{customer.visits_required} Visits</small></div>
                <button className="button" type="button" disabled={!!redeemingReward} onClick={() => redeemReward(customer)}>{redeemingReward === key ? "Please Wait..." : "Redeem Reward"}</button>
              </article>;
            })}
          </div>}
        </section>
        </>}

        {activeSection === "rewards" && <section className="panel dashboard-panel" style={{ maxWidth: "none", marginTop: 20 }}>
          <h2>Reward Settings</h2>
          <p>Apne Business Ke Reward Aur Visit Box Ki Settings Yahan Manage Karein.</p>
          <form onSubmit={addReward} style={{ display: "grid", gap: 12, maxWidth: 560, marginTop: 14 }}>
            <label>Reward Name<input value={rewardName} onChange={e => setRewardName(e.target.value)} placeholder="Example: Free Coffee" required /></label>
            <label>Visit Box Option
              <select value={visitsRequired} onChange={e => setVisitsRequired(e.target.value)}>
                <option value="6">6 Box</option>
                <option value="8">8 Box</option>
              </select>
            </label>
            <label>Reward Validity (Days) — 1 Se 100 Din
              <input type="number" min="1" max="100" step="1" value={rewardValidityDays} onChange={e => setRewardValidityDays(e.target.value)} required />
            </label>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 12 }}><label>Reward Start Date<input type="date" value={rewardStartDate} onChange={e => setRewardStartDate(e.target.value)} required /></label><label>Reward End Date<input type="date" min={rewardStartDate} value={rewardEndDate} onChange={e => setRewardEndDate(e.target.value)} required /></label></div>
            <label>Reward Description<input value={rewardDescription} onChange={e => setRewardDescription(e.target.value)} placeholder="Reward Ki Details" /></label>
            <label>Reward Category
              <select value={rewardCategory} onChange={e => setRewardCategory(e.target.value)}><option value="Food">Food</option><option value="Drink">Drink</option><option value="Discount">Discount</option><option value="Other">Other</option></select>
            </label>
            <label>Offer Photo<select value={rewardPhotoMode} onChange={e => { setRewardPhotoMode(e.target.value); setRewardPhotoFile(null); }}><option value="none">No Photo</option><option value="upload">Upload Real Photo</option><option value="giftora">Use Giftora Photo</option></select></label>
            {rewardPhotoMode === "upload" && <label>Upload Real Photo (PNG/JPG/WEBP, Max 5 MB)<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => setRewardPhotoFile(e.target.files?.[0] ?? null)} /></label>}
            <label>Terms &amp; Conditions<textarea value={rewardTerms} onChange={e => setRewardTerms(e.target.value)} placeholder="Reward Ki Shartein (Optional)" rows={3} /></label>
            <button className="button" type="submit" disabled={savingReward}>{savingReward ? "Saving..." : "Add Reward"}</button>
          </form>
          <h3 style={{ marginTop: 24 }}>Your Rewards</h3>
          {rewards.length === 0 ? <p>Abhi Koi Reward Add Nahi Kiya Gaya Hai.</p> : <div style={{ display: "grid", gap: 12 }}>
            {rewards.map(reward => <article key={reward.id} style={{ border: "1px solid var(--line)", borderRadius: 12, padding: 14 }}>
              {editingRewardId === reward.id ? <form onSubmit={saveRewardEdit} style={{ display: "grid", gap: 10 }}>
                <label>Reward Name<input value={editRewardName} onChange={e => setEditRewardName(e.target.value)} required /></label>
                <label>Visit Box Option
                  <select value={editVisitsRequired} onChange={e => setEditVisitsRequired(e.target.value)}>
                    <option value="6">6 Box</option><option value="8">8 Box</option>
                  </select>
                </label>
                <label>Reward Validity (Days) — 1 Se 100 Din
                  <input type="number" min="1" max="100" step="1" value={editRewardValidityDays} onChange={e => setEditRewardValidityDays(e.target.value)} required />
                </label>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 12 }}><label>Reward Start Date<input type="date" value={editRewardStartDate} onChange={e => setEditRewardStartDate(e.target.value)} required /></label><label>Reward End Date<input type="date" min={editRewardStartDate} value={editRewardEndDate} onChange={e => setEditRewardEndDate(e.target.value)} required /></label></div>
                <label>Reward Description<input value={editRewardDescription} onChange={e => setEditRewardDescription(e.target.value)} /></label>
                <label>Reward Category
                  <select value={editRewardCategory} onChange={e => setEditRewardCategory(e.target.value)}><option value="Food">Food</option><option value="Drink">Drink</option><option value="Discount">Discount</option><option value="Other">Other</option>{!["Food","Drink","Discount","Other"].includes(editRewardCategory) && <option value={editRewardCategory}>{editRewardCategory}</option>}</select>
                </label>
                <label>Offer Photo<select value={editRewardPhotoMode} onChange={e => { setEditRewardPhotoMode(e.target.value); setEditRewardPhotoFile(null); }}><option value="none">No Photo</option><option value="upload">Upload Real Photo</option><option value="giftora">Use Giftora Photo</option></select></label>
                {editRewardPhotoMode === "upload" && <label>Upload / Change Real Photo (Max 5 MB)<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => setEditRewardPhotoFile(e.target.files?.[0] ?? null)} />{reward.photo_url && <small>Current Photo Saved Hai. Nayi Photo Select Na Karein To Wahi Rahegi.</small>}</label>}
                <label>Terms &amp; Conditions<textarea value={editRewardTerms} onChange={e => setEditRewardTerms(e.target.value)} rows={3} /></label>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button className="button" type="submit" disabled={savingRewardEdit}>{savingRewardEdit ? "Saving..." : "Save Reward"}</button>
                  <button className="ghost" type="button" onClick={cancelRewardEdit} disabled={savingRewardEdit}>Cancel</button>
                </div>
              </form> : <>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                  <div><b>{reward.reward_name}</b><p style={{ margin: "5px 0" }}>{reward.visits_required} Box • Validity: {reward.validity_days} Days</p><small>{reward.description || reward.category}</small></div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button className="ghost" type="button" onClick={() => startRewardEdit(reward)}>Edit</button>
                    <button className="button" type="button" onClick={() => toggleReward(reward)}>{reward.active ? "Deactivate" : "Activate"}</button>
              <button className="ghost" type="button" onClick={() => deleteReward(reward)}>Delete</button>
                  </div>
                </div>
                <small style={{ display: "block", marginTop: 8 }}>Photo: {reward.photo_mode === "upload" ? "Real Photo" : reward.photo_mode === "giftora" ? "Giftora Photo" : "No Photo"}</small>
                {reward.terms_conditions && <small style={{ display: "block", marginTop: 8 }}>Terms: {reward.terms_conditions}</small>}
                <small style={{ display: "block", marginTop: 6 }}>Status: {reward.active ? "Active" : "Inactive"}</small>
              </>}
            </article>)}
          </div>}
        </section>}

        {activeSection === "billing" && <section className="panel dashboard-panel" style={{maxWidth:"none",marginTop:20}}>
          <h2>Plans & Payments</h2>
          <div style={{border:"1px solid #514765",borderRadius:16,padding:18,background:"rgba(255,255,255,.025)"}}>
          <div style={{padding:"0 0 18px",marginBottom:18,borderBottom:"1px solid rgba(180,165,205,.22)"}}>
            <h3 style={{marginTop:0}}>Current Subscription</h3>
            {ownerSubscription ? <p><b>Status:</b> {ownerSubscription.status} · <b>Valid Until:</b> {ownerSubscription.is_lifetime?"Lifetime":ownerSubscription.ends_at?new Date(ownerSubscription.ends_at).toLocaleDateString():"—"}</p> : <p>Subscription record abhi available nahi hai. Naye business ke liye 3-day trial start hoga.</p>}
          </div>
          <div style={{padding:"0 0 18px",marginBottom:18,borderBottom:"1px solid rgba(180,165,205,.22)"}}>
            <h3 style={{marginTop:0}}>Choose Your Giftora Plan</h3>
            <p style={{margin:"0 0 14px",color:"#766b86",fontSize:13}}>Admin ke set kiye hue plans yahan available hain. Apna plan select karein.</p>
            {ownerPlans.length ? <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:12}}>
              {ownerPlans.map(p=><button key={p.id} type="button" onClick={()=>setSelectedPaymentPlan(p.id)} aria-pressed={selectedPaymentPlan===p.id} style={{textAlign:"left",padding:16,border:selectedPaymentPlan===p.id?"2px solid #7040bd":"1px solid #e5deef",borderRadius:13,background:selectedPaymentPlan===p.id?"#f5efff":"#fff",color:"#281b3d",cursor:"pointer",boxShadow:selectedPaymentPlan===p.id?"0 0 0 3px #7040bd18":"none"}}>
                <span style={{display:"block",fontSize:13,fontWeight:800,marginBottom:8}}>{p.plan_name}</span>
                <strong style={{display:"block",fontSize:26,color:"#6032a0"}}>₹{Number(p.price_inr).toLocaleString("en-IN")}</strong>
                <span style={{display:"block",fontSize:12,color:"#766b86",marginTop:5}}>{p.is_lifetime?"Lifetime Access":p.duration_days+" Days"}</span>
                <span style={{display:"inline-block",marginTop:12,fontSize:11,fontWeight:800,color:selectedPaymentPlan===p.id?"#fff":"#7040bd",background:selectedPaymentPlan===p.id?"#7040bd":"#f1eaff",padding:"7px 10px",borderRadius:8}}>{selectedPaymentPlan===p.id?"Selected ✓":"Select Plan"}</span>
              </button>)}
            </div> : <p style={{color:"#766b86"}}>Abhi koi active paid plan available nahi hai.</p>}
          </div>
          <div style={{padding:"0 0 18px",marginBottom:18,borderBottom:"1px solid rgba(180,165,205,.22)"}}>
            <h3 style={{marginTop:0}}>UPI Payment Details</h3>
            {ownerPaymentSettings?.upi_id ? <><p><b>UPI ID:</b> {ownerPaymentSettings.upi_id}</p><p><b>Payee:</b> {ownerPaymentSettings.payee_name||"GIFTORA"}</p>{ownerPaymentSettings.upi_qr_url&&<img src={ownerPaymentSettings.upi_qr_url} alt="GIFTORA UPI QR" style={{width:210,maxWidth:"100%",display:"block",margin:"12px 0"}} />}<p>{ownerPaymentSettings.instructions}</p></> : <p>Payment instructions abhi Master Admin ne set nahi ki hain.</p>}
          </div>
          <div style={{padding:"0 0 18px",marginBottom:18,borderBottom:"1px solid rgba(180,165,205,.22)"}}>
            <h3 style={{marginTop:0}}>Submit Payment</h3>
            <p style={{fontSize:13,color:"#766b86"}}>Selected Plan: <b>{ownerPlans.find(p=>p.id===selectedPaymentPlan)?.plan_name||"Please select a plan"}</b></p>
            <label style={{display:"grid",gap:6,marginBottom:12}}>UPI Transaction ID / Reference<input value={paymentReference} onChange={e=>setPaymentReference(e.target.value)} placeholder="Enter UPI transaction reference" style={{padding:12,border:"1px solid #ddd",borderRadius:8}} /></label>
            <label style={{display:"grid",gap:6,marginBottom:12}}>Payment Screenshot / PDF<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setPaymentProof(e.target.files?.[0]||null)} /></label>
            <label style={{display:"grid",gap:6,marginBottom:12}}>Note (optional)<textarea value={paymentNote} onChange={e=>setPaymentNote(e.target.value)} style={{padding:12,border:"1px solid #ddd",borderRadius:8}} /></label>
            <button className="button" type="button" disabled={paymentBusy||!ownerPlans.length||!ownerPaymentSettings?.upi_id} onClick={submitSubscriptionPayment}>{paymentBusy?"Submitting…":"I've Paid — Submit For Verification"}</button>
            {paymentMessage&&<p role="status" style={{marginTop:10}}>{paymentMessage}</p>}
            {!ownerPlans.length&&<p>No active paid plans available right now.</p>}
          </div>
          <div style={{padding:"0"}}>
            <h3 style={{marginTop:0}}>Payment History</h3>
            {ownerPaymentRequests.length===0?<p>No payment requests yet.</p>:ownerPaymentRequests.map(r=><article key={r.id} style={{padding:"10px 0",borderBottom:"1px solid #eee"}}><b>₹{Number(r.amount_inr).toLocaleString("en-IN")} · {r.status}</b><small style={{display:"block"}}>{new Date(r.created_at).toLocaleString()} · Ref: {r.transaction_reference}</small>{r.admin_note&&<small>Admin note: {r.admin_note}</small>}</article>)}
          </div>
          </div>
        </section>}
        {activeSection === "settings" && <section className="panel dashboard-panel" style={{ maxWidth: "none", marginTop: 20 }}>
          <h2>⚙️ Owner Settings</h2>
          <p>Yahan sirf owner ki personal details aur dashboard appearance manage karein. Business ki details Business Profile mein milengi.</p>
          <div className="owner-appearance-card">
            <div><h3>Appearance</h3><p>Owner Dashboard ka background apni pasand se chunein.</p></div>
            <div className="owner-theme-options">
              <button type="button" className={ownerTheme === "light" ? "owner-theme-option selected" : "owner-theme-option"} aria-pressed={ownerTheme === "light"} onClick={() => changeOwnerTheme("light")}><span className="owner-theme-swatch light-swatch">☀</span><span><strong>White Mode</strong><small>Light Background</small></span>{ownerTheme === "light" && <b>✓</b>}</button>
              <button type="button" className={ownerTheme === "dark" ? "owner-theme-option selected" : "owner-theme-option"} aria-pressed={ownerTheme === "dark"} onClick={() => changeOwnerTheme("dark")}><span className="owner-theme-swatch dark-swatch">☾</span><span><strong>Black Mode</strong><small>Dark Background</small></span>{ownerTheme === "dark" && <b>✓</b>}</button>
            </div>
          </div>
          <form onSubmit={saveOwnerSettings} style={{ display: "grid", gap: 12, maxWidth: 600, marginTop: 16 }}>
            <p style={{ margin: 0, fontSize: 13 }}>Business logo badalne ke liye dashboard ke upar left side logo par ✎ dabayein.</p>
            <h3 style={{ margin: "12px 0 0" }}>Owner Personal Details</h3>
            <label>Owner Name<input value={ownerName} onChange={e => setOwnerName(e.target.value)} placeholder="Owner ka naam" /></label>
            <label>Personal Mobile Number<input type="tel" value={ownerPhone} onChange={e => setOwnerPhone(e.target.value)} placeholder="Owner ka personal mobile number" /></label>
            <label>Login Email (read only)<input type="email" value={email} readOnly /></label>
            <small>Login email account ki security ke liye yahan se edit nahi hota.</small>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button className="button" type="submit" disabled={savingSettings}>{savingSettings ? "Saving..." : "Save Changes"}</button>
              <button className="ghost" type="button" disabled={savingSettings} onClick={() => {
                setOwnerName(business.owner_name ?? "");
                setOwnerPhone(business.owner_phone ?? "");
              }}>Cancel</button>
            </div>
          </form>
        </section>}

        {activeSection === "profile" && <section className="panel dashboard-panel" style={{ maxWidth: "none", marginTop: 20 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
            <h2 style={{ margin: 0 }}>Business Information</h2>
            {!editingBusinessProfile && <button className="button" type="button" onClick={() => setEditingBusinessProfile(true)}>Edit Profile</button>}
          </div>
          {editingBusinessProfile ? <form onSubmit={saveBusinessProfile} style={{ display: "grid", gap: 12, marginTop: 16, maxWidth: 560 }}>
            <label>Address<input value={businessAddress} onChange={e => setBusinessAddress(e.target.value)} placeholder="Enter Business Address" /></label>
            <label>Mobile Number<input type="tel" value={businessPhone} onChange={e => setBusinessPhone(e.target.value)} placeholder="Enter Mobile Number" /></label>
            <label>Opening Hours<input value={openingHours} onChange={e => setOpeningHours(e.target.value)} placeholder="Example: 10 AM - 10 PM" /></label>
            <label>Instagram Link<input type="url" value={instagramUrl} onChange={e => setInstagramUrl(e.target.value)} placeholder="https://www.instagram.com/yourpage/" /></label>
            <label>Google Reviews Link<input type="url" value={googleReviewsUrl} onChange={e => setGoogleReviewsUrl(e.target.value)} placeholder="https://g.page/r/your-review-link" /></label>
            <label>Minimum Bill Amount (Private) ₹<input type="number" min="0" step="0.01" value={minimumBillAmount} onChange={e => setMinimumBillAmount(e.target.value)} /></label>
            <small>0 Ka Matlab Minimum Bill Ki Koi Limit Nahi.</small>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button className="button" type="submit" disabled={savingBusinessLinks}>{savingBusinessLinks ? "Saving..." : "Save Changes"}</button>
              <button className="ghost" type="button" onClick={() => {
                setBusinessAddress(business.address ?? "");
                setBusinessPhone(business.phone ?? "");
                setOpeningHours(business.opening_hours ?? "");
                setInstagramUrl(business.instagram_url ?? "");
                setGoogleReviewsUrl(business.google_reviews_url ?? "");
                setMinimumBillAmount(String(business.minimum_bill_amount ?? 0));
                setEditingBusinessProfile(false);
              }} disabled={savingBusinessLinks}>Cancel</button>
            </div>
          </form> : <div style={{ display: "grid", gap: 8, marginTop: 14 }}>
            <p style={{ margin: 0 }}><b>Address:</b> {business.address || "Not Added"}</p>
            <p style={{ margin: 0 }}><b>Mobile Number:</b> {business.phone || "Not Added"}</p>
            <p style={{ margin: 0 }}><b>Opening Hours:</b> {business.opening_hours || "Not Added"}</p>
            <p style={{ margin: 0 }}><b>Instagram Link:</b> {business.instagram_url || "Not Added"}</p>
            <p style={{ margin: 0 }}><b>Google Reviews Link:</b> {business.google_reviews_url || "Not Added"}</p>
            <p style={{ margin: 0 }}><b>Minimum Bill Amount (Private):</b> ₹{Number(business.minimum_bill_amount || 0).toFixed(2)}</p>
          </div>}
        </section>}

        {activeSection === "support" && <section className="panel dashboard-panel" style={{ maxWidth: "none", marginTop: 20 }}>
          <div style={{display:"flex",alignItems:"center",gap:12,marginBottom:14}}>
            <div aria-hidden="true" style={{width:46,height:46,borderRadius:14,display:"grid",placeItems:"center",fontSize:25,background:"linear-gradient(135deg,#f1e8ff,#fff4df)",border:"1px solid #e6d8fa"}}>🎧</div>
            <div><h2 style={{margin:"0 0 4px"}}>GIFTORA Support & Notifications</h2><p style={{margin:0,fontSize:13,opacity:.75}}>Help, complaints and important updates for your business.</p></div>
          </div>
          <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(260px,1fr))",gap:18 }}>
            <form onSubmit={submitSupportTicket} style={{display:"grid",gap:10,alignContent:"start"}}>
              <h3 style={{margin:"4px 0"}}>Contact Support</h3>
              <label>Subject<input value={supportSubject} onChange={e=>setSupportSubject(e.target.value)} minLength={4} maxLength={120} required placeholder="What do you need help with?" /></label>
              <label>Message<textarea value={supportMessage} onChange={e=>setSupportMessage(e.target.value)} minLength={10} maxLength={3000} required rows={5} placeholder="Describe your issue..." /></label>
              <button className="button" type="submit" disabled={supportBusy || supportSubject.trim().length<4 || supportMessage.trim().length<10}>{supportBusy ? "Sending..." : "Send Support Request"}</button>
            </form>
            <div>
              {ownerSupportTickets.some((ticket:any) => ticket.admin_reply) && <>
                <h3 style={{margin:"4px 0 12px"}}>💬 Reply From GIFTORA</h3>
                {ownerSupportTickets.filter((ticket:any) => ticket.admin_reply || ticket.owner_reply).map((ticket:any) => <article key={ticket.ticket_id} style={{padding:13,border:"1px solid #e5d8fa",borderRadius:12,marginBottom:10,background:"#f8f4ff"}}>
                  <b style={{fontSize:13}}>{ticket.subject}</b>
                  {ticket.admin_reply && <><p style={{margin:"8px 0 0",fontSize:13,whiteSpace:"pre-wrap"}}>{ticket.admin_reply}</p><small title={ticket.admin_reply_at ? new Date(ticket.admin_reply_at).toLocaleString() : ""} style={{display:"block",marginTop:8,opacity:.65}}>GIFTORA Support · {formatMessageTime(ticket.admin_reply_at)}</small></>}
                  {ticket.owner_reply && <div style={{margin:"10px 0 0",fontSize:13,background:"#fff",padding:9,borderRadius:8}}><p style={{margin:0,whiteSpace:"pre-wrap"}}><b>Your Reply:</b> {ticket.owner_reply}</p><small title={ticket.owner_reply_at ? new Date(ticket.owner_reply_at).toLocaleString() : ""} style={{display:"block",marginTop:7,opacity:.65}}>{formatMessageTime(ticket.owner_reply_at)}</small></div>}
                  <form onSubmit={async(e)=>{e.preventDefault();const f=e.currentTarget;const input=f.elements.namedItem("ownerReply") as HTMLTextAreaElement;await replyToSupportTicket(ticket.ticket_id,input.value);input.value="";}} style={{marginTop:10}}>
                    <textarea name="ownerReply" minLength={2} maxLength={2000} required rows={2} placeholder="Reply To GIFTORA..." style={{width:"100%",padding:10,borderRadius:8,border:"1px solid #ddd"}} />
                    <button className="button" type="submit" disabled={supportBusy} style={{marginTop:7}}>{supportBusy ? "Sending..." : "Send Reply To GIFTORA"}</button>
                  </form>
                </article>)}
              </>}
            </div>
            <div>
              <h3 style={{margin:"4px 0 12px"}}>Notifications From GIFTORA</h3>
              {ownerNotifications.length===0 ? <p>No New Notifications.</p> : ownerNotifications.map((n:any)=><article key={n.notification_id} style={{padding:12,border:"1px solid #e9e4f0",borderRadius:10,marginBottom:9,background:n.read_at ? "transparent" : "rgba(120,75,190,.06)"}}>
                <b>{n.title}</b><p style={{margin:"6px 0",fontSize:13}}>{n.message}</p><small title={new Date(n.created_at).toLocaleString()}>{formatMessageTime(n.created_at)}</small>
                {!n.read_at && <div><button className="ghost" type="button" onClick={()=>markOwnerNotificationRead(n.notification_id)} style={{marginTop:8}}>Mark As Read</button></div>}
              </article>)}
            </div>
          </div>
          {supportNotice && <div role="status" style={{marginTop:14,padding:"12px 14px",borderRadius:12,border:"1px solid #b9e2c5",background:"#effaf2",color:"#216b38",display:"flex",alignItems:"center",gap:10,fontSize:13,fontWeight:600}}><span aria-hidden="true" style={{fontSize:21}}>📨</span><span>{supportNotice}</span><span aria-hidden="true" style={{marginLeft:"auto",fontSize:18}}>✓</span></div>}
        </section>}

        {activeSection === "qr" && <section className="panel dashboard-panel" style={{ maxWidth: "none", marginTop: 20 }}>
          <h2>Your Business QR Code</h2>{qrImage ? <div style={{ display: "grid", justifyItems: "start", gap: 10 }}><img src={qrImage} alt="Business QR code" style={{ width: 240, height: 240, border: "1px solid #ececf2", borderRadius: 12, padding: 8, background: "white" }} /><button className="button" type="button" onClick={downloadBusinessQrPoster}>Download QR Poster</button></div> : <p>QR code tayyar nahi ho paya. Page refresh karke dekhein.</p>}
        </section>}
          </div>
        </div>
      </>}
      {business && <div style={{ display:"flex",alignItems:"center",justifyContent:"center",gap:7,padding:"18px 10px 8px",color:"#8b8297",fontSize:11 }}><img src="/giftora-icon.svg" alt="" style={{width:20,height:20,borderRadius:6}}/>Powered By <b style={{color:"#7040bd",letterSpacing:".4px"}}>GIFTORA</b></div>}
    </main>
  );
}
