"use client";
import Link from "next/link";

export default function VisitPage() {
  return (
    <main className="auth">
      <section className="panel">
        <span className="tag">GIFTORA CHECK-IN</span>
        <h1>QR scanned successfully</h1>
        <p>Please show this page to the cafe or restaurant staff to confirm your visit.</p>
        <p>Customer visit confirmation is being connected securely. Your visit will count only after staff approval.</p>
        <Link className="button" href="/">Giftora home</Link>
      </section>
    </main>
  );
}
