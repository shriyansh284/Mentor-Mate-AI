import { TECH_EVENT_SOURCES } from "@/data/tech-event-sources";
import { db } from "@/lib/prisma";

const UPCOMING_WINDOW_DAYS = 180;
export const TECH_EVENTS_STALE_AFTER_HOURS = 18;

const MONTH_MAP = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  sept: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

const MLH_DATE_REGEX =
  /\b(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|SEPT|OCT|NOV|DEC)\s+(\d{1,2})(?:\s*-\s*(?:(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|SEPT|OCT|NOV|DEC)\s+)?(\d{1,2}))?/i;

const TECH_KEYWORDS = [
  "hackathon",
  "buildathon",
  "developer",
  "engineering",
  "software",
  "startup",
  "artificial intelligence",
  "machine learning",
  "ai",
  "cloud",
  "data",
  "product",
  "web3",
  "cybersecurity",
  "robotics",
];

function normalizeWhitespace(value) {
  return `${value ?? ""}`.replace(/\s+/g, " ").trim();
}

function decodeHtmlEntities(value) {
  return `${value ?? ""}`
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ");
}

function stripHtml(value) {
  return normalizeWhitespace(
    decodeHtmlEntities(`${value ?? ""}`.replace(/<[^>]*>/g, " "))
  );
}

function uniqueStrings(values = []) {
  return [...new Set(values.map((value) => normalizeWhitespace(value)).filter(Boolean))];
}

function toAbsoluteUrl(value, baseUrl) {
  if (!value) return null;

  try {
    return new URL(value, baseUrl).toString();
  } catch {
    return null;
  }
}

