import { getIndustryInsights } from "@/actions/dashboard";
import { getTechEventsPageData } from "@/actions/events";
import DashboardView from "./_component/dashboard-view";
import { getUserOnboardingStatus } from "@/actions/user";
import { redirect } from "next/navigation";

export default async function DashboardPage() {
  const { isOnboarded } = await getUserOnboardingStatus();

  // If not onboarded, redirect to onboarding page
  // Skip this check if already on the onboarding page
  if (!isOnboarded) {
    redirect("/onboarding");
  }

  const [insights, techEventsData] = await Promise.all([
    getIndustryInsights(),
    getTechEventsPageData(),
  ]);

  return (
    <div className="container mx-auto">
      <DashboardView
        insights={insights}
        upcomingEvents={techEventsData.events}
        eventSummary={techEventsData.summary}
      />
    </div>
  );
}
