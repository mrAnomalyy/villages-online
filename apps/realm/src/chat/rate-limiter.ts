import { CHAT_RATE_LIMIT_MAX, CHAT_RATE_LIMIT_WINDOW_MS } from "@villages/shared";

export interface RateLimiter {
  isRateLimited(playerId: string, now?: number): boolean | Promise<boolean>;
  reset(playerId?: string): void;
}

/**
 * Sliding-window per-player chat rate limiter.
 */
export class ChatRateLimiter implements RateLimiter {
  private readonly history = new Map<string, number[]>();

  constructor(
    private readonly maxMessages = CHAT_RATE_LIMIT_MAX,
    private readonly windowMs = CHAT_RATE_LIMIT_WINDOW_MS
  ) {}

  public isRateLimited(playerId: string, now = Date.now()): boolean {
    const timestamps = this.history.get(playerId) ?? [];
    const valid = timestamps.filter((timestamp) => now - timestamp < this.windowMs);
    if (valid.length >= this.maxMessages) {
      this.history.set(playerId, valid);
      return true;
    }

    valid.push(now);
    this.history.set(playerId, valid);
    return false;
  }

  public reset(playerId?: string): void {
    if (playerId) {
      this.history.delete(playerId);
      return;
    }
    this.history.clear();
  }
}
