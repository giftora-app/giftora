import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
const COOKIE_PREFIX = "giftora_customer_session_";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PIN_RE = /^[0-9]{4}$/;

function getAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return { client: createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } }), key };
}
function encryptionKey(secret: string) {
  return createHash("sha256").update("giftora-customer-session-v1:").update(secret).digest();
}
function seal(value: object, secret: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(secret), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url");
}
function unseal(value: string, secret: string): { businessId: string; phone: string; pin: string; exp: number } | null {
  try {
    const raw = Buffer.from(value, "base64url");
    if (raw.length < 29 || raw.length > 2048) return null;
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(secret), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    const clear = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
    const parsed = JSON.parse(clear);
    if (!parsed || typeof parsed.businessId !== "string" || typeof parsed.phone !== "string" || typeof parsed.pin !== "string" || typeof parsed.exp !== "number") return null;
    if (!UUID_RE.test(parsed.businessId) || !PIN_RE.test(parsed.pin) || parsed.exp <= Date.now()) return null;
    return parsed;
  } catch { return null; }
}
function cookieOptions(maxAge: number) {
  return { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict" as const, path: "/", maxAge };
}
function originAllowed(request: NextRequest) {
  const origin = request.headers.get("origin");
  return origin !== null && origin === request.nextUrl.origin;
}
function secureJson(body: unknown, init?: ResponseInit) {
  const response = NextResponse.json(body, init);
  response.headers.set("Cache-Control", "private, no-store, no-cache, max-age=0, must-revalidate");
  response.headers.set("Pragma", "no-cache");
  return response;
}
async function loadPortal(admin: ReturnType<typeof getAdmin> & {}, businessId: string, phone: string, pin: string) {
  const { data: portal, error } = await admin.client.rpc("giftora_customer_pin_login", { p_business_id: businessId, p_phone: phone, p_pin: pin });
  if (error) return { error: "Customer Login Service Abhi Available Nahi Hai.", status: 503 };
  if (portal?.error) return { error: portal.error, status: 401 };
  if (!portal?.business) return { error: "Customer Details Nahi Mile.", status: 401 };
  const { data: journey, error: journeyError } = await admin.client.rpc("giftora_customer_journey_status", { p_business_id: businessId, p_phone: phone, p_pin: pin });
  if (journeyError) return { error: "Journey Details Load Nahi Hue.", status: 503 };
  if (journey?.error) return { error: journey.error, status: 401 };
  return { portal, journey };
}
export async function POST(request: NextRequest) {
  if (!originAllowed(request)) return secureJson({ error: "Invalid Request Origin." }, { status: 403 });
  const admin = getAdmin();
  if (!admin) return secureJson({ error: "Secure Customer Login Is Not Configured." }, { status: 503 });
  let body: any;
  try { body = await request.json(); } catch { return secureJson({ error: "Invalid Request." }, { status: 400 }); }
  const businessId = typeof body?.businessId === "string" ? body.businessId : "";
  const phone = typeof body?.phone === "string" ? body.phone.trim() : "";
  const pin = typeof body?.pin === "string" ? body.pin : "";
  if (!UUID_RE.test(businessId) || !PIN_RE.test(pin) || phone.replace(/\D/g, "").length < 10 || phone.replace(/\D/g, "").length > 15) {
    return secureJson({ error: "Valid Mobile Number Aur 4-Digit PIN Dalein." }, { status: 400 });
  }
  const result = await loadPortal(admin, businessId, phone, pin);
  if ("error" in result) return secureJson({ error: result.error }, { status: result.status });
  const now = Date.now();
  const journeyExpiry = result.journey?.expires_at ? new Date(result.journey.expires_at).getTime() : NaN;
  const sessionExpiry = Number.isFinite(journeyExpiry) ? journeyExpiry : now + 12 * 60 * 60 * 1000;
  if (sessionExpiry <= now) return secureJson({ error: "Offer Expire Ho Gaya Hai. Naye Offer Ke Liye QR Scan Karein." }, { status: 401 });
  const maxAge = Math.max(1, Math.floor((sessionExpiry - now) / 1000));
  const token = seal({ businessId, phone, pin, exp: sessionExpiry }, admin.key);
  const response = secureJson({ data: result.portal, journey: result.journey });
  response.cookies.set(COOKIE_PREFIX + businessId, token, cookieOptions(maxAge));
  return response;
}
export async function GET(request: NextRequest) {
  const businessId = request.nextUrl.searchParams.get("businessId") || "";
  if (!UUID_RE.test(businessId)) return secureJson({ error: "Invalid Business." }, { status: 400 });
  const admin = getAdmin();
  if (!admin) return secureJson({ error: "Secure Customer Login Is Not Configured." }, { status: 503 });
  const token = request.cookies.get(COOKIE_PREFIX + businessId)?.value;
  const session = token ? unseal(token, admin.key) : null;
  if (!session || session.businessId !== businessId) return secureJson({ error: "Session Expired. Dobara Login Karein." }, { status: 401 });
  const result = await loadPortal(admin, businessId, session.phone, session.pin);
  if ("error" in result) {
    const response = secureJson({ error: result.error }, { status: result.status });
    if (result.status === 401) response.cookies.set(COOKIE_PREFIX + businessId, "", cookieOptions(0));
    return response;
  }
  return secureJson({ data: result.portal, journey: result.journey });
}
export async function DELETE(request: NextRequest) {
  if (!originAllowed(request)) return secureJson({ error: "Invalid Request Origin." }, { status: 403 });
  const businessId = request.nextUrl.searchParams.get("businessId") || "";
  if (!UUID_RE.test(businessId)) return secureJson({ error: "Invalid Business." }, { status: 400 });
  const response = secureJson({ success: true });
  response.cookies.set(COOKIE_PREFIX + businessId, "", cookieOptions(0));
  return response;
}
