import type { ServerChatMessage } from "./protocol";

export type ChatChannel = "say" | "yell" | "whisper" | "lfg" | "emote";

export type ParsedChatInput = {
  channel: ChatChannel;
  text: string;
  targetNickname?: string;
};

export type DetectedChatPrefix = {
  channel: ChatChannel;
  remainder: string;
  targetNickname?: string;
};

export type ChatChannelConfig = {
  id: ChatChannel;
  label: string;
  color: string;
  aliases: readonly string[];
  requiresTarget?: boolean;
  format: (message: ServerChatMessage, viewerNickname?: string) => string;
};

type CompiledChannelEntry = {
  config: ChatChannelConfig;
  parsePattern: RegExp;
  prefixPattern: RegExp;
};

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function formatWhisperMessage(message: ServerChatMessage, viewerNickname?: string): string {
  const isOutgoing =
    Boolean(viewerNickname) &&
    message.senderNickname.toLowerCase() === viewerNickname?.toLowerCase() &&
    Boolean(message.targetNickname);

  if (isOutgoing) {
    return `To ${message.targetNickname}: ${message.text}`;
  }

  return `${message.senderNickname} whispers: ${message.text}`;
}

export const DEFAULT_CHAT_CHANNELS: readonly ChatChannelConfig[] = [
  {
    id: "whisper",
    label: "Whisper",
    color: "#f759ab",
    aliases: ["w", "whisper"],
    requiresTarget: true,
    format: formatWhisperMessage,
  },
  {
    id: "say",
    label: "Say",
    color: "#f0f0f0",
    aliases: ["s", "say"],
    format: (message): string => `[Say] ${message.senderNickname}: ${message.text}`,
  },
  {
    id: "yell",
    label: "Yell",
    color: "#ff4d4f",
    aliases: ["y", "yell"],
    format: (message): string => `[Yell] ${message.senderNickname}: ${message.text}`,
  },
  {
    id: "lfg",
    label: "LFG",
    color: "#13c2c2",
    aliases: ["lfg", "4"],
    format: (message): string => `[4. LFG] ${message.senderNickname}: ${message.text}`,
  },
  {
    id: "emote",
    label: "Emote",
    color: "#fa8c16",
    aliases: ["e", "emote"],
    format: (message): string => `${message.senderNickname} ${message.text}`,
  },
];

/**
 * Data-driven registry for chat channel slash commands, live UI prefix detection,
 * and message formatting.
 */
export class ChatChannelRegistry {
  private readonly entries: readonly CompiledChannelEntry[];
  private readonly byChannel: ReadonlyMap<ChatChannel, CompiledChannelEntry>;

  constructor(configs: readonly ChatChannelConfig[] = DEFAULT_CHAT_CHANNELS) {
    this.entries = configs.map((config) => this.compileConfig(config));
    this.byChannel = new Map(this.entries.map((entry) => [entry.config.id, entry]));
  }

  public getChannels(): readonly ChatChannelConfig[] {
    return this.entries.map((entry) => entry.config);
  }

  public getChannel(channel: ChatChannel): ChatChannelConfig | undefined {
    return this.byChannel.get(channel)?.config;
  }

  public parse(raw: string, defaultChannel: ChatChannel = "say"): ParsedChatInput {
    const trimmed = raw.trim();

    for (const entry of this.entries) {
      const match = trimmed.match(entry.parsePattern);
      if (match) {
        return this.buildParsedResult(entry.config, match);
      }
    }

    return {
      channel: defaultChannel,
      text: trimmed,
    };
  }

  public detectPrefix(raw: string): DetectedChatPrefix | null {
    for (const entry of this.entries) {
      const match = raw.match(entry.prefixPattern);
      if (match) {
        return this.buildPrefixResult(entry.config, match);
      }
    }

    return null;
  }

  public format(message: ServerChatMessage, viewerNickname?: string): string {
    const entry = this.byChannel.get(message.channel);
    if (!entry) {
      return `${message.senderNickname}: ${message.text}`;
    }

    return entry.config.format(message, viewerNickname);
  }

  private compileConfig(config: ChatChannelConfig): CompiledChannelEntry {
    const aliasGroup = config.aliases.map(escapeRegex).join("|");

    if (config.requiresTarget) {
      return {
        config,
        parsePattern: new RegExp(`^\\/(?:${aliasGroup})(?:\\s+(\\S+)(?:\\s+(.*))?)?$`, "i"),
        prefixPattern: new RegExp(`^\\/(?:${aliasGroup})\\s+(\\S+)\\s+(.*)$`, "i"),
      };
    }

    return {
      config,
      parsePattern: new RegExp(`^\\/(?:${aliasGroup})(?:\\s+(.*))?$`, "i"),
      prefixPattern: new RegExp(`^\\/(?:${aliasGroup})\\s+(.*)$`, "i"),
    };
  }

  private buildParsedResult(config: ChatChannelConfig, match: RegExpMatchArray): ParsedChatInput {
    if (config.requiresTarget) {
      return {
        channel: config.id,
        targetNickname: match[1] ?? "",
        text: (match[2] ?? "").trim(),
      };
    }

    return {
      channel: config.id,
      text: (match[1] ?? "").trim(),
    };
  }

  private buildPrefixResult(
    config: ChatChannelConfig,
    match: RegExpMatchArray
  ): DetectedChatPrefix {
    if (config.requiresTarget) {
      return {
        channel: config.id,
        targetNickname: match[1] ?? "",
        remainder: match[2] ?? "",
      };
    }

    return {
      channel: config.id,
      remainder: match[1] ?? "",
    };
  }
}

export const chatChannelRegistry = new ChatChannelRegistry();

export function parseChatInput(raw: string, defaultChannel: ChatChannel = "say"): ParsedChatInput {
  return chatChannelRegistry.parse(raw, defaultChannel);
}

export function formatChatMessage(message: ServerChatMessage, viewerNickname?: string): string {
  return chatChannelRegistry.format(message, viewerNickname);
}
