import { Page } from "playwright";
import { ThreadData, ThreadMessage } from "../types.js";
import { selectors } from "./selectors.js";
import { parseThreadWithOutlookJs } from "./outlookjs.js";

const compact = (value: string): string => value.replace(/\s+/g, " ").trim();
const cleanText = (value: string): string => compact(value).replace(/^[^\p{L}\p{N}\[]+/u, "").trim();
const looksLikeEmail = (value: string): boolean => /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(value);
const resolvedContactCache = new Map<string, string>();
const BODY_START_PATTERN = /\b(Bonjour|Bonsoir|Salut)\b/i;
const BODY_END_PATTERNS = [
  /À très vite[,!]?/i,
  /Bien à toi[,!]?/i,
  /Bien cordialement[,!]?/i,
  /Cordialement[,!]?/i
];

const sanitizeMessageBody = (value: string): string => {
  let text = value
    .replace(/@font-face[\s\S]*?(?=\b(Bonjour|Bonsoir|Salut)\b)/i, "")
    .replace(/\.rps_[\s\S]*?(?=\b(Bonjour|Bonsoir|Salut)\b)/i, "")
    .replace(/Tout enregistrer dans OneDrive[\s\S]*?(?=\b(Bonjour|Bonsoir|Salut)\b)/i, "")
    .replace(/Télécharger tout[\s\S]*?(?=\b(Bonjour|Bonsoir|Salut)\b)/i, "");

  const startMatch = text.match(BODY_START_PATTERN);
  if (startMatch?.index !== undefined) {
    text = text.slice(startMatch.index);
  }

  for (const pattern of BODY_END_PATTERNS) {
    const match = text.match(pattern);
    if (match?.index !== undefined) {
      text = text.slice(0, match.index + match[0].length);
      break;
    }
  }

  return compact(text);
};
const normalizeResolvedContact = (name: string, email: string): string => {
  const trimmedName = cleanText(name);
  const trimmedEmail = cleanText(email).replace(/^mailto:/i, "");
  if (!trimmedName || !trimmedEmail) {
    return trimmedName || trimmedEmail;
  }
  return trimmedEmail;
};

const extractEmailFromVisibleCard = async (page: Page): Promise<string | null> => page.evaluate(() => {
  const emailPattern = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
  const buttonWithAria = Array.from(document.querySelectorAll('button[aria-label], [role="button"][aria-label]'))
    .find((element) => /Adresse de courrier/i.test(element.getAttribute("aria-label") ?? ""));
  const ariaLabel = buttonWithAria?.getAttribute("aria-label") ?? "";
  const ariaMatch = ariaLabel.match(emailPattern);
  if (ariaMatch) {
    return ariaMatch[0];
  }

  const contentLine = Array.from(document.querySelectorAll("span, div"))
    .find((element) => {
      const node = element as HTMLElement;
      const style = window.getComputedStyle(node);
      const rect = node.getBoundingClientRect();
      const text = (node.textContent ?? "").replace(/\s+/g, " ").trim();
      return style.visibility !== "hidden" && style.display !== "none" && rect.width > 0 && rect.height > 0 && emailPattern.test(text);
    });
  const contentLineText = (contentLine?.textContent ?? "").replace(/\s+/g, " ").trim();
  const contentLineMatch = contentLineText.match(emailPattern);
  if (contentLineMatch) {
    return contentLineMatch[0];
  }

  const visibleElements = Array.from(document.querySelectorAll("body *"))
    .filter((element) => {
      const node = element as HTMLElement;
      const style = window.getComputedStyle(node);
      const rect = node.getBoundingClientRect();
      return style.visibility !== "hidden" && style.display !== "none" && rect.width > 0 && rect.height > 0;
    });

  for (const element of visibleElements) {
    const text = (element.textContent ?? "").replace(/\s+/g, " ").trim();
    if (!/Adresse de courrier/i.test(text)) {
      continue;
    }

    const match = text.match(emailPattern);
    if (match) {
      return match[0];
    }

    const parentText = (element.parentElement?.textContent ?? "").replace(/\s+/g, " ").trim();
    const parentMatch = parentText.match(emailPattern);
    if (parentMatch) {
      return parentMatch[0];
    }
  }

  const bodyText = document.body.innerText.replace(/\s+/g, " ").trim();
  const globalMatch = bodyText.match(/Adresse de courrier[^A-Z0-9._%+-]*([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})/i);
  return globalMatch?.[1] ?? null;
});

const resolveContactCardEmail = async (page: Page, name: string): Promise<string | null> => {
  const trimmedName = cleanText(name);
  if (!trimmedName || looksLikeEmail(trimmedName)) {
    return looksLikeEmail(trimmedName) ? trimmedName : null;
  }

  const readingPaneSelector = selectors.readingPane[0] ?? "#ConversationReadingPaneContainer";
  const candidates = [
    page.locator(`${readingPaneSelector} [role="button"]`).filter({ hasText: trimmedName }).first(),
    page.locator(`${readingPaneSelector} button`).filter({ hasText: trimmedName }).first(),
    page.locator(`${readingPaneSelector} span`).filter({ hasText: trimmedName }).first(),
    page.locator(`${readingPaneSelector} div`).filter({ hasText: trimmedName }).first()
  ];

  for (const candidate of candidates) {
    if (!await candidate.isVisible().catch(() => false)) {
      continue;
    }

    await candidate.click({ timeout: 5_000 }).catch(() => undefined);
    await page.waitForTimeout(750);
    const email = await extractEmailFromVisibleCard(page);
    await page.keyboard.press("Escape").catch(() => undefined);
    await page.waitForTimeout(250);
    if (email) {
      return email;
    }
  }

  return null;
};

const enrichContacts = async (page: Page, thread: ThreadData): Promise<ThreadData> => {
  const resolveEntry = async (value: string): Promise<string> => {
    const cleaned = cleanText(value);
    if (!cleaned || looksLikeEmail(cleaned) || /<[^>]+>/.test(cleaned)) {
      return cleaned;
    }

    if (resolvedContactCache.has(cleaned)) {
      return normalizeResolvedContact(cleaned, resolvedContactCache.get(cleaned) ?? cleaned);
    }

    const resolved = await resolveContactCardEmail(page, cleaned);
    if (!resolved) {
      resolvedContactCache.set(cleaned, cleaned);
      return cleaned;
    }

    resolvedContactCache.set(cleaned, resolved);
    return normalizeResolvedContact(cleaned, resolved);
  };

  const resolveEntries = async (values: string[]): Promise<string[]> => {
    const resolved: string[] = [];
    for (const value of values) {
      const entry = await resolveEntry(value);
      if (entry) {
        resolved.push(entry);
      }
    }
    return resolved;
  };

  return {
    ...thread,
    participants: await resolveEntries(thread.participants),
    to: await resolveEntries(thread.to),
    cc: await resolveEntries(thread.cc)
  };
};

export const parseOpenedThread = async (page: Page, rowId: string, rowPreview = ""): Promise<ThreadData> => {
  const outlookJsParsed = await parseThreadWithOutlookJs(page, rowId, rowPreview).catch(() => null);
  if (outlookJsParsed) {
    return enrichContacts(page, outlookJsParsed);
  }

  await page.waitForTimeout(1_000);

  const data = await page.evaluate(`(() => {
    const textOf = (element) => (element?.textContent ?? "").replace(/\\s+/g, " ").trim();
    const splitNames = (value) =>
      value
        .split(/[;,]/)
        .map((item) => item.replace(/^[:\s+]+/, '').replace(/^À\s*/i, '').replace(/^Cc\s*/i, '').trim())
        .filter(Boolean);

    const readingPane =
      document.querySelector('#ConversationReadingPaneContainer') ||
      document.querySelector('[data-app-section="ReadingPane"]') ||
      document.querySelector('[aria-label*="Volet de lecture"]') ||
      document.querySelector('[role="main"]');
    const subjectNode =
      document.querySelector('#ConversationReadingPaneContainer [id$="_SUBJECT"]') ||
      document.querySelector('[role="heading"][aria-level="1"]') ||
      document.querySelector('[data-testid="message-subject"]') ||
      document.querySelector('h1') ||
      document.querySelector('.adPpR.mJflQ.allowTextSelection') ||
      document.querySelector('[aria-label*="Objet"]') ||
      document.querySelector('[aria-label*="Subject"]') ||
      document.querySelector('[role="heading"]');
    const focusedMail =
      document.querySelector('#focused') ||
      document.querySelector('[aria-label="Courrier électronique"]') ||
      readingPane;
    const senderNode =
      document.querySelector('#focused [id$="_FROM"] .OZZZK') ||
      document.querySelector('#focused [id$="_FROM"]') ||
      document.querySelector('.OZZZK');
    const recipientWell =
      document.querySelector('#focused [data-testid="RecipientWell"]') ||
      document.querySelector('[data-testid="RecipientWell"]');
    const toNode =
      document.querySelector('#focused [id$="_TO"]') ||
      document.querySelector('[id$="_TO"]');
    const ccNode =
      document.querySelector('#focused [id$="_CC"]') ||
      document.querySelector('[id$="_CC"]');
    const bodyNode =
      document.querySelector('#focused .XbIp4.jmmB7.GNqVo.allowTextSelection') ||
      document.querySelector('#focused .XbIp4.jmmB7.customScrollBar.GNqVo.allowTextSelection') ||
      document.querySelector('#focused .XbIp4.jmmB7') ||
      document.querySelector('#focused .aVla3 .XbIp4') ||
      document.querySelector('[data-app-section="ConversationContainer"] .XbIp4') ||
      document.querySelector('#focused .aVla3');
    const parseRecipientEntities = (root) => {
      if (!root) return [];
      const scope = root.parentElement || root;
      const values = Array.from(
        scope.querySelectorAll('span[class*="_EType_RECIPIENT_ENTITY"], span[aria-label][role="button"]')
      )
        .map((node) => textOf(node).replace(/;$/, '').trim())
        .filter(Boolean);
      return Array.from(new Set(values));
    };
    const parseAriaRecipients = (value) =>
      splitNames(
        value
          .replace(/^À\\s*[: ]/i, '')
          .replace(/^To\\s*[: ]/i, '')
          .replace(/^Cc\\s*[: ]/i, '')
      );
    const toEntityRecipients = parseRecipientEntities(toNode);
    const ccEntityRecipients = parseRecipientEntities(ccNode);
    const toRecipients =
      toEntityRecipients.length > 0
        ? toEntityRecipients
        : parseAriaRecipients((toNode && toNode.parentElement?.querySelector('[aria-label^="À"]')?.getAttribute('aria-label')) || '');
    const ccRecipients =
      ccEntityRecipients.length > 0
        ? ccEntityRecipients
        : parseAriaRecipients((ccNode && ccNode.parentElement?.querySelector('[aria-label^="Cc"]')?.getAttribute('aria-label')) || '');

    const bodyNodes = Array.from(
      document.querySelectorAll(
        '#focused [data-testid="message-body"], #focused [aria-label*="Message body"], #focused [aria-label*="Corps du message"], #focused .XbIp4, #focused [dir="auto"]'
      )
    );
    const messageArticles = Array.from(document.querySelectorAll('article, [role="article"], [data-convid]'));
    const participantSource =
      textOf(senderNode) ||
      textOf(document.querySelector('[aria-label*="Participants"]')) ||
      textOf(document.querySelector('[title*="Participants"]')) ||
      textOf(document.querySelector('[data-testid="participants"]'));
    const toSource =
      textOf(toNode) ||
      textOf(document.querySelector('[aria-label^="To"]')) ||
      textOf(document.querySelector('[aria-label^="À"]')) ||
      textOf(document.querySelector('[data-testid="recipients-to"]'));
    const ccSource =
      textOf(ccNode) ||
      textOf(document.querySelector('[aria-label^="Cc"]')) ||
      textOf(document.querySelector('[data-testid="recipients-cc"]'));

    const messages = (bodyNodes.length ? bodyNodes : messageArticles)
      .map((node) => {
        const article = node.closest('article, [role="article"]') || node;
        const author =
          textOf(article.querySelector('[data-testid="message-author"]')) ||
          textOf(article.querySelector('[aria-label*="From"]')) ||
          textOf(article.querySelector('button[title], [title]'));
        const timestamp =
          textOf(article.querySelector('time')) ||
          textOf(article.querySelector('[data-testid="message-timestamp"]')) ||
          textOf(article.querySelector('[aria-label*="Received"]'));
        const bodyText = textOf(node);
        return bodyText ? { author, timestamp, bodyText } : null;
      })
      .filter(Boolean);

    const previewText = textOf(readingPane);
    const messageBodyText = textOf(bodyNode);
    const timestamps = Array.from(document.querySelectorAll('time'))
      .map((node) => textOf(node))
      .filter(Boolean);

    return {
      subject: textOf(subjectNode),
      participants: splitNames(participantSource),
      to: toRecipients.length ? toRecipients : splitNames(toSource.replace(/^to\\s*/i, "").replace(/^à\\s*/i, "")),
      cc: ccRecipients.length ? ccRecipients : splitNames(ccSource.replace(/^cc\\s*/i, "")),
      sender: textOf(senderNode),
      recipientWell: textOf(recipientWell),
      previewText,
      messageBodyText,
      focusedMailText: textOf(focusedMail),
      messages,
      timestamps
    };
  })()`) as {
    subject: string;
    participants: string[];
    to: string[];
    cc: string[];
    sender: string;
    recipientWell: string;
    previewText: string;
    messageBodyText: string;
    focusedMailText: string;
    messages: ThreadMessage[];
    timestamps: string[];
  };

  const subject = cleanText(data.subject) || cleanText(rowPreview);
  const participants = Array.from(new Set([cleanText(data.sender), ...data.participants.map(cleanText)].filter(Boolean)));
  const fallbackBodyText = sanitizeMessageBody(
    data.messageBodyText
    || data.focusedMailText
      .replace(subject, "")
      .replace(cleanText(data.sender), "")
      .replace(cleanText(data.recipientWell), "")
  );
  const fallbackMessages = data.messages.length > 0 ? data.messages : [{
    author: cleanText(data.sender),
    timestamp: data.timestamps[0] ? compact(data.timestamps[0]) : "",
    bodyText: fallbackBodyText
  }];

  const thread: ThreadData = {
    id: rowId,
    rowPreview,
    subject,
    participants,
    to: data.to.map(cleanText).filter(Boolean),
    cc: data.cc.map(cleanText).filter(Boolean),
    previewText: compact(data.previewText),
    messages: fallbackMessages.map((message) => ({
      author: cleanText(message.author ?? ""),
      timestamp: compact(message.timestamp ?? ""),
      bodyText: sanitizeMessageBody(message.bodyText)
    })),
    timestamps: data.timestamps.map(compact),
    matchedKeywords: [],
    rowMeta: {},
    parser: "fallback"
  };

  return enrichContacts(page, thread);
};
