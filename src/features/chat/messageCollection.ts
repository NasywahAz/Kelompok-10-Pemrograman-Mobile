import type { ChatMessage } from "./types";

export function mergeMessages(
  existing: ChatMessage[],
  additions: ChatMessage[],
): ChatMessage[] {
  const byId = new Map(existing.map((message) => [message.id, message]));
  for (const message of additions) {
    const previous = byId.get(message.id);
    const isUnchanged =
      previous &&
      previous.conversationId === message.conversationId &&
      previous.senderId === message.senderId &&
      previous.conversationProductId === message.conversationProductId &&
      previous.body === message.body &&
      previous.isRead === message.isRead &&
      previous.createdAt === message.createdAt;
    if (!isUnchanged) {
      byId.set(message.id, message);
    }
  }
  return [...byId.values()].sort(
    (left, right) =>
      new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime() ||
      left.id.localeCompare(right.id),
  );
}
