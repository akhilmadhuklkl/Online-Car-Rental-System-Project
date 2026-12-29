"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

type ChatMessage = { role: "user" | "assistant"; text: string; failed?: boolean };
type RecognitionResult = { transcript: string };
type RecognitionEvent = { results: ArrayLike<ArrayLike<RecognitionResult>> };
type RecognitionErrorEvent = { error: string };
type RecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: RecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => RecognitionLike;
  webkitSpeechRecognition?: new () => RecognitionLike;
};

const starterQuestions = ["Which cars are available in Kochi?", "What fuel types are in the fleet?", "How do I book a car?"];

async function sendAssistantMessage(message: string, history: ChatMessage[]) {
  let csrfResponse: Response;
  try {
    csrfResponse = await fetch("/api/backend-proxy/api/csrf", { credentials: "same-origin", cache: "no-store" });
  } catch {
    throw new Error("Rove couldn’t connect. Check your connection and try again.");
  }
  if (!csrfResponse.ok) throw new Error("Could not prepare a secure chat request. Please try again.");
  let csrf: { csrfToken?: string };
  try {
    csrf = await csrfResponse.json() as { csrfToken?: string };
  } catch {
    throw new Error("Rove couldn’t prepare a secure request. Please refresh the page and try again.");
  }
  if (!csrf.csrfToken) throw new Error("Could not prepare a secure chat request. Please try again.");
  let response: Response;
  try {
    response = await fetch("/api/backend-proxy/api/assistant/chat", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-CSRFToken": csrf.csrfToken },
      body: JSON.stringify({ message, history: history.slice(-8).map(({ role, text }) => ({ role, text })) }),
    });
  } catch {
    throw new Error("Rove couldn’t connect. Check your connection and try again.");
  }
  let data: { reply?: string; error?: string } | null = null;
  try {
    data = await response.json() as { reply?: string; error?: string };
  } catch {
    if (response.ok) throw new Error("Rove returned an unreadable reply. Please try again.");
  }
  if (!response.ok) throw new Error(data?.error || "The assistant couldn’t reply just now.");
  if (typeof data?.reply !== "string" || !data.reply.trim()) throw new Error("The assistant returned an empty reply. Please try again.");
  return data.reply;
}

