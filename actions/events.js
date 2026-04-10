"use server";

import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";

import { db } from "@/lib/prisma";
import {
  ensureTechEventsAreFresh,
  syncUpcomingTechEvents,
  TECH_EVENTS_STALE_AFTER_HOURS,
} from "@/lib/tech-events";

function serializeTechEvent(event) {
  return {
    ...event,
    startDate: event.startDate.toISOString(),
    endDate: event.endDate?.toISOString() || null,
    lastSyncedAt: event.lastSyncedAt.toISOString(),
    createdAt: event.createdAt.toISOString(),
    updatedAt: event.updatedAt.toISOString(),
  };
}

async function requireUser() {
  const { userId } = await auth();
  if (!userId) {
    throw new Error("Unauthorized");
  }
}

function getEmptyEventState() {
  return {
    events: [],
    summary: {
      count: 0,
      sources: 0,
      monthsCovered: 0,
      nextEventDate: null,
      lastSyncedAt: null,
      staleAfterHours: TECH_EVENTS_STALE_AFTER_HOURS,
    },
  };
}

export async function getTechEventsPageData() {
  await requireUser();

  try {
    await ensureTechEventsAreFresh();
  } catch (error) {
    console.error("Unable to auto-refresh tech events:", error);
  }

  let events = [];

  try {
    events = await db.techEvent.findMany({
      where: {
        startDate: {
          gte: new Date(),
        },
      },
      orderBy: {
        startDate: "asc",
      },
      take: 90,
    });
  } catch (error) {
    console.error("Unable to read tech events from the database:", error);
    return getEmptyEventState();
  }

  const uniqueSources = [...new Set(events.map((event) => event.sourceName))];
  const uniqueMonths = [
    ...new Set(events.map((event) => event.startDate.toISOString().slice(0, 7))),
  ];
  const latestSync = events.reduce((latest, event) => {
    if (!latest || event.lastSyncedAt > latest) {
      return event.lastSyncedAt;
    }

    return latest;
  }, null);

  return {
    events: events.map(serializeTechEvent),
    summary: {
      count: events.length,
      sources: uniqueSources.length,
      monthsCovered: uniqueMonths.length,
      nextEventDate: events[0]?.startDate.toISOString() || null,
      lastSyncedAt: latestSync?.toISOString() || null,
      staleAfterHours: TECH_EVENTS_STALE_AFTER_HOURS,
    },
  };
}

export async function getUpcomingTechEventsPreview(limit = 4) {
  await requireUser();

  let events = [];

  try {
    events = await db.techEvent.findMany({
      where: {
        startDate: {
          gte: new Date(),
        },
      },
      orderBy: {
        startDate: "asc",
      },
      take: limit,
    });
  } catch (error) {
    console.error("Unable to read preview tech events from the database:", error);
  }

  return events.map(serializeTechEvent);
}

export async function refreshTechEventsAction() {
  await requireUser();

  try {
    await syncUpcomingTechEvents();
  } catch (error) {
    console.error("Manual tech event sync failed:", error);
  }

  revalidatePath("/dashboard");
}
