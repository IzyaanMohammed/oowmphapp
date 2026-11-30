import { getBookers, getBookerPriorities } from "@/app/actions";
import { AdminClient } from "./admin-client";

export default async function AdminPage() {
  const [bookers, priorities] = await Promise.all([getBookers(), getBookerPriorities()]);

  return <AdminClient initialBookers={bookers} initialPriorities={priorities} />;
}