function slugify(value) {
  return normalizeWhitespace(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function splitKeywords(value) {
  if (!value) return [];
  if (Array.isArray(value)) {
    return value.flatMap(splitKeywords);
  }

  return `${value}`
    .split(/[;,|]/)
    .map((item) => normalizeWhitespace(item))
    .filter(Boolean);
}

function parsePossibleDate(value) {
  if (!value) return null;

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function extractTimezone(value) {
  if (typeof value !== "string") return null;

  const offsetMatch = value.match(/([+-]\d{2}:\d{2}|Z)$/);
  return offsetMatch ? offsetMatch[1] : null;
}

function parseLocationString(value) {
  const label = normalizeWhitespace(value);
  const parts = label
    .split(",")
    .map((part) => normalizeWhitespace(part))
    .filter(Boolean);

  return {
    label: label || null,
    city: parts[0] || null,
    country: parts.at(-1) || null,
  };
}

function extractPostalAddress(address) {
  if (!address) {
    return {
      label: null,
      city: null,
      country: null,
    };
  }

  if (typeof address === "string") {
    return parseLocationString(stripHtml(address));
  }

  const label = uniqueStrings([
    address.streetAddress,
    address.addressLocality,
    address.addressRegion,
    address.postalCode,
    address.addressCountry?.name || address.addressCountry,
  ]).join(", ");

  return {
    label: label || null,
    city: normalizeWhitespace(address.addressLocality) || null,
    country:
      normalizeWhitespace(address.addressCountry?.name || address.addressCountry) ||
      null,
  };
}

function extractLocationDetails(location) {
  if (!location) {
    return {
      label: null,
      city: null,
      country: null,
    };
  }

  if (Array.isArray(location)) {
    for (const candidate of location) {
      const details = extractLocationDetails(candidate);
      if (details.label) {
        return details;
      }
    }
  }

  if (typeof location === "string") {
    return parseLocationString(stripHtml(location));
  }

  const venueName = stripHtml(location.name);
  const address = extractPostalAddress(location.address);
  const label = uniqueStrings([venueName, address.label]).join(" - ");

  return {
    label: label || null,
    city: address.city,
    country: address.country,
  };
}

function inferMode(attendanceMode, locationLabel, fallbackMode = "Online") {
  const attendanceText = normalizeWhitespace(attendanceMode).toLowerCase();
  const locationText = normalizeWhitespace(locationLabel).toLowerCase();

  if (
    attendanceText.includes("online") ||
    locationText.includes("online") ||
    locationText.includes("worldwide") ||
    locationText.includes("virtual") ||
    locationText.includes("everywhere")
  ) {
    return "Online";
  }

  if (attendanceText.includes("mixed") || attendanceText.includes("hybrid")) {
    return "Hybrid";
  }

  if (locationLabel) {
    return "In-Person";
  }

  return fallbackMode;
}

function inferEventType(title, summary, tags, fallbackType) {
  const combinedText = `${title} ${summary} ${tags.join(" ")}`.toLowerCase();

  if (
    combinedText.includes("hackathon") ||
    combinedText.includes("buildathon") ||
    combinedText.includes("sprint")
  ) {
    return "Hackathon";
  }

  if (combinedText.includes("conference") || combinedText.includes("summit")) {
    return "Conference";
  }

  if (combinedText.includes("workshop")) {
    return "Workshop";
  }

  if (combinedText.includes("meetup")) {
    return "Meetup";
  }

  return fallbackType || "Tech Event";
}

function inferTechTags(title, summary) {
  const combinedText = `${title} ${summary}`.toLowerCase();

  return TECH_KEYWORDS.filter((keyword) => combinedText.includes(keyword)).map(
    (keyword) => {
      if (keyword === "artificial intelligence") {
        return "AI";
      }

      return keyword
        .split(" ")
        .map((part) => part[0].toUpperCase() + part.slice(1))
        .join(" ");
    }
  );
}

function isLikelyTechEvent(event, trustSourceTopic) {
  if (trustSourceTopic) {
    return true;
  }

  const combinedText =
    `${event.title} ${event.summary ?? ""} ${event.tags.join(" ")}`.toLowerCase();

  return TECH_KEYWORDS.some((keyword) => combinedText.includes(keyword));
}

function isWithinUpcomingWindow(date) {
  if (!date) return false;

  const now = new Date();
  const maxDate = new Date(now);
  maxDate.setDate(maxDate.getDate() + UPCOMING_WINDOW_DAYS);

  return date >= now && date <= maxDate;
}

function buildEventSlug(title, startDate, locationSeed) {
  return slugify(
    `${title}-${startDate.toISOString().slice(0, 10)}-${locationSeed || "global"}`
  );
}

function normalizeIdentifier(identifier) {
  if (!identifier) return null;

  if (typeof identifier === "string" || typeof identifier === "number") {
    return `${identifier}`;
  }

  if (typeof identifier === "object") {
    return `${identifier.value ?? identifier.id ?? identifier.name ?? ""}` || null;
  }

  return null;
}

function extractOrganizerName(organizer) {
  if (!organizer) return null;
  if (Array.isArray(organizer)) {
    return organizer.map(extractOrganizerName).find(Boolean) || null;
  }
  if (typeof organizer === "string") return stripHtml(organizer);

  return stripHtml(organizer.name || organizer.legalName);
}

function tryParseJson(value) {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function flattenJsonLd(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value.flatMap(flattenJsonLd);
  if (value["@graph"]) return flattenJsonLd(value["@graph"]);
  return [value];
}

function extractJsonLdBlocks(html) {
  const matches = html.matchAll(
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  );

  const blocks = [];

  for (const match of matches) {
    const raw = match[1].trim();
    if (!raw) continue;

    const parsed = tryParseJson(raw) ?? tryParseJson(decodeHtmlEntities(raw));
    if (!parsed) continue;

    blocks.push(...flattenJsonLd(parsed));
  }

  return blocks;
}

function matchesEventType(typeValue) {
  if (!typeValue) return false;

  const values = Array.isArray(typeValue) ? typeValue : [typeValue];
  return values.some((value) => `${value}`.toLowerCase().includes("event"));
}

function collectEventObjects(node, results = []) {
  if (!node || typeof node !== "object") {
    return results;
  }

  if (Array.isArray(node)) {
    node.forEach((value) => collectEventObjects(value, results));
    return results;
  }

  if (matchesEventType(node["@type"])) {
    results.push(node);
  }

  Object.values(node).forEach((value) => collectEventObjects(value, results));
  return results;
}

function collectItemListUrls(blocks, baseUrl) {
  const urls = [];

  for (const block of blocks) {
    const typeValues = Array.isArray(block["@type"]) ? block["@type"] : [block["@type"]];
    const hasListType = typeValues.some((value) =>
      `${value}`.toLowerCase().includes("itemlist")
    );

    if (!hasListType || !Array.isArray(block.itemListElement)) {
      continue;
    }

    for (const item of block.itemListElement) {
      const rawUrl = item?.url || item?.item?.url || item?.item;
      const absoluteUrl = toAbsoluteUrl(rawUrl, baseUrl);
      if (absoluteUrl) {
        urls.push(absoluteUrl);
      }
    }
  }

  return [...new Set(urls)];
}

function normalizeJsonLdEvent(rawEvent, source, baseUrl) {
  const title = stripHtml(rawEvent.name || rawEvent.headline || rawEvent.title);
  const startDate = parsePossibleDate(rawEvent.startDate || rawEvent.startTime);

  if (!title || !startDate) {
    return null;
  }

  const endDate = parsePossibleDate(rawEvent.endDate || rawEvent.endTime);
  const location = extractLocationDetails(rawEvent.location);
  const summary = stripHtml(rawEvent.description);
  const tags = uniqueStrings([
    ...source.defaultTags,
    ...splitKeywords(rawEvent.keywords),
    ...inferTechTags(title, summary),
  ]);

  const eventUrl =
    toAbsoluteUrl(
      rawEvent.url || rawEvent.sameAs || rawEvent.mainEntityOfPage,
      baseUrl
    ) || source.url;

  return {
    slug: buildEventSlug(title, startDate, location.city || location.label || source.id),
    sourceId: source.id,
    sourceName: source.name,
    sourceEventId: normalizeIdentifier(rawEvent.identifier),
    title,
    summary: summary || null,
    eventUrl,
    registrationUrl:
      toAbsoluteUrl(rawEvent.offers?.url || rawEvent.url, baseUrl) || eventUrl,
    organizer: extractOrganizerName(rawEvent.organizer),
    eventType: inferEventType(title, summary, tags, source.defaultEventType),
    mode: inferMode(rawEvent.eventAttendanceMode, location.label, source.defaultMode),
    location: location.label,
    city: location.city,
    country: location.country,
    timezone:
      extractTimezone(rawEvent.startDate) || extractTimezone(rawEvent.endDate),
    tags,
    startDate,
    endDate,
  };
}

function parseMlhDateRange(dateText, year) {
  const match = dateText.match(MLH_DATE_REGEX);
  if (!match) return null;

  const startMonth = MONTH_MAP[match[1].toLowerCase()];
  const startDay = Number(match[2]);
  const endMonth = MONTH_MAP[(match[3] || match[1]).toLowerCase()];
  const endDay = Number(match[4] || match[2]);
  const endYear = endMonth < startMonth ? year + 1 : year;

  return {
    startDate: new Date(Date.UTC(year, startMonth, startDay, 9)),
    endDate: new Date(Date.UTC(endYear, endMonth, endDay, 18)),
  };
}

function formatMlhTags(remainder) {
  const normalized = normalizeWhitespace(remainder).toUpperCase();
  const knownTags = ["DIVERSITY", "HIGH SCHOOL", "BEGINNER FRIENDLY"];

  return knownTags
    .filter((tag) => normalized.includes(tag))
    .map((tag) =>
      tag
        .toLowerCase()
        .split(" ")
        .map((part) => part[0].toUpperCase() + part.slice(1))
        .join(" ")
    );
}

function deriveMlhTitle(prefix, locationText) {
  const prefixWords = prefix.split(/\s+/);
  const locationTokens = new Set(
    normalizeWhitespace(locationText)
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(Boolean)
  );

  let firstTitleIndex = 0;
  while (firstTitleIndex < prefixWords.length) {
    const token = prefixWords[firstTitleIndex]
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");

    if (!token || locationTokens.has(token)) {
      firstTitleIndex += 1;
      continue;
    }

    break;
  }

  const candidate = normalizeWhitespace(prefixWords.slice(firstTitleIndex).join(" "));
  if (candidate) {
    return candidate;
  }

  return normalizeWhitespace(prefix);
}

function normalizeMlhLocation(value, mode) {
  const location = normalizeWhitespace(value);

  if (!location && mode === "Online") {
    return "Online";
  }

  return location || null;
}

function parseMlhAnchor(href, innerHtml, source) {
  const text = stripHtml(innerHtml);
  if (!MLH_DATE_REGEX.test(text) || !/\b(In-Person|Digital|Hybrid)\b/i.test(text)) {
    return null;
  }

  const dateMatch = text.match(MLH_DATE_REGEX);
  if (!dateMatch || typeof dateMatch.index !== "number") {
    return null;
  }

  const beforeDate = normalizeWhitespace(text.slice(0, dateMatch.index));
  const afterDate = normalizeWhitespace(
    text.slice(dateMatch.index + dateMatch[0].length)
  );
  const modeMatch = afterDate.match(/\b(In-Person|Digital|Hybrid)\b/i);

  if (!beforeDate || !modeMatch || typeof modeMatch.index !== "number") {
    return null;
  }

  const parsedDates = parseMlhDateRange(dateMatch[0], source.seasonYear);
  if (!parsedDates) {
    return null;
  }

  const rawLocation = normalizeWhitespace(afterDate.slice(0, modeMatch.index));
  const rawMode = modeMatch[0].toLowerCase() === "digital" ? "Online" : modeMatch[0];
  const location = normalizeMlhLocation(rawLocation, rawMode);
  const remainder = normalizeWhitespace(
    afterDate.slice(modeMatch.index + modeMatch[0].length)
  );
  const title = deriveMlhTitle(beforeDate, location);
  const locationDetails = parseLocationString(location);
  const summary =
    rawMode === "Online"
      ? "Online MLH event sourced from the season schedule."
      : "Upcoming MLH event sourced from the season schedule.";
  const tags = uniqueStrings([
    ...source.defaultTags,
    ...formatMlhTags(remainder),
    ...inferTechTags(title, summary),
  ]);
  const eventUrl = toAbsoluteUrl(href, source.url) || source.url;

  return {
    slug: buildEventSlug(title, parsedDates.startDate, location || source.id),
    sourceId: source.id,
    sourceName: source.name,
    sourceEventId: eventUrl,
    title,
    summary,
    eventUrl,
    registrationUrl: eventUrl,
    organizer: source.name,
    eventType: "Hackathon",
    mode: rawMode,
    location,
    city: locationDetails.city,
    country: locationDetails.country,
    timezone: null,
    tags,
    startDate: parsedDates.startDate,
    endDate: parsedDates.endDate,
  };
}

function dedupeEvents(events) {
  const eventMap = new Map();

  for (const event of events) {
    if (!event) continue;

    const existingEvent = eventMap.get(event.slug);
    if (!existingEvent) {
      eventMap.set(event.slug, event);
      continue;
    }

    if ((event.summary?.length ?? 0) > (existingEvent.summary?.length ?? 0)) {
      eventMap.set(event.slug, event);
    }
  }

  return [...eventMap.values()].sort(
    (left, right) => left.startDate.getTime() - right.startDate.getTime()
  );
}

async function fetchHtml(url) {
  const response = await fetch(url, {
    headers: {
      "User-Agent": "MentorMate/1.0 (+tech events sync)",
      Accept: "text/html,application/xhtml+xml",
    },
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch ${url}: ${response.status}`);
  }

  return response.text();
}

async function fetchJsonLdListingEvents(source) {
  const listingHtml = await fetchHtml(source.url);
  const listingBlocks = extractJsonLdBlocks(listingHtml);

  const directEvents = collectEventObjects(listingBlocks)
    .map((rawEvent) => normalizeJsonLdEvent(rawEvent, source, source.url))
    .filter(Boolean);

  const detailUrls = collectItemListUrls(listingBlocks, source.url)
    .filter((url) => url !== source.url)
    .slice(0, source.detailLimit || 0);

  const detailResponses = await Promise.allSettled(
    detailUrls.map(async (url) => {
      const detailHtml = await fetchHtml(url);
      const detailBlocks = extractJsonLdBlocks(detailHtml);

      return collectEventObjects(detailBlocks)
        .map((rawEvent) => normalizeJsonLdEvent(rawEvent, source, url))
        .filter(Boolean);
    })
  );

  const detailEvents = detailResponses.flatMap((response) =>
    response.status === "fulfilled" ? response.value : []
  );

  return dedupeEvents([...directEvents, ...detailEvents]).filter(
    (event) =>
      isWithinUpcomingWindow(event.startDate) &&
      isLikelyTechEvent(event, source.trustSourceTopic)
  );
}

async function fetchMlhEvents(source) {
  const html = await fetchHtml(source.url);
  const anchorMatches = html.matchAll(
    /<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi
  );
  const events = [];

  for (const match of anchorMatches) {
    const event = parseMlhAnchor(match[1], match[2], source);
    if (!event) continue;
    if (!isWithinUpcomingWindow(event.startDate)) continue;
    events.push(event);
  }

  return dedupeEvents(events);
}

async function fetchSourceEvents(source) {
  switch (source.strategy) {
    case "json-ld-listing":
      return fetchJsonLdListingEvents(source);
    case "mlh-season":
      return fetchMlhEvents(source);
    default:
      return [];
  }
}

export async function syncUpcomingTechEvents() {
  const syncStartedAt = new Date();
  const sourceResults = await Promise.allSettled(
    TECH_EVENT_SOURCES.map(async (source) => {
      const events = await fetchSourceEvents(source);

      return {
        source,
        events,
      };
    })
  );

  const allEvents = [];
  const sources = [];
  const errors = [];

  for (const result of sourceResults) {
    if (result.status === "fulfilled") {
      sources.push({
        sourceId: result.value.source.id,
        sourceName: result.value.source.name,
        count: result.value.events.length,
      });
      allEvents.push(...result.value.events);
      continue;
    }

    errors.push(
      result.reason instanceof Error ? result.reason.message : `${result.reason}`
    );
  }

  const dedupedEvents = dedupeEvents(allEvents);
  const now = new Date();

  for (const event of dedupedEvents) {
    await db.techEvent.upsert({
      where: {
        slug: event.slug,
      },
      update: {
        ...event,
        lastSyncedAt: syncStartedAt,
      },
      create: {
        ...event,
        lastSyncedAt: syncStartedAt,
      },
    });
  }

  await db.techEvent.deleteMany({
    where: {
      startDate: {
        lt: new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000),
      },
    },
  });

  return {
    syncedAt: syncStartedAt,
    totalEvents: dedupedEvents.length,
    sources,
    errors,
  };
}

export async function ensureTechEventsAreFresh() {
  const latestSync = await db.techEvent.findFirst({
    orderBy: {
      lastSyncedAt: "desc",
    },
    select: {
      lastSyncedAt: true,
    },
  });

  const staleBefore = new Date(
    Date.now() - TECH_EVENTS_STALE_AFTER_HOURS * 60 * 60 * 1000
  );

  if (!latestSync || latestSync.lastSyncedAt < staleBefore) {
    return syncUpcomingTechEvents();
  }

  return null;
}
