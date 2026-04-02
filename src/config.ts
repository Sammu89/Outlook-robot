import dotenv from "dotenv";
import path from "node:path";
import { TaskCriteria, ParsedArgs, AppConfig, RunOptions, SessionMode, ComposeMessageInput } from "./types.js";

dotenv.config();

const boolFrom = (value: string | undefined, fallback: boolean): boolean => {
  if (value === undefined) {
    return fallback;
  }

  return ["1", "true", "yes", "on"].includes(value.toLowerCase());
};

const numberFrom = (value: string | undefined, fallback: number): number => {
  if (!value) {
    return fallback;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const normalizeMode = (value: string | undefined): SessionMode =>
  value === "storageState" ? "storageState" : "persistent";

export const loadConfig = (): AppConfig => ({
  baseUrl: process.env.OUTLOOK_BASE_URL ?? "https://outlook.office.com/mail/",
  headless: boolFrom(process.env.PLAYWRIGHT_HEADLESS, false),
  slowMo: numberFrom(process.env.PLAYWRIGHT_SLOW_MO, 150),
  timeoutMs: numberFrom(process.env.PLAYWRIGHT_TIMEOUT_MS, 30_000),
  navigationTimeoutMs: numberFrom(process.env.PLAYWRIGHT_NAVIGATION_TIMEOUT_MS, 45_000),
  keepBrowserOpen: boolFrom(process.env.KEEP_BROWSER_OPEN, true),
  chromiumDebugPort: numberFrom(process.env.CHROMIUM_DEBUG_PORT, 9222),
  sessionMode: normalizeMode(process.env.SESSION_MODE),
  userDataDir: path.resolve(process.cwd(), process.env.USER_DATA_DIR ?? "./user-data"),
  storageStatePath: path.resolve(process.cwd(), process.env.STORAGE_STATE_PATH ?? "./state/outlook-storage.json"),
  outputDir: path.resolve(process.cwd(), process.env.OUTPUT_DIR ?? "./output"),
  defaultFolder: process.env.DEFAULT_FOLDER ?? "sentitems",
  defaultDays: numberFrom(process.env.DEFAULT_DAYS, 30),
  defaultLimit: numberFrom(process.env.DEFAULT_LIMIT, 10),
  dryRun: boolFrom(process.env.DRY_RUN, true),
  reviewMode: boolFrom(process.env.REVIEW_MODE, false),
  allowSend: boolFrom(process.env.ALLOW_SEND, false),
  requireSendConfirmation: boolFrom(process.env.REQUIRE_SEND_CONFIRMATION, false),
  loginWaitMs: numberFrom(process.env.OUTLOOK_LOGIN_WAIT_MS, 0),
  llmMode: process.env.LLM_MODE ?? "template",
  llmApiUrl: process.env.LLM_API_URL,
  llmApiKey: process.env.LLM_API_KEY,
  llmModel: process.env.LLM_MODEL,
  templateReply: process.env.TEMPLATE_REPLY ?? "Obrigado. O pagamento está em processamento."
});

export const parseCliArgs = (argv: string[]): ParsedArgs => {
  const [commandRaw, ...rest] = argv;
  const command = (commandRaw ?? "task") as ParsedArgs["command"];
  const flags: Record<string, string | boolean> = {};
  const positionals: string[] = [];

  for (const token of rest) {
    if (token.startsWith("--")) {
      const trimmed = token.slice(2);
      const [key, ...valueParts] = trimmed.split("=");
      if (valueParts.length === 0) {
        flags[key] = true;
      } else {
        flags[key] = valueParts.join("=");
      }
      continue;
    }

    positionals.push(token);
  }

  if (!["setup-session", "task", "dry-run", "inspect", "compose"].includes(command)) {
    throw new Error(`Unknown command: ${command}`);
  }

  return { command, flags, positionals };
};

const splitEmails = (value: string | undefined): string[] =>
  (value ?? "")
    .split(/[;,]/)
    .map((item) => item.trim())
    .filter(Boolean);

const decodeEscapedText = (value: string): string =>
  value
    .replace(/\\r\\n/g, "\n")
    .replace(/\\n/g, "\n")
    .replace(/\\t/g, "\t");

const keywordsFromQuery = (query: string): string[] =>
  query
    .split(/[,\n]/)
    .flatMap((part) => part.split(/\s+(?:and|e)\s+/i))
    .map((value) => value.trim())
    .filter(Boolean);

const detectActionFromInstruction = (instruction: string): TaskCriteria["action"] => {
  const lowered = instruction.toLowerCase();
  if (
    lowered.includes("reply all")
    || lowered.includes("répondre à tous")
    || lowered.includes("responder a todos")
  ) {
    return "draft-reply-all";
  }

  if (
    lowered.includes("reply")
    || lowered.includes("répondre")
    || lowered.includes("responder")
  ) {
    return "draft-reply";
  }

  return "draft-reply-all";
};

const detectFolderFromInstruction = (instruction: string, fallback: string): string => {
  const lowered = instruction.toLowerCase();
  if (lowered.includes("nouveau ortho")) {
    return "Nouveau Ortho";
  }
  if (lowered.includes("éléments envoyés") || lowered.includes("elements envoyes") || lowered.includes("sent items") || lowered.includes("sent")) {
    return "sentitems";
  }
  if (lowered.includes("boîte de réception") || lowered.includes("boite de reception") || lowered.includes("inbox")) {
    return "inbox";
  }
  if (lowered.includes("brouillons") || lowered.includes("drafts")) {
    return "drafts";
  }
  return fallback;
};

export const parseInstruction = (instruction: string, config: AppConfig): TaskCriteria => {
  const folder = detectFolderFromInstruction(instruction, config.defaultFolder);
  const lowered = instruction.toLowerCase();
  const daysMatch = lowered.match(/last\s+(\d+)\s+days?/i) ?? lowered.match(/ultim[oa]s?\s+(\d+)\s+dias?/i);
  const aboutMatch = instruction.match(/about\s+(.+?)(?:\s+from\s+the\s+last|\s+and\s+draft|\s*$)/i)
    ?? instruction.match(/sobre\s+(.+?)(?:\s+dos?\s+ultim[oa]s?|\s+e\s+rascunh|\s*$)/i);
  const sayingMatch = instruction.match(/saying\s+(.+)$/i) ?? instruction.match(/dizendo\s+(.+)$/i);
  const query = (aboutMatch?.[1] ?? "").trim() || "accounts payable";

  return {
    folder,
    query,
    keywords: keywordsFromQuery(query),
    days: daysMatch ? Number(daysMatch[1]) : config.defaultDays,
    draftReply: sayingMatch?.[1]?.trim(),
    instruction,
    action: detectActionFromInstruction(instruction)
  };
};

export const buildRunOptions = (args: ParsedArgs, config: AppConfig): RunOptions => {
  const mode = normalizeMode(String(args.flags.mode ?? config.sessionMode));
  const dryRun = args.command === "dry-run" ? true : boolFrom(String(args.flags.dryRun ?? config.dryRun), config.dryRun);
  const review = boolFrom(String(args.flags.review ?? config.reviewMode), config.reviewMode);
  const limit = numberFrom(String(args.flags.limit ?? config.defaultLimit), config.defaultLimit);
  const keepBrowserOpen = boolFrom(String(args.flags.keepBrowserOpen ?? config.keepBrowserOpen), config.keepBrowserOpen);
  const allowSend = boolFrom(String(args.flags.allowSend ?? config.allowSend), config.allowSend);
  const confirmSend = typeof args.flags.confirmSend === "string" ? args.flags.confirmSend : undefined;

  let criteria: TaskCriteria;

  if (typeof args.flags.instruction === "string") {
    criteria = parseInstruction(args.flags.instruction, config);
  } else {
    const query = typeof args.flags.query === "string" ? args.flags.query : "accounts payable";
    criteria = {
      folder: typeof args.flags.folder === "string" ? args.flags.folder : config.defaultFolder,
      query,
      keywords: keywordsFromQuery(query),
      days: typeof args.flags.days === "string" ? numberFrom(args.flags.days, config.defaultDays) : config.defaultDays,
      senderContains: typeof args.flags.senderContains === "string" ? args.flags.senderContains : undefined,
      recipientContains: typeof args.flags.recipientContains === "string" ? args.flags.recipientContains : undefined,
      draftReply: typeof args.flags.draftReply === "string" ? args.flags.draftReply : undefined,
      action: String(args.flags.replyMode ?? "replyAll") === "reply" ? "draft-reply" : "draft-reply-all"
    };
  }

  return {
    mode,
    dryRun,
    review,
    limit,
    keepBrowserOpen,
    allowSend,
    confirmSend,
    criteria
  };
};

export const buildComposeMessageInput = (args: ParsedArgs): ComposeMessageInput => {
  const to = splitEmails(typeof args.flags.to === "string" ? args.flags.to : "");
  const cc = splitEmails(typeof args.flags.cc === "string" ? args.flags.cc : "");
  const subject = typeof args.flags.subject === "string" ? decodeEscapedText(args.flags.subject) : "Ajouter un objet";
  const body = typeof args.flags.body === "string" ? decodeEscapedText(args.flags.body) : "";
  const send = String(args.flags.send ?? "false") === "true";

  if (to.length === 0) {
    throw new Error("Compose requires at least one recipient via --to=\"name@example.com\"");
  }

  if (!body.trim()) {
    throw new Error("Compose requires a message body via --body=\"...\"");
  }

  return { to, cc, subject, body, send };
};
