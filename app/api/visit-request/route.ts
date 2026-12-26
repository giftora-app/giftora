import { createHmac, createDecipheriv, createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PIN_RE = /^[0-9]{4}$/;
const COOKIE_PREFIX = "giftora_customer_session_";

function unseal(value: string, secret: string): { businessId: string; phone: string; pin: string; exp: number } | null {
  try {
    const raw = Buffer.from(value, "base64url");
    if (raw.length < 29 || raw.length > 2048) return null;
    const key = createHash("sha256").update("giftora-customer-session-v1:").update(secret).digest();
    const decipher = createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    const clear = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
    const parsed = JSON.parse(clear);
    if (!parsed || typeof parsed.businessId !== "string" || typeof parsed.phone !== "string" || typeof parsed.pin !== "string" || typeof parsed.exp !== "number") return null;
    if (!UUID_RE.test(parsed.businessId) || !PIN_RE.test(parsed.pin) || parsed.exp <= Date.now()) return null;
    return parsed;
  } catch { return null; }
}

export async function POST(request: NextRequest) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) return NextResponse.json({ error: "Secure Visit Service Is Not Configured. Please Contact The Business." }, { status: 503 });

  let body: { businessId?: unknown; customerName?: unknown; customerPhone?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid Request." }, { status: 400 }); }
  const businessId = typeof body.businessId === "string" ? body.businessId : "";
  if (!UUID_RE.test(businessId)) return NextResponse.json({ error: "Invalid Business." }, { status: 400 });

  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
  let customerName = typeof body.customerName === "string" ? body.customerName.trim() : "";
  let customerPhone = typeof body.customerPhone === "string" ? body.customerPhone.trim() : "";
  const sessionToken = request.cookies.get(COOKIE_PREFIX + businessId)?.value;
  const session = sessionToken ? unseal(sessionToken, serviceRoleKey) : null;
  const digits = customerPhone.replace(/\D/g, "");
  const normalizedName = (value: string) => value.trim().replace(/\s+/g, " ").toLocaleLowerCase("en");
  if (customerName.length < 2 || customerName.length > 80 || digits.length < 10 || digits.length > 15) {
    return NextResponse.json({ error: "Please Enter Your Registered Name And Mobile Number." }, { status: 400 });
  }

  // Match against business-scoped records on the server; never trust editable browser fields as identity.
  let customers: { name: string; phone: string }[] = [];
  for (let offset = 0; offset < 10000; offset += 1000) {
    const { data: rows, error: customersError } = await admin
      .from("customers")
      .select("name,phone")
      .eq("business_id", businessId)
      .range(offset, offset + 999);
    if (customersError) return NextResponse.json({ error: "Customer Verification Is Temporarily Unavailable." }, { status: 503 });
    customers = customers.concat((rows || []) as { name: string; phone: string }[]);
    if (!rows || rows.length < 1000) break;
    if (offset === 9000) return NextResponse.json({ error: "Customer Verification Is Temporarily Unavailable. Please Contact The Business." }, { status: 503 });
  }
  const matchingCustomer = customers.find((customer) => (customer.phone || "").replace(/\D/g, "") === digits);

  // A registered phone without its original secure device session cannot be treated as a new customer.
  if (session && session.businessId === businessId) {
    if (!matchingCustomer ||
        (session.phone || "").replace(/\D/g, "") !== digits ||
        normalizedName(matchingCustomer.name || "") !== normalizedName(customerName)) {
      return NextResponse.json({ error: "Name Ya Mobile Number Match Nahi Hua, Ya Ye Registered Phone Nahi Hai." }, { status: 401 });
    }
    const { data: portal, error: loginError } = await admin.rpc("giftora_customer_pin_login", {
      p_business_id: businessId, p_phone: session.phone, p_pin: session.pin
    });
    if (loginError || portal?.error || !portal?.business) return NextResponse.json({ error: "Customer Session Expired. Same Phone Par Customer Login Karein." }, { status: 401 });
    const { data: journey, error: journeyError } = await admin.rpc("giftora_customer_journey_status", {
      p_business_id: businessId, p_phone: session.phone, p_pin: session.pin
    });
    if (journeyError) return NextResponse.json({ error: "Customer Journey Check Failed. Please Try Again." }, { status: 503 });
    if (journey?.error) return NextResponse.json({ error: journey.error }, { status: 401 });
    customerPhone = matchingCustomer.phone;
    customerName = matchingCustomer.name;
  } else if (matchingCustomer) {
    return NextResponse.json({ error: "Ye Customer Pehle Se Registered Hai. Apne Registered Phone Par Customer Login Karein." }, { status: 401 });
  }

  const ip = request.headers.get("x-real-ip")?.trim() || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (!ip || ip.length > 100) return NextResponse.json({ error: "Secure Visit Check Is Temporarily Unavailable." }, { status: 503 });
  const ipHash = createHmac("sha256", serviceRoleKey).update(ip).digest("hex");
  const { data: allowed, error: limitError } = await admin.rpc("giftora_check_visit_ip_limit", { p_business_id: businessId, p_ip_hash: ipHash });
  if (limitError) return NextResponse.json({ error: "Visit Protection Check Failed. Please Try Again." }, { status: 503 });
  if (allowed !== true) return NextResponse.json({ error: "Is Network Se Bahut Visit Requests Aayi Hain. Kripya 10 Minute Baad Dobara Try Karein." }, { status: 429 });

  const { data, error } = await admin.rpc("giftora_request_visit", {
    p_business_id: businessId, p_customer_name: customerName, p_customer_phone: customerPhone
  });
  if (error) {
    const inactive = /Business not found or inactive/i.test(error.message);
    return NextResponse.json({ error: inactive ? "Business Nahi Mila Ya Check-in Active Nahi Hai." : "Visit Request Submit Nahi Hui. Please Try Again." }, { status: inactive ? 404 : 400 });
  }
  return NextResponse.json({ success: true, requestId: data });
}
