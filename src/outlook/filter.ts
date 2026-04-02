import { TaskCriteria, ThreadData } from "../types.js";
import { VisibleMessageRow } from "./navigation.js";

const includesText = (value: string | undefined, needle: string | undefined): boolean => {
  if (!needle) {
    return true;
  }

  return (value ?? "").toLowerCase().includes(needle.toLowerCase());
};

const matchesRecentDays = (timestamps: string[], days?: number): boolean => {
  if (!days || timestamps.length === 0) {
    return true;
  }

  const boundary = Date.now() - days * 24 * 60 * 60 * 1000;
  for (const timestamp of timestamps) {
    const parsed = Date.parse(timestamp);
    if (!Number.isNaN(parsed) && parsed >= boundary) {
      return true;
    }
  }

  return false;
};

export const matchesRowPreview = (row: VisibleMessageRow, criteria: TaskCriteria): boolean => {
  const haystack = row.text.toLowerCase();
  const matchedKeywords = criteria.keywords.filter((keyword) => haystack.includes(keyword.toLowerCase()));
  return matchedKeywords.length > 0;
};

export const matchesThread = (thread: ThreadData, criteria: TaskCriteria): ThreadData | null => {
  const haystack = [
    thread.subject,
    thread.previewText,
    ...thread.participants,
    ...thread.messages.map((message) => message.bodyText)
  ]
    .join(" ")
    .toLowerCase();

  const matchedKeywords = criteria.keywords.filter((keyword) => haystack.includes(keyword.toLowerCase()));
  if (matchedKeywords.length === 0) {
    return null;
  }

  if (!matchesRecentDays(thread.timestamps, criteria.days)) {
    return null;
  }

  const participantsText = [...thread.participants, ...thread.to, ...thread.cc].join(" ");
  if (!includesText(participantsText, criteria.senderContains)) {
    return null;
  }

  if (!includesText(participantsText, criteria.recipientContains)) {
    return null;
  }

  return {
    ...thread,
    matchedKeywords
  };
};