export default function RoveAssistant({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceMessage, setVoiceMessage] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<RecognitionLike | null>(null);

  useEffect(() => {
    if (open) window.setTimeout(() => inputRef.current?.focus(), 80);
    else {
      recognitionRef.current?.stop();
      window.speechSynthesis?.cancel();
      setListening(false);
    }
  }, [open]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, loading, voiceMessage]);

  useEffect(() => () => {
    recognitionRef.current?.stop();
    window.speechSynthesis?.cancel();
  }, []);

  async function sendMessage(rawMessage: string) {
    const message = rawMessage.trim();
    if (!message || loading) return;
    const nextMessages: ChatMessage[] = [...messages, { role: "user", text: message }];
    setMessages(nextMessages);
    setDraft("");
    setVoiceMessage("");
    setLoading(true);
    try {
      const reply = await sendAssistantMessage(message, messages);
      setMessages((current) => [...current, { role: "assistant", text: reply }]);
    } catch (error) {
      setMessages((current) => [...current, { role: "assistant", text: error instanceof Error ? error.message : "The assistant couldn’t reply just now.", failed: true }]);
    } finally {
      setLoading(false);
    }
  }

  async function retryMessage(failedIndex: number) {
    if (loading) return;
    const failedQuestion = messages[failedIndex - 1];
    if (!failedQuestion || failedQuestion.role !== "user" || !messages[failedIndex]?.failed) return;

    const history = messages.slice(0, failedIndex - 1);
    setMessages([...history, failedQuestion]);
    setDraft("");
    setVoiceMessage("");
    setLoading(true);
    try {
      const reply = await sendAssistantMessage(failedQuestion.text, history);
      setMessages((current) => [...current, { role: "assistant", text: reply }]);
    } catch (error) {
      setMessages((current) => [...current, { role: "assistant", text: error instanceof Error ? error.message : "The assistant couldn’t reply just now.", failed: true }]);
    } finally {
      setLoading(false);
    }
  }

  function submitMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendMessage(draft);
  }

  function startVoiceInput() {
    const speechWindow = window as SpeechWindow;
    const Recognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!Recognition) {
      setVoiceMessage("Voice input isn’t available in this browser. You can type your question instead.");
      return;
    }
    if (listening) {
      recognitionRef.current?.stop();
      return;
    }
    const recognition = new Recognition();
    recognition.lang = "en-IN";
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript?.trim();
      if (transcript) {
        setDraft(transcript);
        setVoiceMessage("Review your dictated question, then press send.");
      }
    };
    recognition.onerror = (event) => {
      setVoiceMessage(event.error === "not-allowed" ? "Microphone access is blocked. Allow it in your browser settings or type your question." : "I couldn’t hear that clearly. Please try again or type your question.");
      setListening(false);
    };
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    setVoiceMessage("Listening… speak your question.");
    setListening(true);
    recognition.start();
  }

  function speak(text: string) {
    if (!("speechSynthesis" in window)) {
      setVoiceMessage("Spoken replies aren’t available in this browser. You can read the reply above.");
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-IN";
    window.speechSynthesis.speak(utterance);
  }

  if (!open) return null;

  return (
    <section className="rove-assistant" role="dialog" aria-modal="false" aria-labelledby="rove-assistant-title">
      <header className="rove-assistant-header">
        <div className="rove-assistant-heading">
          <span className="rove-assistant-avatar" aria-hidden="true">r.</span>
          <div><h2 id="rove-assistant-title">Chat with Rove</h2><p><span /> Here for your next drive</p></div>
        </div>
        <button className="rove-assistant-close" type="button" onClick={onClose} aria-label="Close Rove assistant">×</button>
      </header>

      <div className="rove-assistant-messages" ref={scrollRef} aria-live="polite" aria-relevant="additions text">
        <div className="rove-assistant-welcome"><span className="rove-assistant-eyebrow">YOUR ROVE GUIDE</span><h3>Where would you like to go?</h3><p>Ask me about cars, cities, fuel types, sample prices, or how booking works.</p></div>
        {messages.length === 0 ? <div className="rove-assistant-starters">{starterQuestions.map((question) => <button key={question} type="button" disabled={loading} onClick={() => void sendMessage(question)}>{question}<span aria-hidden="true">↗</span></button>)}</div> : null}
        {messages.map((message, index) => <article className={`rove-chat-message ${message.role === "user" ? "is-user" : "is-assistant"} ${message.failed ? "has-error" : ""}`} key={`${message.role}-${index}`}>
          <p>{message.text}</p>
          {message.failed ? <button type="button" className="rove-chat-retry-button" disabled={loading} onClick={() => void retryMessage(index)} aria-label={`Try again: ${messages[index - 1]?.text ?? "last question"}`}>↻ Try again</button> : null}
          {message.role === "assistant" && !message.failed ? <button type="button" className="rove-speak-button" onClick={() => speak(message.text)} aria-label="Read this reply aloud">▶ Listen</button> : null}
        </article>)}
        {loading ? <div className="rove-chat-loading" role="status"><span /><span /><span /> Rove is thinking…</div> : null}
      </div>

      <div className="rove-assistant-footer">
        <form className="rove-assistant-form" onSubmit={submitMessage}>
          <input ref={inputRef} value={draft} maxLength={1200} onChange={(event) => setDraft(event.target.value)} placeholder="Ask Rove anything…" aria-label="Message Rove" disabled={loading} />
          <button className={`rove-voice-button ${listening ? "is-listening" : ""}`} type="button" onClick={startVoiceInput} disabled={loading} aria-label={listening ? "Stop voice input" : "Start voice input"} title={listening ? "Stop listening" : "Speak your question"}><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="12" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3m-4 0h8" /></svg></button>
          <button className="rove-send-button" type="submit" disabled={loading || !draft.trim()} aria-label="Send message"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 12 16-8-5 16-3.2-6.8L4 12Z" /><path d="m11.8 13.2 4.4-4.4" /></svg></button>
        </form>
        <p className="rove-assistant-note">Demo fleet guidance only. Please don’t share personal details.</p>
        {voiceMessage ? <p className="rove-assistant-voice-status" role="status">{voiceMessage}</p> : null}
      </div>
    </section>
  );
}
