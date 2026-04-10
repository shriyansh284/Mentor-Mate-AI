"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, MessageSquare, Plus, SendHorizonal } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

const starterMessage = {
  role: "assistant",
  content: {
    type: "text",
    text: "Ask me about skills, study plans, learning resources, interview prep, or doubts related to learning.",
  },
};

const parseApiResponse = async (response) => {
  const rawText = await response.text();

  if (!rawText) {
    return {};
  }

  try {
    return JSON.parse(rawText);
  } catch {
    if (!response.ok) {
      throw new Error("The chatbot server returned an unexpected response.");
    }

    return { reply: rawText };
  }
};

const toDisplayContent = (reply) => {
  if (reply?.type === "structured" || reply?.type === "text") {
    return reply;
  }

  if (typeof reply === "string") {
    return { type: "text", text: reply };
  }

  return {
    type: "text",
    text: "I couldn't read this message.",
  };
};

const isStructuredContent = (content) =>
  content &&
  typeof content === "object" &&
  content.type === "structured" &&
  content.data;

const ResourceList = ({ title, items, extraKey }) => {
  if (!items?.length) {
    return null;
  }

  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {title}
      </p>
      <div className="space-y-2">
        {items.map((item, index) => (
          <div key={`${title}-${index}`} className="rounded-xl border border-border/60 bg-background/60 p-3">
            <a
              href={item.url}
              target="_blank"
              rel="noreferrer"
              className="text-sm font-semibold text-primary underline-offset-4 hover:underline"
            >
              {item.name}
            </a>
            {item.provider ? (
              <p className="mt-1 text-xs text-muted-foreground">{item.provider}</p>
            ) : null}
            <p className="mt-1 text-sm">{item.reason}</p>
            {extraKey && item[extraKey] ? (
              <p className="mt-1 break-all text-xs text-muted-foreground">{item[extraKey]}</p>
            ) : (
              <p className="mt-1 break-all text-xs text-muted-foreground">{item.url}</p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

const MessageBody = ({ content }) => {
  if (isStructuredContent(content)) {
    const data = content.data;

    return (
      <div className="space-y-4">
        <div>
          <p className="text-base font-semibold">{data.topic}</p>
          <p className="mt-1 whitespace-pre-wrap text-sm">{data.overview}</p>
        </div>

        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Answer
          </p>
          <p className="mt-1 whitespace-pre-wrap text-sm">{data.answer}</p>
        </div>

        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Study Plan
          </p>
          <ul className="mt-2 space-y-2 text-sm">
            {data.studyPlan?.map((step, index) => (
              <li key={`plan-${index}`} className="rounded-xl border border-border/60 bg-background/60 px-3 py-2">
                {index + 1}. {step}
              </li>
            ))}
          </ul>
        </div>

        <ResourceList title="YouTube Channels" items={data.youtubeChannels} />
        <ResourceList title="Websites" items={data.websites} />
        <ResourceList title="Courses" items={data.courses} />

        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Practice Ideas
          </p>
          <ul className="mt-2 space-y-2 text-sm">
            {data.practiceIdeas?.map((idea, index) => (
              <li key={`idea-${index}`} className="rounded-xl border border-border/60 bg-background/60 px-3 py-2">
                {idea}
              </li>
            ))}
          </ul>
        </div>
      </div>
    );
  }

  const text = typeof content === "string" ? content : content?.text || "";

  return <p className="whitespace-pre-wrap">{text}</p>;
};

const IndustryInsightsChatbot = ({ industry }) => {
  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isBootstrapping, setIsBootstrapping] = useState(false);
  const [sessions, setSessions] = useState([]);
  const [activeSessionId, setActiveSessionId] = useState(null);
  const [messages, setMessages] = useState([]);
  const messagesEndRef = useRef(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, open, isLoading]);

  const loadSession = async (sessionId) => {
    setIsBootstrapping(true);

    try {
      const response = await fetch(
        `/api/industry-insights-chat/sessions/${sessionId}`
      );
      const data = await parseApiResponse(response);

      if (!response.ok) {
        throw new Error(data?.error || "Unable to load this chat.");
      }

      setActiveSessionId(data.session.id);
      setMessages(
        data.session.messages.map((message) => ({
          id: message.id,
          role: message.role,
          content: toDisplayContent(message.content),
        }))
      );
    } finally {
      setIsBootstrapping(false);
    }
  };

  const createSession = async () => {
    const response = await fetch("/api/industry-insights-chat/sessions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ industry }),
    });
    const data = await parseApiResponse(response);

    if (!response.ok) {
      throw new Error(data?.error || "Unable to create a new chat.");
    }

    const session = {
      id: data.session.id,
      title: data.session.title,
      industry: data.session.industry,
      updatedAt: data.session.updatedAt,
      preview: "",
    };

    setSessions((currentSessions) => [session, ...currentSessions]);
    setActiveSessionId(session.id);
    setMessages([]);

    return session.id;
  };

  const loadSessions = async () => {
    setIsBootstrapping(true);

    try {
      const response = await fetch("/api/industry-insights-chat/sessions");
      const data = await parseApiResponse(response);

      if (!response.ok) {
        throw new Error(data?.error || "Unable to load chat history.");
      }

      const nextSessions = data.sessions || [];
      setSessions(nextSessions);

      if (nextSessions.length > 0) {
        await loadSession(nextSessions[0].id);
      } else {
        setActiveSessionId(null);
        setMessages([]);
      }
    } catch (error) {
      setMessages([
        {
          role: "assistant",
          content: {
            type: "text",
            text:
              error.message ||
              "I couldn't load your previous chats right now.",
          },
        },
      ]);
    } finally {
      setIsBootstrapping(false);
    }
  };

  useEffect(() => {
    if (open && sessions.length === 0 && !isBootstrapping) {
      loadSessions();
    }
  }, [open]);

  const handleSubmit = async () => {
    const trimmedPrompt = prompt.trim();

    if (!trimmedPrompt || isLoading) {
      return;
    }

    const userMessage = { role: "user", content: trimmedPrompt };
    const nextMessages = [
      ...messages,
      { role: "user", content: { type: "text", text: trimmedPrompt } },
    ];

    setMessages(nextMessages);
    setPrompt("");
    setIsLoading(true);

    try {
      const sessionId = activeSessionId || (await createSession());

      const response = await fetch("/api/industry-insights-chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          industry,
          sessionId,
          prompt: trimmedPrompt,
        }),
      });

      const data = await parseApiResponse(response);

      if (!response.ok) {
        throw new Error(data?.error || "Unable to get a response.");
      }

      setMessages((currentMessages) => [
        ...currentMessages,
        {
          role: "assistant",
          content: toDisplayContent(data.reply),
        },
      ]);

      setActiveSessionId(data.sessionId);
      setSessions((currentSessions) => {
        const updatedSession = {
          id: data.sessionId,
          title: data.title,
          industry,
          updatedAt: new Date().toISOString(),
          preview: trimmedPrompt,
        };

        const rest = currentSessions.filter(
          (session) => session.id !== data.sessionId
        );

        return [updatedSession, ...rest];
      });
    } catch (error) {
      setMessages((currentMessages) => [
        ...currentMessages,
        {
          role: "assistant",
          content: {
            type: "text",
            text:
              error.message ||
              "I couldn't answer right now. Please try again in a moment.",
          },
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          size="icon"
          className="fixed bottom-6 right-6 z-40 h-14 w-14 rounded-full shadow-lg"
          aria-label="Open learning assistant"
        >
          <span className="text-2xl">💬</span>
        </Button>
      </DialogTrigger>

      <DialogContent className="grid h-[82vh] max-h-[760px] max-w-5xl grid-cols-1 gap-0 overflow-hidden p-0 md:grid-cols-[260px_1fr]">
        <div className="border-b md:border-b-0 md:border-r">
          <div className="flex items-center justify-between border-b px-4 py-4">
            <div>
              <p className="text-sm font-semibold">Saved Chats</p>
              <p className="text-xs text-muted-foreground">
                Stored in your Neon database
              </p>
            </div>
            <Button size="icon" variant="outline" onClick={createSession}>
              <Plus className="h-4 w-4" />
            </Button>
          </div>

          <div className="h-full max-h-[calc(82vh-73px)] space-y-2 overflow-y-auto p-3">
            {sessions.length ? (
              sessions.map((session) => (
                <button
                  key={session.id}
                  type="button"
                  onClick={() => loadSession(session.id)}
                  className={`w-full rounded-xl border px-3 py-3 text-left transition ${
                    activeSessionId === session.id
                      ? "border-primary bg-primary/10"
                      : "border-border/60 hover:bg-muted"
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <MessageSquare className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{session.title}</p>
                      <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                        {session.preview || "No messages yet"}
                      </p>
                    </div>
                  </div>
                </button>
              ))
            ) : (
              <div className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
                Your saved chats will appear here.
              </div>
            )}
          </div>
        </div>

        <div className="flex min-h-0 flex-col">
          <DialogHeader className="border-b px-6 py-4">
            <DialogTitle>Learning Assistant</DialogTitle>
            <DialogDescription>
              Ask for skills, resources, study guidance, and teaching-related
              help.
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 space-y-4 overflow-y-auto px-6 py-4">
            {!messages.length && !isBootstrapping ? (
              <div className="flex justify-start">
                <div className="max-w-[85%] rounded-2xl bg-muted px-4 py-3 text-sm leading-6 text-foreground">
                  <MessageBody content={starterMessage.content} />
                </div>
              </div>
            ) : null}

            {messages.map((message, index) => (
              <div
                key={message.id || `${message.role}-${index}`}
                className={`flex ${
                  message.role === "user" ? "justify-end" : "justify-start"
                }`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-6 ${
                    message.role === "user"
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-foreground"
                  }`}
                >
                  <MessageBody content={message.content} />
                </div>
              </div>
            ))}

            {isBootstrapping || isLoading ? (
              <div className="flex justify-start">
                <div className="flex items-center gap-2 rounded-2xl bg-muted px-4 py-3 text-sm text-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {isBootstrapping ? "Loading chat..." : "Thinking..."}
                </div>
              </div>
            ) : null}

            <div ref={messagesEndRef} />
          </div>

          <div className="border-t px-6 py-4">
            <div className="space-y-3">
              <Textarea
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    handleSubmit();
                  }
                }}
                placeholder="Ask about a skill, resource, roadmap, or study doubt..."
                className="min-h-[110px] resize-none"
              />

              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-muted-foreground">
                  This assistant only answers teaching and learning-related
                  questions.
                </p>

                <Button
                  onClick={handleSubmit}
                  disabled={isLoading || isBootstrapping || !prompt.trim()}
                >
                  {isLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <SendHorizonal className="h-4 w-4" />
                  )}
                  Send
                </Button>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default IndustryInsightsChatbot;
