import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";

import { contentToPromptText } from "@/lib/industry-insights-chat";
import { db } from "@/lib/prisma";

export const runtime = "nodejs";

export async function GET() {
  try {
    const { userId } = await auth();

    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const user = await db.user.findUnique({
      where: { clerkUserId: userId },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }

    const sessions = await db.chatSession.findMany({
      where: { userId: user.id },
      orderBy: { updatedAt: "desc" },
      include: {
        messages: {
          orderBy: { createdAt: "desc" },
          take: 3,
        },
      },
    });

    return NextResponse.json({
      sessions: sessions.map((session) => ({
        id: session.id,
        title: session.title,
        industry: session.industry,
        updatedAt: session.updatedAt,
        preview:
          session.messages
            .map((message) => contentToPromptText(message.content))
            .find(Boolean) || "",
      })),
    });
  } catch (error) {
    console.error("Industry insights sessions error:", error);

    return NextResponse.json(
      { error: "Unable to load chat history right now." },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const { userId } = await auth();

    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const user = await db.user.findUnique({
      where: { clerkUserId: userId },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }

    const body = await request.json();
    const industry = typeof body?.industry === "string" ? body.industry : null;

    const session = await db.chatSession.create({
      data: {
        userId: user.id,
        industry,
      },
    });

    return NextResponse.json({
      session: {
        id: session.id,
        title: session.title,
        industry: session.industry,
        updatedAt: session.updatedAt,
      },
    });
  } catch (error) {
    console.error("Industry insights session create error:", error);

    return NextResponse.json(
      { error: "Unable to create a new chat right now." },
      { status: 500 }
    );
  }
}
