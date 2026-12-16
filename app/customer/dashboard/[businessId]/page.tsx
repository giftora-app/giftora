import { redirect } from "next/navigation";

export default function LegacyBusinessCustomerDashboard() {
  redirect("/customer/login");
}
