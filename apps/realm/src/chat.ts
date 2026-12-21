import type { ClientChatMessage } from "@villages/shared";
import {
  ChatDispatcher,
  isWithinHorizontalDistance,
  type ChatDispatchResult,
  type ChatParticipant,
  type ChatRouterContext,
  type SocketLike,
} from "./chat/chat-dispatcher";
import { ChatRateLimiter, type RateLimiter } from "./chat/rate-limiter";

export {
  ChatDispatcher,
  ChatRateLimiter,
  isWithinHorizontalDistance,
  type ChatDispatchResult,
  type ChatParticipant,
  type ChatRouterContext,
  type RateLimiter,
  type SocketLike,
};

const defaultDispatcher = new ChatDispatcher();

export async function handleIncomingChat(
  context: ChatRouterContext,
  message: ClientChatMessage
): Promise<ChatDispatchResult> {
  return defaultDispatcher.dispatch(context, message);
}
