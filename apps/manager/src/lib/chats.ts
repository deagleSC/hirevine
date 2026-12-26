import type { Chat } from "@ai-sdk/react";
import type { UIMessage } from "ai";

/** One conversation per listing (and person), kept while the app is open, so it carries on as the manager
 *  moves between the listing, its candidates and a candidate's page. Nothing is stored on the server. */
export const chats = new Map<string, Chat<UIMessage>>();

/** Answers name candidates: drop every conversation when the manager signs out. */
export function forgetChats() {
  chats.clear();
}
