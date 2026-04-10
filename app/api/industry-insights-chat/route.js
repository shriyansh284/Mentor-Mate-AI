import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { db } from "@/lib/prisma";
import {
  createSessionTitle,
  generateStructuredReply,
} from "@/lib/industry-insights-chat";

export const runtime = "nodejs";

export async function POST(request) {
  try {
    const { userId } = await auth();

    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
    const sessionId = typeof body?.sessionId === "string" ? body.sessionId : "";
    const industry = typeof body?.industry === "string" ? body.industry : "";

    if (!prompt) {
      return NextResponse.json(
        { error: "A user question is required." },
        { status: 400 }
      );
    }

    const user = await db.user.findUnique({
      where: { clerkUserId: userId },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }

    let session = null;

    if (sessionId) {
      session = await db.chatSession.findFirst({
        where: {
          id: sessionId,
          userId: user.id,
        },
        include: {
          messages: {
            orderBy: {
              createdAt: "asc",
            },
          },
        },
      });
    }

    if (!session) {
      session = await db.chatSession.create({
        data: {
          userId: user.id,
          industry,
          title: createSessionTitle(prompt),
        },
        include: {
          messages: {
            orderBy: {
              createdAt: "asc",
            },
          },
        },
      });
    } else if (session.messages.length === 0 && session.title === "New Chat") {
      session = await db.chatSession.update({
        where: { id: session.id },
        data: {
          title: createSessionTitle(prompt),
          industry: industry || session.industry,
        },
        include: {
          messages: {
            orderBy: {
              createdAt: "asc",
            },
          },
        },
      });
    } else if (industry && session.industry !== industry) {
      session = await db.chatSession.update({
        where: { id: session.id },
        data: {
          industry,
        },
        include: {
          messages: {
            orderBy: {
              createdAt: "asc",
            },
          },
        },
      });
    }

    const userMessage = await db.chatMessage.create({
      data: {
        sessionId: session.id,
        role: "user",
        content: {
          type: "text",
          text: prompt,
        },
      },
    });

    const fullHistory = [...session.messages, userMessage];
    const result = await generateStructuredReply({
      industry: industry || session.industry,
      messages: fullHistory,
    });

    const assistantMessage = await db.chatMessage.create({
      data: {
        sessionId: session.id,
        role: "assistant",
        content: result.reply,
      },
    });

    await db.chatSession.update({
      where: { id: session.id },
      data: {
        updatedAt: new Date(),
      },
    });

    return NextResponse.json({
      sessionId: session.id,
      title: session.title,
      replyType: result.replyType,
      reply: assistantMessage.content,
    });
  } catch (error) {
    console.error("Industry insights chat error:", error);

    return NextResponse.json(
      { error: "Unable to get a chatbot response right now." },
      { status: 500 }
    );
  }
}
