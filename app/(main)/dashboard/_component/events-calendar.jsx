"use client";

import Link from "next/link";
import React from "react";
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  formatDistanceToNow,
  isSameDay,
  isSameMonth,
  parseISO,
  startOfDay,
  startOfMonth,
  startOfToday,
  startOfWeek,
} from "date-fns";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Globe,
  MapPin,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

function parseEvent(event) {
  return {
    ...event,
    startDate: parseISO(event.startDate),
    endDate: event.endDate ? parseISO(event.endDate) : null,
  };
}

function formatDateRange(event) {
  if (!event.endDate || isSameDay(event.startDate, event.endDate)) {
    return format(event.startDate, "EEE, dd MMM yyyy");
  }

  return `${format(event.startDate, "EEE, dd MMM")} - ${format(
    event.endDate,
    "EEE, dd MMM yyyy"
  )}`;
}

function groupEventsByMonth(events) {
  const groups = new Map();

  for (const event of events) {
    const monthKey = format(event.startDate, "yyyy-MM");
    if (!groups.has(monthKey)) {
      groups.set(monthKey, {
        label: format(event.startDate, "MMMM yyyy"),
        events: [],
      });
    }

    groups.get(monthKey).events.push(event);
  }

  return [...groups.values()];
}

function EventCard({ event }) {
  return (
    <Card className="border-border/60 bg-background/70">
      <CardContent className="p-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Badge variant="secondary">{event.sourceName}</Badge>
              <Badge variant="outline">{event.eventType}</Badge>
              <Badge variant="outline">{event.mode}</Badge>
            </div>
            <div className="space-y-2">
              <h3 className="text-xl font-semibold">{event.title}</h3>
              <div className="space-y-2 text-sm text-muted-foreground">
                <div className="flex items-center gap-2">
                  <CalendarDays className="h-4 w-4" />
                  <span>{formatDateRange(event)}</span>
                </div>
                <div className="flex items-center gap-2">
                  <MapPin className="h-4 w-4" />
                  <span>{event.location || event.mode}</span>
                </div>
                {event.organizer ? (
                  <div className="flex items-center gap-2">
                    <Globe className="h-4 w-4" />
                    <span>{event.organizer}</span>
                  </div>
                ) : null}
              </div>
            </div>
            {event.summary ? (
              <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
                {event.summary}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {event.tags.slice(0, 5).map((tag) => (
                <Badge key={`${event.id}-${tag}`} variant="secondary">
                  {tag}
                </Badge>
              ))}
            </div>
          </div>
          <Button variant="outline" asChild>
            <Link
              href={event.registrationUrl || event.eventUrl}
              target="_blank"
              rel="noreferrer"
            >
              Open Event
              <ExternalLink className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export default function EventsCalendar({ events, summary }) {
  const parsedEvents = events.map(parseEvent);
  const firstEventDate = parsedEvents[0]?.startDate || startOfToday();
  const [visibleMonth, setVisibleMonth] = React.useState(() =>
    startOfMonth(firstEventDate)
  );
  const [selectedDay, setSelectedDay] = React.useState(() =>
    startOfDay(firstEventDate)
  );

  React.useEffect(() => {
    if (!parsedEvents.length) {
      setVisibleMonth(startOfMonth(startOfToday()));
      setSelectedDay(startOfDay(startOfToday()));
      return;
    }

    setVisibleMonth(startOfMonth(parsedEvents[0].startDate));
    setSelectedDay(startOfDay(parsedEvents[0].startDate));
  }, [events]);

  const groupedEvents = groupEventsByMonth(parsedEvents);
  const monthDays = eachDayOfInterval({
    start: startOfWeek(startOfMonth(visibleMonth), { weekStartsOn: 1 }),
    end: endOfWeek(endOfMonth(visibleMonth), { weekStartsOn: 1 }),
  });
  const selectedDayEvents = parsedEvents.filter((event) =>
    isSameDay(event.startDate, selectedDay)
  );

  const moveMonth = (direction) => {
    const nextMonth = addMonths(visibleMonth, direction);
    const firstMonthEvent = parsedEvents.find((event) =>
      isSameMonth(event.startDate, nextMonth)
    );

    setVisibleMonth(nextMonth);
    setSelectedDay(startOfDay(firstMonthEvent?.startDate || nextMonth));
  };

  if (!parsedEvents.length) {
    return (
      <Card>
        <CardContent className="flex min-h-[260px] flex-col items-center justify-center gap-3 py-12 text-center">
          <CalendarDays className="h-10 w-10 text-muted-foreground" />
          <div className="space-y-1">
            <h2 className="text-xl font-semibold">No upcoming events yet</h2>
            <p className="text-sm text-muted-foreground">
              Trigger a sync and Mentor Mate will start filling this calendar with
              upcoming public tech events.
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Tabs defaultValue="calendar" className="space-y-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-sm text-muted-foreground">
            Auto-refreshes every {summary.staleAfterHours} hours, with manual sync
            available any time.
          </p>
          {summary.nextEventDate ? (
            <p className="text-sm text-muted-foreground">
              Next event starts{" "}
              {formatDistanceToNow(new Date(summary.nextEventDate), {
                addSuffix: true,
              })}
              .
            </p>
          ) : null}
        </div>
        <TabsList>
          <TabsTrigger value="calendar">Calendar</TabsTrigger>
          <TabsTrigger value="timeline">Timeline</TabsTrigger>
        </TabsList>
      </div>

      <TabsContent value="calendar" className="space-y-4">
        <Card>
          <CardHeader className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <CardTitle>{format(visibleMonth, "MMMM yyyy")}</CardTitle>
              <CardDescription>
                Click a date to inspect events and open registrations.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => moveMonth(-1)}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => moveMonth(1)}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-7 gap-2 text-center text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((label) => (
                <div key={label} className="py-2">
                  {label}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-2">
              {monthDays.map((day) => {
                const dayEvents = parsedEvents.filter((event) =>
                  isSameDay(event.startDate, day)
                );
                const isSelected = isSameDay(day, selectedDay);

                return (
                  <button
                    key={day.toISOString()}
                    type="button"
                    onClick={() => setSelectedDay(startOfDay(day))}
                    className={cn(
                      "min-h-[110px] rounded-xl border p-3 text-left transition-colors",
                      isSameMonth(day, visibleMonth)
                        ? "bg-background/60 hover:bg-muted/50"
                        : "bg-muted/20 text-muted-foreground",
                      isSelected && "border-primary ring-1 ring-primary"
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold">{format(day, "d")}</span>
                      {dayEvents.length ? (
                        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">
                          {dayEvents.length}
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-3 space-y-2">
                      {dayEvents.slice(0, 2).map((event) => (
                        <div
                          key={event.id}
                          className="rounded-md bg-muted/60 px-2 py-1 text-xs"
                        >
                          <p className="font-medium">{event.title}</p>
                          <p className="text-muted-foreground">{event.mode}</p>
                        </div>
                      ))}
                      {dayEvents.length > 2 ? (
                        <p className="text-xs text-muted-foreground">
                          +{dayEvents.length - 2} more
                        </p>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{format(selectedDay, "EEEE, dd MMMM yyyy")}</CardTitle>
            <CardDescription>
              {selectedDayEvents.length
                ? `${selectedDayEvents.length} event${
                    selectedDayEvents.length > 1 ? "s" : ""
                  } on this date`
                : "No events on this date"}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {selectedDayEvents.length ? (
              selectedDayEvents.map((event) => <EventCard key={event.id} event={event} />)
            ) : (
              <div className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
                No synced events land on this day yet. Try another highlighted date
                or switch to the timeline view.
              </div>
            )}
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="timeline" className="space-y-6">
        {groupedEvents.map((group) => (
          <div key={group.label} className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-2xl font-semibold">{group.label}</h2>
              <Badge variant="outline">{group.events.length} events</Badge>
            </div>
            <div className="space-y-4">
              {group.events.map((event) => (
                <EventCard key={event.id} event={event} />
              ))}
            </div>
          </div>
        ))}
      </TabsContent>
    </Tabs>
  );
}
