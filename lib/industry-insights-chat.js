import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { z } from "zod";

const BASE_SYSTEM_PROMPT = `You are a teacher and learning assistant.
Provide the best resources to learn the skills the user asks about, help them solve their questions, and keep your answers practical, clear, and encouraging.
You may answer only topics related to teaching, learning skills, study plans, educational resources, interview preparation, and resolving learning doubts.
If the user asks about anything outside that scope, reply with exactly: "This is not my topic."`;

export const learningResponseSchema = z.object({
  topic: z.string(),
  overview: z.string(),
  answer: z.string(),
  studyPlan: z.array(z.string()).min(3).max(6),
  youtubeChannels: z
    .array(
      z.object({
        name: z.string(),
        url: z.string(),
        reason: z.string(),
      })
    )
    .min(2)
    .max(5),
  websites: z
    .array(
      z.object({
        name: z.string(),
        url: z.string(),
        reason: z.string(),
      })
    )
    .min(2)
    .max(5),
  courses: z
    .array(
      z.object({
        name: z.string(),
        provider: z.string(),
        url: z.string(),
        reason: z.string(),
      })
    )
    .min(1)
    .max(4),
  practiceIdeas: z.array(z.string()).min(2).max(5),
});

export const buildSystemPrompt = (industry) => {
  if (!industry) {
    return BASE_SYSTEM_PROMPT;
  }

  return `${BASE_SYSTEM_PROMPT}

The user's current industry focus is ${industry}. Prefer resources, examples, and guidance that fit this industry when relevant.`;
};

export const contentToPromptText = (content) => {
  if (!content) {
    return "";
  }

  if (typeof content === "string") {
    return content;
  }

  if (content.type === "text" && typeof content.text === "string") {
    return content.text;
  }

  if (content.type === "structured" && content.data) {
    const { topic, overview, answer, studyPlan, practiceIdeas } = content.data;

    return [
      topic,
      overview,
      answer,
      Array.isArray(studyPlan) ? studyPlan.join("\n") : "",
      Array.isArray(practiceIdeas) ? practiceIdeas.join("\n") : "",
    ]
      .filter(Boolean)
      .join("\n");
  }

  return "";
};

export const buildConversationPrompt = (messages) =>
  messages
    .filter((message) => message?.role && contentToPromptText(message.content))
    .map((message) => {
      const speaker = message.role === "user" ? "User" : "Assistant";
      return `${speaker}: ${contentToPromptText(message.content)}`;
    })
    .join("\n\n");

export const getChatModel = () => {
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;

  if (!apiKey) {
    throw new Error("Missing Gemini API key configuration.");
  }

  return new ChatGoogleGenerativeAI({
    model: "gemini-2.5-flash",
    temperature: 0.3,
    apiKey,
  });
};

export const generateStructuredReply = async ({ industry, messages }) => {
  const chatModel = getChatModel();
  const conversationPrompt = buildConversationPrompt(messages);
  const latestUserMessage = [...messages]
    .reverse()
    .find(
      (message) =>
        message?.role === "user" && contentToPromptText(message.content).trim()
    );

  const latestQuestion = contentToPromptText(latestUserMessage?.content).trim();

  if (!latestQuestion) {
    throw new Error("A user question is required.");
  }

  const scopeCheckPrompt = `${buildSystemPrompt(industry)}

Decide whether the latest user request is within your allowed scope.
Return exactly either "ALLOW" or "This is not my topic."

Conversation:
${conversationPrompt}

Latest user request:
${latestQuestion}`;

  const scopeCheck = await chatModel.invoke(scopeCheckPrompt);
  const scopeText =
    typeof scopeCheck.content === "string" ? scopeCheck.content.trim() : "";

  if (scopeText === "This is not my topic.") {
    return {
      replyType: "text",
      reply: {
        type: "text",
        text: "This is not my topic.",
      },
    };
  }

  const structuredModel = chatModel.withStructuredOutput(learningResponseSchema, {
    method: "jsonSchema",
  });

  const structuredReply = await structuredModel.invoke(
    `${buildSystemPrompt(industry)}

Return a structured learning response for the user's latest question.
Focus on actionable learning guidance.
Prefer well-known, beginner-friendly, and high-quality resources.
Include direct public URLs when possible.

Conversation:
${conversationPrompt}

Latest user request:
${latestQuestion}`
  );

  if (!structuredReply) {
    throw new Error("The model returned an empty response.");
  }

  return {
    replyType: "structured",
    reply: {
      type: "structured",
      data: structuredReply,
    },
  };
};

export const createSessionTitle = (prompt) => {
  const normalized = prompt.replace(/\s+/g, " ").trim();

  if (!normalized) {
    return "New Chat";
  }

  return normalized.length > 60 ? `${normalized.slice(0, 57)}...` : normalized;
};
