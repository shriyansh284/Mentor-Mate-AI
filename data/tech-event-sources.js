const currentSeason = new Date().getUTCFullYear();

export const TECH_EVENT_SOURCES = [
  {
    id: "mlh-season",
    name: "Major League Hacking",
    strategy: "mlh-season",
    url: `https://www.mlh.com/seasons/${currentSeason}/events`,
    seasonYear: currentSeason,
    trustSourceTopic: true,
    defaultEventType: "Hackathon",
    defaultMode: "Hybrid",
    defaultTags: ["hackathon", "student"],
  },
  {
    id: "eventbrite-science-and-tech",
    name: "Eventbrite",
    strategy: "json-ld-listing",
    url: "https://www.eventbrite.com/d/online/science-and-tech--events/",
    detailLimit: 12,
    trustSourceTopic: true,
    defaultEventType: "Tech Event",
    defaultMode: "Online",
    defaultTags: ["technology", "community"],
  },
  {
    id: "luma-tech",
    name: "Luma",
    strategy: "json-ld-listing",
    url: "https://luma.com/tech",
    detailLimit: 10,
    trustSourceTopic: true,
    defaultEventType: "Tech Event",
    defaultMode: "Hybrid",
    defaultTags: ["technology", "community"],
  },
];
