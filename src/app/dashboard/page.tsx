import { DashboardClient } from "@/components/dashboard/dashboard-client";
import { getSessions, getBookers, getBookerPriorities } from "@/app/actions";

export default async function DashboardPage() {
  const [initialSessions, extraBookers, priorities] = await Promise.all([getSessions(), getBookers(), getBookerPriorities()]);
  
  // Pass as plain objects
  const serializedSessions = JSON.parse(JSON.stringify(initialSessions));

  return (
    <div className="flex-1 flex flex-col min-h-screen bg-background">
      <main className="p-0">
         <DashboardClient initialSessions={serializedSessions} extraBookers={extraBookers} priorities={priorities} />
      </main>
    </div>
  );
}
