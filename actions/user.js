"use server";

import { db } from "@/lib/prisma";
import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { generateAIInsights } from "./dashboard";

function getFallbackInsights(industry) {
  const normalizedIndustry = industry?.split("-")[0] || "general";

  return {
    salaryRanges: [
      {
        role: `${normalizedIndustry} Specialist`,
        min: 50000,
        max: 90000,
        median: 70000,
        location: "Global",
      },
    ],
    growthRate: 0,
    demandLevel: "Medium",
    topSkills: ["Communication", "Problem Solving", "Adaptability"],
    marketOutlook: "Neutral",
    keyTrends: ["Digital transformation", "Continuous learning"],
    recommendedSkills: ["Industry knowledge", "Collaboration", "Analytics"],
  };
}

export async function updateUser(data) {
  const { userId } = await auth();
  if (!userId) throw new Error("Unauthorized");

  const user = await db.user.findUnique({
    where: { clerkUserId: userId },
  });

  if (!user) throw new Error("User not found");

  try {
    const existingInsight = await db.industryInsight.findUnique({
      where: {
        industry: data.industry,
      },
    });

    let industryInsight = existingInsight;

    if (!industryInsight) {
      try {
        const insights = await generateAIInsights(data.industry);

        industryInsight = await db.industryInsight.upsert({
          where: {
            industry: data.industry,
          },
          update: {
            ...insights,
            nextUpdate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          },
          create: {
            industry: data.industry,
            ...insights,
            nextUpdate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          },
        });
      } catch (insightError) {
        console.error(
          "Error generating industry insights, using fallback data:",
          insightError
        );

        industryInsight = await db.industryInsight.upsert({
          where: {
            industry: data.industry,
          },
          update: {
            ...getFallbackInsights(data.industry),
            nextUpdate: new Date(Date.now() + 24 * 60 * 60 * 1000),
          },
          create: {
            industry: data.industry,
            ...getFallbackInsights(data.industry),
            nextUpdate: new Date(Date.now() + 24 * 60 * 60 * 1000),
          },
        });
      }
    }

    const updatedUser = await db.user.update({
      where: {
        id: user.id,
      },
      data: {
        industry: data.industry,
        experience: data.experience,
        bio: data.bio,
        skills: data.skills ?? [],
      },
    });

    revalidatePath("/");
    return {
      success: true,
      user: updatedUser,
      industryInsight,
    };
  } catch (error) {
    console.error("Error updating user and industry:", error);
    throw new Error("Failed to update profile");
  }
}

export async function getUserOnboardingStatus() {
  const { userId } = await auth();
  if (!userId) throw new Error("Unauthorized");

  const user = await db.user.findUnique({
    where: { clerkUserId: userId },
  });

  if (!user) throw new Error("User not found");

  try {
    const user = await db.user.findUnique({
      where: {
        clerkUserId: userId,
      },
      select: {
        industry: true,
      },
    });

    return {
      isOnboarded: !!user?.industry,
    };
  } catch (error) {
    console.error("Error checking onboarding status:", error);
    throw new Error("Failed to check onboarding status");
  }
}
