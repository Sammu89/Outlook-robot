import fs from "node:fs/promises";
import path from "node:path";
import { Page } from "playwright";
import { ThreadData, ThreadMessage } from "../types.js";

type OutlookJsEmail = {
  id?: string;
  subject?: string;
  from?: { name?: string; address?: string };
  to?: Array<{ name?: string; address?: string }>;
  cc?: Array<{ name?: string; address?: string }>;
  contentHtml?: string;
  timestamp?: number;
  sentAt?: number;
};

type OutlookJsThread = {
  thread_id?: string;
  emails?: OutlookJsEmail[];
};

let cachedOutlookJsSource: string | null = null;

const compact = (value: string): string => value.replace(/\s+/g, " ").trim();

const htmlToText = (value: string): string =>
  compact(
    value
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/gi, " ")
  );

const normalizePeople = (people: Array<{ name?: string; address?: string }> | undefined): string[] =>
  (people ?? [])
    .map((person) => compact(person.name || person.address || ""))
    .filter(Boolean);

const normalizeTimestamp = (value: number | undefined): string | undefined => {
  if (!value) {
    return undefined;
  }

  const timestampMs = value < 10_000_000_000 ? value * 1000 : value;
  const date = new Date(timestampMs);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
};

const loadOutlookJsSource = async (): Promise<string> => {
  if (cachedOutlookJsSource) {
    return cachedOutlookJsSource;
  }

  const vendorPath = path.resolve(process.cwd(), "vendor/outlookjs/outlook.js");
  const raw = await fs.readFile(vendorPath, "utf8");
  cachedOutlookJsSource = raw.replace("export class outlookJS", "class outlookJS")
    + "\nwindow.OutlookJS = outlookJS;";
  return cachedOutlookJsSource;
};

export const ensureOutlookJsLoaded = async (page: Page): Promise<void> => {
  const hasJQuery = await page.evaluate(() => Boolean((window as Window & { jQuery?: unknown }).jQuery)).catch(() => false);
  if (!hasJQuery) {
    const jqueryPath = path.resolve(process.cwd(), "node_modules/jquery/dist/jquery.min.js");
    await page.addScriptTag({ path: jqueryPath });
  }

  const hasLibrary = await page.evaluate(() => Boolean((window as Window & { OutlookJS?: unknown }).OutlookJS)).catch(() => false);
  if (!hasLibrary) {
    const source = await loadOutlookJsSource();
    await page.addScriptTag({ content: source });
  }
};

export const parseThreadWithOutlookJs = async (
  page: Page,
  rowId: string,
  rowPreview = ""
): Promise<ThreadData | null> => {
  await ensureOutlookJsLoaded(page);

  const parsed = await page.evaluate(`
    (() => {
      const win = window;
      if (!win.OutlookJS) {
        return null;
      }
      if (!win.__outlookJsInstance) {
        win.__outlookJsInstance = new win.OutlookJS(win.jQuery);
      }
      return win.__outlookJsInstance.parseThreadFromDom();
    })()
  `);

  const thread = parsed as OutlookJsThread | null;
  if (!thread?.emails?.length) {
    return null;
  }

  const subject = compact(thread.emails.find((email) => email.subject)?.subject ?? "");
  const participants = Array.from(
    new Set(thread.emails.map((email) => compact(email.from?.name || email.from?.address || "")).filter(Boolean))
  );
  const to = Array.from(new Set(thread.emails.flatMap((email) => normalizePeople(email.to))));
  const cc = Array.from(new Set(thread.emails.flatMap((email) => normalizePeople(email.cc))));
  const messages: ThreadMessage[] = thread.emails.map((email) => ({
    author: compact(email.from?.name || email.from?.address || ""),
    timestamp: normalizeTimestamp(email.timestamp ?? email.sentAt),
    bodyText: htmlToText(email.contentHtml ?? "")
  }));
  const previewText = compact(messages.map((message) => message.bodyText).join(" "));
  const timestamps = messages.map((message) => message.timestamp).filter(Boolean) as string[];

  return {
    id: thread.thread_id || rowId,
    rowPreview,
    subject,
    participants,
    to,
    cc,
    previewText,
    messages,
    timestamps,
    matchedKeywords: [],
    rowMeta: {},
    parser: "outlookjs"
  };
};
