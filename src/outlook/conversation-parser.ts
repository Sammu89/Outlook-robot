import type { Page } from "playwright";

export type ConversationMessage = {
  author: string;
  timestamp: string;
  to: string[];
  cc: string[];
  bodyText: string;
  fingerprint: string;
};

export type ConversationThread = {
  subject: string;
  messages: ConversationMessage[];
};

const compact = (value: string): string => value.replace(/\s+/g, " ").trim();
const clean = (value: string): string => compact(value).replace(/^[^\p{L}\p{N}\[]+/u, "").trim();
const TIMESTAMP_PATTERN = /(Lun|Mar|Mer|Jeu|Ven|Sam|Dim)\s+\d{2}\/\d{2}\/\d{4}\s+\d{2}:\d{2}/u;
const BODY_START_PATTERN = /\b(Bonjour|Bonsoir|Salut)\b/i;
const BODY_END_PATTERNS = [
  /À très vite[,!]?/i,
  /Bien à toi[,!]?/i,
  /Bien cordialement[,!]?/i,
  /Cordialement[,!]?/i
];

const sanitizeBody = (value: string): string => {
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

const normalizeAuthor = (value: string): string => {
  const cleaned = clean(value);
  if (/^vous$/i.test(cleaned)) {
    return "Samuel LECA";
  }
  return cleaned;
};

export const parseVisibleConversation = async (page: Page): Promise<ConversationThread> => {
  const raw = await page.evaluate(`(() => {
    const text = (el) => (el?.textContent || '').replace(/\\s+/g, ' ').trim();
    const unique = (arr) => [...new Set(arr.filter(Boolean))];
    const subject =
      text(document.querySelector('#ConversationReadingPaneContainer [id$="_SUBJECT"]')) ||
      text(document.querySelector('[id^="CONV_"][id$="_SUBJECT"]')) ||
      '';

    const blocks = Array.from(document.querySelectorAll('#ConversationReadingPaneContainer .aVla3'));
    const messages = blocks.map((node) => {
      const author =
        text(node.querySelector('[id$="_FROM"] .OZZZK')) ||
        text(node.querySelector('.OZZZK')) ||
        '';

      const timeCandidates = Array.from(
        node.querySelectorAll('time, .AL_OM, [aria-label*="reçu"], [aria-label*="Received"]')
      ).map((el) => text(el)).filter(Boolean);

      const toRoot = node.querySelector('[id$="_TO"]');
      const ccRoot = node.querySelector('[id$="_CC"]');

      const recipientsFrom = (root) => {
        if (!root) return [];
        const scope = root.parentElement || root;
        return unique(
          Array.from(scope.querySelectorAll('span[class*="_EType_RECIPIENT_ENTITY"], span[aria-label][role="button"]'))
            .map((el) => text(el).replace(/;$/, '').trim())
            .filter(Boolean)
        );
      };

      const to = recipientsFrom(toRoot);
      const cc = recipientsFrom(ccRoot);

      const bodyNode =
        node.querySelector('.XbIp4.jmmB7.GNqVo.allowTextSelection') ||
        node.querySelector('.XbIp4.jmmB7') ||
        node;
      const bodyText = text(bodyNode);

      return {
        author,
        timestamp: timeCandidates[0] || '',
        to,
        cc,
        bodyText
      };
    });

    return { subject, messages };
  })()`) as {
    subject: string;
    messages: Array<{ author: string; timestamp: string; to: string[]; cc: string[]; bodyText: string }>;
  };

  const deduped = new Map<string, ConversationMessage>();

  for (const message of raw.messages) {
    const author = normalizeAuthor(message.author);
    let timestamp = compact(message.timestamp);
    const to = [...new Set(message.to.map(clean).filter(Boolean))];
    const cc = [...new Set(message.cc.map(clean).filter(Boolean))];
        let bodyText = sanitizeBody(message.bodyText);

    if (!timestamp) {
      const timestampMatch = bodyText.match(TIMESTAMP_PATTERN);
      if (timestampMatch) {
        timestamp = timestampMatch[0];
      }
    }

    if (author) {
      bodyText = bodyText.replace(new RegExp(`^[A-Z]{1,4}${author.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\$&")}`), "");
        bodyText = sanitizeBody(bodyText);
    }

    bodyText = bodyText.replace(/^(SL|NM|AB|CB)?Vous/iu, "");
    bodyText = bodyText.replace(/^[A-Z]{1,4}/u, "");
        bodyText = sanitizeBody(bodyText);

    if (timestamp) {
      bodyText = bodyText.replace(timestamp, "");
            bodyText = sanitizeBody(bodyText);
    }

    const bodyFingerprint = bodyText.slice(0, 160);
    const fingerprint = `${author}||${timestamp}||${bodyFingerprint}`;

    if (!author && !bodyText) {
      continue;
    }

    if (!deduped.has(fingerprint)) {
      deduped.set(fingerprint, {
        author,
        timestamp,
        to,
        cc,
        bodyText,
        fingerprint
      });
    }
  }

  return {
    subject: clean(raw.subject),
    messages: Array.from(deduped.values())
  };
};
