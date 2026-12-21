"use client";

import { useEffect, useRef, useState } from "react";
import {
  chatChannelRegistry,
  type ChatChannel,
  type ChatChannelConfig,
  type ClientChatMessage,
  type ServerChatMessage,
} from "@villages/shared";
import { isEditableDomElement } from "@villages/world";

export type ChatBoxProps = {
  messages: ServerChatMessage[];
  onSendMessage: (message: ClientChatMessage) => void;
  currentNickname?: string;
};

const CHANNEL_ORDER: readonly ChatChannel[] = ["say", "yell", "whisper", "lfg", "emote"];
const CHANNELS: ChatChannelConfig[] = CHANNEL_ORDER.map((id) =>
  chatChannelRegistry.getChannel(id)
).filter((channel): channel is ChatChannelConfig => Boolean(channel));

function resolveInputPlaceholder(
  activeChannel: ChatChannel,
  activeChannelLabel: string,
  whisperTarget: string
): string {
  if (activeChannel !== "whisper") {
    return `Chat in [${activeChannelLabel}]... (/s, /y, /w, /lfg, /e)`;
  }
  return whisperTarget ? `Whisper ${whisperTarget}...` : "Enter player name first...";
}

function buildOutgoingChat(
  trimmed: string,
  activeChannel: ChatChannel,
  whisperTarget: string
): { message: ClientChatMessage; nextChannel: ChatChannel; parsedTarget?: string } | null {
  const parsed = chatChannelRegistry.parse(trimmed, activeChannel);
  const target =
    parsed.channel === "whisper" ? (parsed.targetNickname || whisperTarget).trim() : undefined;
  if (parsed.channel === "whisper" && !target) {
    return null;
  }
  return {
    message: { type: "chat", channel: parsed.channel, text: parsed.text, targetNickname: target },
    nextChannel: parsed.channel,
    parsedTarget: parsed.targetNickname,
  };
}

type ChatMessageListProps = {
  messages: ServerChatMessage[];
  currentNickname?: string;
  activeChannelMeta: ChatChannelConfig;
  scrollRef: React.RefObject<HTMLDivElement | null>;
};

function ChatMessageList({
  messages,
  currentNickname,
  activeChannelMeta,
  scrollRef,
}: ChatMessageListProps) {
  return (
    <div className="chat-messages-container" ref={scrollRef} data-testid="chat-messages">
      {messages.length === 0 ? (
        <div className="chat-empty-hint">Press Enter to chat. Type /s, /y, /w, /lfg, or /e.</div>
      ) : (
        messages.map((message) => {
          const formatted = chatChannelRegistry.format(message, currentNickname);
          const channelMeta = chatChannelRegistry.getChannel(message.channel) ?? activeChannelMeta;
          const time = new Date(message.timestamp).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          });

          return (
            <div
              key={message.id}
              className={`chat-row chat-channel-${message.channel}`}
              style={{ color: channelMeta.color }}
            >
              <span className="chat-timestamp">[{time}]</span>{" "}
              <span className="chat-text">{formatted}</span>
            </div>
          );
        })
      )}
    </div>
  );
}

type ChatChannelPillsProps = {
  activeChannel: ChatChannel;
  onSelectChannel: (channel: ChatChannel) => void;
};

function ChatChannelPills({ activeChannel, onSelectChannel }: ChatChannelPillsProps) {
  return (
    <div className="chat-channel-pills">
      {CHANNELS.map((channel) => (
        <button
          key={channel.id}
          type="button"
          className={`chat-pill ${activeChannel === channel.id ? "chat-pill-active" : ""}`}
          style={{
            borderColor: activeChannel === channel.id ? channel.color : undefined,
            color: activeChannel === channel.id ? channel.color : undefined,
          }}
          data-testid={`chat-channel-${channel.id}`}
          onClick={() => onSelectChannel(channel.id)}
        >
          [{channel.label}]
        </button>
      ))}
    </div>
  );
}

type ChatInputBarProps = {
  activeChannel: ChatChannel;
  activeChannelLabel: string;
  inputText: string;
  whisperTarget: string;
  inputRef: React.RefObject<HTMLInputElement | null>;
  onWhisperTargetChange: (value: string) => void;
  onInputChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onInputKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => void;
  onFocusChange: (focused: boolean) => void;
  onSubmit: () => void;
};

