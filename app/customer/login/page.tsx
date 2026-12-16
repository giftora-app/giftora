import Link from "next/link";

export default function CustomerLogin() {
  return <main className="auth">
    <section className="panel">
      <span className="tag">GIFTORA CUSTOMER</span>
      <h1>Customer Login</h1>
      <p>Apni Visits Aur Rewards Dekhne Ke Liye Usi Cafe, Restaurant Ya Salon Ka GIFTORA QR Code Scan Karein.</p>
      <p>QR Scan Karke Apna Naam Aur Mobile Number Submit Karein. Staff Visit Approve Karne Ke Baad Aapko 4-Digit PIN De Sakta Hai. Usi Business Ke QR Page Se Customer Login Karein.</p>
      <Link className="button" href="/">GIFTORA Home</Link>
    </section>
  </main>;
}
