export interface ChatProfile {
  id: string;
  name: string;
  avatarUrl: string | null;
  isAnonymized: boolean;
}

export interface ConversationProductContext {
  id: string;
  conversationId: string;
  productId: string | null;
  productName: string;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  conversationProductId: string | null;
  body: string;
  isRead: boolean;
  createdAt: string;
}

export interface ConversationSummary {
  id: string;
  partner: ChatProfile;
  lastMessage: ChatMessage | null;
  lastActivityAt: string;
  unreadCount: number;
  productName: string | null;
}

export interface ConversationThread {
  id: string;
  currentProfileId: string;
  partner: ChatProfile;
  products: ConversationProductContext[];
  activeProduct: ConversationProductContext | null;
  messages: ChatMessage[];
}
