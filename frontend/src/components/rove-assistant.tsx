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
const contactDetailsPattern = /(?<![\w.+-])[\w.+-]+@[\w.-]+\.[a-z]{2,}(?![\w.-])|(?<!\d)(?:\+?91[\s().-]*)?[6-9](?:[\s().-]*\d){9}(?!\d)/i;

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
  const safeHistory = history.filter((item, index) => !item.failed && !(item.role === "user" && history[index + 1]?.failed));
  try {
    response = await fetch("/api/backend-proxy/api/assistant/chat", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-CSRFToken": csrf.csrfToken },
      body: JSON.stringify({ message, history: safeHistory.slice(-8).map(({ role, text }) => ({ role, text })) }),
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
  const [speakingMessageIndex, setSpeakingMessageIndex] = useState<number | null>(null);
  const [voiceMessage, setVoiceMessage] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<RecognitionLike | null>(null);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  function stopSpeech(showStatus = true) {
    window.speechSynthesis?.cancel();
    utteranceRef.current = null;
    setSpeakingMessageIndex(null);
    if (showStatus) setVoiceMessage("Spoken reply stopped.");
  }

  useEffect(() => {
    if (open) window.setTimeout(() => inputRef.current?.focus(), 80);
    else {
      try {
        recognitionRef.current?.stop();
      } catch {
        // The recognition session may already have ended in the browser.
      }
      recognitionRef.current = null;
      setListening(false);
      stopSpeech(false);
    }
  }, [open]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, loading, voiceMessage]);

  useEffect(() => () => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore a recognition session that has already been stopped.
    }
    window.speechSynthesis?.cancel();
    utteranceRef.current = null;
  }, []);

  async function sendMessage(rawMessage: string) {
    const message = rawMessage.trim();
    if (!message || loading) return;
    if (contactDetailsPattern.test(message)) {
      setVoiceMessage("For your privacy, remove email addresses and phone numbers before sending your question.");
      return;
    }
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
    setDraft("");
    setVoiceMessage("");
    setLoading(true);
    try {
      const reply = await sendAssistantMessage(failedQuestion.text, history);
      setMessages((current) => current.map((message, index) => index === failedIndex ? { role: "assistant", text: reply } : message));
    } catch (error) {
      setMessages((current) => current.map((message, index) => index === failedIndex ? { role: "assistant", text: error instanceof Error ? error.message : "The assistant couldn’t reply just now.", failed: true } : message));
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
      const activeRecognition = recognitionRef.current;
      recognitionRef.current = null;
      setListening(false);
      try {
        activeRecognition?.stop();
        setVoiceMessage("Voice input stopped. You can edit or send the recognized text.");
      } catch {
        setVoiceMessage("Voice input has already stopped. You can edit or send the recognized text.");
      }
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
      if (recognitionRef.current !== recognition) return;
      const messages: Record<string, string> = {
        "not-allowed": "Microphone access is blocked. Allow it in your browser settings or type your question.",
        "service-not-allowed": "This browser or device does not allow speech recognition. You can type your question instead.",
        "audio-capture": "No microphone was found. Connect or enable a microphone, or type your question.",
        "network": "Voice recognition could not connect to its service. Please try again or type your question.",
        "no-speech": "I didn’t hear any speech. Please try again or type your question.",
        "aborted": "Voice input stopped. You can edit or send the recognized text.",
      };
      setVoiceMessage(messages[event.error] ?? "I couldn’t hear that clearly. Please try again or type your question.");
      recognitionRef.current = null;
      setListening(false);
    };
    recognition.onend = () => {
      if (recognitionRef.current === recognition) {
        recognitionRef.current = null;
        setListening(false);
      }
    };
    recognitionRef.current = recognition;
    setVoiceMessage("Listening… speak your question.");
    setListening(true);
    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      setListening(false);
      setVoiceMessage("Voice input couldn’t start. Check microphone access or type your question.");
    }
  }

  function speak(text: string, messageIndex: number) {
    if (speakingMessageIndex === messageIndex) {
      stopSpeech();
      return;
    }
    if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
      setVoiceMessage("Spoken replies aren’t available in this browser. You can read the reply above.");
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-IN";
    utterance.onstart = () => {
      if (utteranceRef.current === utterance) setVoiceMessage("Reading the reply aloud. Select Stop to end playback.");
    };
    utterance.onend = () => {
      if (utteranceRef.current === utterance) {
        utteranceRef.current = null;
        setSpeakingMessageIndex(null);
        setVoiceMessage("");
      }
    };
    utterance.onerror = () => {
      if (utteranceRef.current === utterance) {
        utteranceRef.current = null;
        setSpeakingMessageIndex(null);
        setVoiceMessage("Spoken playback couldn’t start. You can read the reply above.");
      }
    };
    utteranceRef.current = utterance;
    setSpeakingMessageIndex(messageIndex);
    try {
      window.speechSynthesis.speak(utterance);
    } catch {
      utteranceRef.current = null;
      setSpeakingMessageIndex(null);
      setVoiceMessage("Spoken playback couldn’t start. You can read the reply above.");
    }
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
          {message.role === "assistant" && !message.failed ? <button type="button" className={`rove-speak-button ${speakingMessageIndex === index ? "is-speaking" : ""}`} onClick={() => speak(message.text, index)} aria-pressed={speakingMessageIndex === index} aria-label={speakingMessageIndex === index ? "Stop reading this reply" : "Read this reply aloud"}>{speakingMessageIndex === index ? "■ Stop" : "▶ Listen"}</button> : null}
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
