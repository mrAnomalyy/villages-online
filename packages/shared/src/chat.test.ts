import { describe, expect, it } from "vitest";
import {
  ChatChannelRegistry,
  chatChannelRegistry,
  formatChatMessage,
  parseChatInput,
  type ChatChannelConfig,
  type ServerChatMessage,
} from "./index";

describe("ChatChannelRegistry", () => {
  describe("parse", () => {
    it("parses say commands (/s and /say)", () => {
      expect(chatChannelRegistry.parse("/s Hello world")).toEqual({
        channel: "say",
        text: "Hello world",
      });
      expect(chatChannelRegistry.parse("/SAY  Looking good  ")).toEqual({
        channel: "say",
        text: "Looking good",
      });
      expect(chatChannelRegistry.parse("/s")).toEqual({
        channel: "say",
        text: "",
      });
    });

    it("parses yell commands (/y and /yell)", () => {
      expect(chatChannelRegistry.parse("/y Incoming monsters!")).toEqual({
        channel: "yell",
        text: "Incoming monsters!",
      });
      expect(chatChannelRegistry.parse("/yell Beware the dragon")).toEqual({
        channel: "yell",
        text: "Beware the dragon",
      });
    });

    it("parses whisper commands (/w and /whisper) with and without message body", () => {
      expect(chatChannelRegistry.parse("/w Valdis Meet me at the bridge")).toEqual({
        channel: "whisper",
        targetNickname: "Valdis",
        text: "Meet me at the bridge",
      });
      expect(chatChannelRegistry.parse("/whisper Eldon Need any herbs?")).toEqual({
        channel: "whisper",
        targetNickname: "Eldon",
        text: "Need any herbs?",
      });
      expect(chatChannelRegistry.parse("/w SoloPlayer")).toEqual({
        channel: "whisper",
        targetNickname: "SoloPlayer",
        text: "",
      });
      expect(chatChannelRegistry.parse("/w")).toEqual({
        channel: "whisper",
        targetNickname: "",
        text: "",
      });
    });

    it("parses lfg commands (/lfg and /4)", () => {
      expect(chatChannelRegistry.parse("/lfg LF healer for Sunken Temple")).toEqual({
        channel: "lfg",
        text: "LF healer for Sunken Temple",
      });
      expect(chatChannelRegistry.parse("/4 Any miners selling iron?")).toEqual({
        channel: "lfg",
        text: "Any miners selling iron?",
      });
    });

    it("parses emote commands (/e and /emote)", () => {
      expect(chatChannelRegistry.parse("/e waves friendly")).toEqual({
        channel: "emote",
        text: "waves friendly",
      });
      expect(chatChannelRegistry.parse("/emote salutes respectfully")).toEqual({
        channel: "emote",
        text: "salutes respectfully",
      });
    });

    it("falls back to default channel for plain text or unknown commands", () => {
      expect(chatChannelRegistry.parse("  Just chatting here  ")).toEqual({
        channel: "say",
        text: "Just chatting here",
      });
      expect(chatChannelRegistry.parse("Global announcement", "lfg")).toEqual({
        channel: "lfg",
        text: "Global announcement",
      });
      expect(chatChannelRegistry.parse("/sayhello", "yell")).toEqual({
        channel: "yell",
        text: "/sayhello",
      });
    });
  });

  describe("detectPrefix", () => {
    it("detects channel prefixes once followed by whitespace", () => {
      expect(chatChannelRegistry.detectPrefix("/s ")).toEqual({
        channel: "say",
        remainder: "",
      });
      expect(chatChannelRegistry.detectPrefix("/say hello there")).toEqual({
        channel: "say",
        remainder: "hello there",
      });
      expect(chatChannelRegistry.detectPrefix("/yell   Watch out")).toEqual({
        channel: "yell",
        remainder: "Watch out",
      });
      expect(chatChannelRegistry.detectPrefix("/4 LF tank")).toEqual({
        channel: "lfg",
        remainder: "LF tank",
      });
      expect(chatChannelRegistry.detectPrefix("/e bows")).toEqual({
        channel: "emote",
        remainder: "bows",
      });
    });

    it("detects whisper prefix only after target nickname and trailing space", () => {
      expect(chatChannelRegistry.detectPrefix("/w")).toBeNull();
      expect(chatChannelRegistry.detectPrefix("/w Valdis")).toBeNull();
      expect(chatChannelRegistry.detectPrefix("/w Valdis ")).toEqual({
        channel: "whisper",
        targetNickname: "Valdis",
        remainder: "",
      });
      expect(chatChannelRegistry.detectPrefix("/whisper Eldon Meet at inn")).toEqual({
        channel: "whisper",
        targetNickname: "Eldon",
        remainder: "Meet at inn",
      });
    });

    it("returns null for incomplete prefixes or plain text", () => {
      expect(chatChannelRegistry.detectPrefix("/s")).toBeNull();
      expect(chatChannelRegistry.detectPrefix("/say")).toBeNull();
      expect(chatChannelRegistry.detectPrefix("Hello world")).toBeNull();
    });
  });

  describe("format", () => {
    const baseMessage: ServerChatMessage = {
      type: "chatMessage",
      id: "msg-1",
      senderId: "p-1",
      senderNickname: "Arthur",
      channel: "say",
      text: "Greetings traveller.",
      timestamp: 1000,
    };

    it("formats say, yell, lfg, and emote messages", () => {
      expect(chatChannelRegistry.format(baseMessage)).toBe("[Say] Arthur: Greetings traveller.");
      expect(
        chatChannelRegistry.format({ ...baseMessage, channel: "yell", text: "FOR THE REALM!" })
      ).toBe("[Yell] Arthur: FOR THE REALM!");
      expect(
        chatChannelRegistry.format({ ...baseMessage, channel: "lfg", text: "Need 2 DPS" })
      ).toBe("[4. LFG] Arthur: Need 2 DPS");
      expect(
        chatChannelRegistry.format({
          ...baseMessage,
          channel: "emote",
          text: "kneels before the king.",
        })
      ).toBe("Arthur kneels before the king.");
    });

    it("formats incoming and outgoing whispers case-insensitively", () => {
      const whisper: ServerChatMessage = {
        ...baseMessage,
        channel: "whisper",
        targetNickname: "Merlin",
        text: "Meet at dawn.",
      };

      expect(chatChannelRegistry.format(whisper, "Merlin")).toBe("Arthur whispers: Meet at dawn.");
      expect(chatChannelRegistry.format(whisper, "arthur")).toBe("To Merlin: Meet at dawn.");
      expect(chatChannelRegistry.format(whisper)).toBe("Arthur whispers: Meet at dawn.");
    });
  });

  describe("custom registry and channel lookup", () => {
    it("supports custom channel configurations and lookups", () => {
      const customConfigs: ChatChannelConfig[] = [
        {
          id: "say",
          label: "Local",
          color: "#ffffff",
          aliases: ["local"],
          format: (msg) => `[Local] ${msg.senderNickname}: ${msg.text}`,
        },
      ];
      const custom = new ChatChannelRegistry(customConfigs);

      expect(custom.getChannels()).toHaveLength(1);
      expect(custom.getChannel("say")?.label).toBe("Local");
      expect(custom.getChannel("yell")).toBeUndefined();
      expect(custom.parse("/local testing")).toEqual({ channel: "say", text: "testing" });
      expect(
        custom.format({
          type: "chatMessage",
          id: "1",
          senderId: "p1",
          senderNickname: "Arthur",
          channel: "yell",
          text: "Fallback",
          timestamp: 1,
        })
      ).toBe("Arthur: Fallback");
    });
  });
});

describe("chat facade functions", () => {
  it("parseChatInput delegates to default registry", () => {
    expect(parseChatInput("/y Charge!", "say")).toEqual({
      channel: "yell",
      text: "Charge!",
    });
    expect(parseChatInput("Hello", "emote")).toEqual({
      channel: "emote",
      text: "Hello",
    });
  });

  it("formatChatMessage delegates to default registry", () => {
    const message: ServerChatMessage = {
      type: "chatMessage",
      id: "2",
      senderId: "p2",
      senderNickname: "Guinevere",
      channel: "whisper",
      targetNickname: "Lancelot",
      text: "Be careful",
      timestamp: 2000,
    };

    expect(formatChatMessage(message, "Guinevere")).toBe("To Lancelot: Be careful");
    expect(formatChatMessage(message, "Lancelot")).toBe("Guinevere whispers: Be careful");
  });
});
