import { redirect } from "next/navigation";

export default function LegacyCustomerDashboard() {
  redirect("/customer/login");
}