function ChatInputBar({
  activeChannel,
  activeChannelLabel,
  inputText,
  whisperTarget,
  inputRef,
  onWhisperTargetChange,
  onInputChange,
  onInputKeyDown,
  onFocusChange,
  onSubmit,
}: ChatInputBarProps) {
  return (
    <div className="chat-input-bar">
      {activeChannel === "whisper" ? (
        <input
          type="text"
          className="chat-target-input"
          data-testid="chat-target-input"
          placeholder="To player..."
          value={whisperTarget}
          onChange={(event) => onWhisperTargetChange(event.target.value)}
        />
      ) : null}

      <input
        ref={inputRef}
        type="text"
        className="chat-input"
        data-testid="chat-input"
        placeholder={resolveInputPlaceholder(activeChannel, activeChannelLabel, whisperTarget)}
        value={inputText}
        onChange={onInputChange}
        onKeyDown={onInputKeyDown}
        onFocus={() => onFocusChange(true)}
        onBlur={() => onFocusChange(false)}
      />

      <button
        type="button"
        className="chat-send-btn"
        data-testid="chat-send-btn"
        onClick={onSubmit}
      >
        Send
      </button>
    </div>
  );
}

function useChatBoxController(
  messages: ServerChatMessage[],
  onSendMessage: (message: ClientChatMessage) => void
) {
  const [activeChannel, setActiveChannel] = useState<ChatChannel>("say");
  const [inputText, setInputText] = useState("");
  const [whisperTarget, setWhisperTarget] = useState("");
  const [isFocused, setIsFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const messagesScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (messagesScrollRef.current) {
      messagesScrollRef.current.scrollTop = messagesScrollRef.current.scrollHeight;
    }
  }, [messages]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Enter" || document.activeElement === inputRef.current) {
        return;
      }
      if (!isEditableDomElement(document.activeElement)) {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const val = event.target.value;
    const detected = chatChannelRegistry.detectPrefix(val);
    if (!detected) {
      setInputText(val);
      return;
    }
    setActiveChannel(detected.channel);
    if (detected.targetNickname !== undefined) {
      setWhisperTarget(detected.targetNickname);
    }
    setInputText(detected.remainder);
  };

  const submitMessage = () => {
    const trimmed = inputText.trim();
    if (!trimmed) {
      inputRef.current?.blur();
      return;
    }
    const outgoing = buildOutgoingChat(trimmed, activeChannel, whisperTarget);
    if (!outgoing) {
      return;
    }
    onSendMessage(outgoing.message);
    if (outgoing.nextChannel !== activeChannel) {
      setActiveChannel(outgoing.nextChannel);
    }
    if (outgoing.nextChannel === "whisper" && outgoing.parsedTarget) {
      setWhisperTarget(outgoing.parsedTarget);
    }
    setInputText("");
    inputRef.current?.blur();
  };

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      inputRef.current?.blur();
    } else if (event.key === "Enter") {
      event.preventDefault();
      submitMessage();
    }
  };

  return {
    activeChannel,
    setActiveChannel,
    inputText,
    whisperTarget,
    setWhisperTarget,
    isFocused,
    setIsFocused,
    inputRef,
    messagesScrollRef,
    handleInputChange,
    handleInputKeyDown,
    submitMessage,
  };
}

export function ChatBox({ messages, onSendMessage, currentNickname }: ChatBoxProps) {
  const controller = useChatBoxController(messages, onSendMessage);
  const activeChannelMeta =
    chatChannelRegistry.getChannel(controller.activeChannel) ?? CHANNELS[0]!;

  return (
    <div
      className={`chat-hud ${controller.isFocused ? "chat-hud-focused" : ""}`}
      data-testid="chat-hud"
      aria-label="World Chat"
    >
      <ChatMessageList
        messages={messages}
        currentNickname={currentNickname}
        activeChannelMeta={activeChannelMeta}
        scrollRef={controller.messagesScrollRef}
      />

      <ChatChannelPills
        activeChannel={controller.activeChannel}
        onSelectChannel={(channelId) => {
          controller.setActiveChannel(channelId);
          controller.inputRef.current?.focus();
        }}
      />

      <ChatInputBar
        activeChannel={controller.activeChannel}
        activeChannelLabel={activeChannelMeta.label}
        inputText={controller.inputText}
        whisperTarget={controller.whisperTarget}
        inputRef={controller.inputRef}
        onWhisperTargetChange={controller.setWhisperTarget}
        onInputChange={controller.handleInputChange}
        onInputKeyDown={controller.handleInputKeyDown}
        onFocusChange={controller.setIsFocused}
        onSubmit={controller.submitMessage}
      />
    </div>
  );
}
