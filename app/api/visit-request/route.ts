import { createHmac } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    return NextResponse.json(
      { error: "Secure Visit Service Is Not Configured. Please Contact The Business." },
      { status: 503 }
    );
  }

  let body: { businessId?: unknown; customerName?: unknown; customerPhone?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid Request." }, { status: 400 });
  }

  const businessId = typeof body.businessId === "string" ? body.businessId : "";
  const customerName = typeof body.customerName === "string" ? body.customerName.trim() : "";
  const customerPhone = typeof body.customerPhone === "string" ? body.customerPhone.trim() : "";
  const digits = customerPhone.replace(/\D/g, "");

  if (!UUID_RE.test(businessId) || customerName.length < 2 || customerName.length > 80 || digits.length < 10 || digits.length > 15) {
    return NextResponse.json({ error: "Please Enter A Valid Name And Mobile Number." }, { status: 400 });
  }

  // Vercel supplies x-real-ip. Fall back to the first forwarded address for compatible proxies.
  const ip = request.headers.get("x-real-ip")?.trim()
    || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();

  if (!ip || ip.length > 100) {
    return NextResponse.json({ error: "Secure Visit Check Is Temporarily Unavailable." }, { status: 503 });
  }

  // HMAC prevents the database from storing raw IP addresses or reversible plain hashes.
  const ipHash = createHmac("sha256", serviceRoleKey).update(ip).digest("hex");
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });

  const { data: allowed, error: limitError } = await admin.rpc("giftora_check_visit_ip_limit", {
    p_business_id: businessId,
    p_ip_hash: ipHash
  });

  if (limitError) {
    return NextResponse.json({ error: "Visit Protection Check Failed. Please Try Again." }, { status: 503 });
  }

  if (allowed !== true) {
    return NextResponse.json(
      { error: "Is Network Se Bahut Visit Requests Aayi Hain. Kripya 10 Minute Baad Dobara Try Karein." },
      { status: 429 }
    );
  }

  const { data, error } = await admin.rpc("giftora_request_visit", {
    p_business_id: businessId,
    p_customer_name: customerName,
    p_customer_phone: customerPhone
  });

  if (error) {
    const inactive = /Business not found or inactive/i.test(error.message);
    return NextResponse.json(
      { error: inactive ? "Business Nahi Mila Ya Check-in Active Nahi Hai." : "Visit Request Submit Nahi Hui. Please Try Again." },
      { status: inactive ? 404 : 400 }
    );
  }

  return NextResponse.json({ success: true, requestId: data });
}
