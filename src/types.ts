export type SessionMode = "persistent" | "storageState";

export type ParsedArgs = {
  command: "setup-session" | "task" | "dry-run" | "inspect" | "compose";
  flags: Record<string, string | boolean>;
  positionals: string[];
};

export type TaskCriteria = {
  folder: string;
  query: string;
  keywords: string[];
  days?: number;
  senderContains?: string;
  recipientContains?: string;
  draftReply?: string;
  instruction?: string;
  action: "draft-reply" | "draft-reply-all";
};

export type ThreadMessage = {
  author?: string;
  timestamp?: string;
  bodyText: string;
};

export type ThreadData = {
  id: string;
  rowPreview: string;
  subject: string;
  participants: string[];
  to: string[];
  cc: string[];
  previewText: string;
  messages: ThreadMessage[];
  timestamps: string[];
  matchedKeywords: string[];
  rowMeta: {
    sender?: string;
    recipients?: string;
    timestampLabel?: string;
  };
  parser: "outlookjs" | "fallback";
};

export type AuditEntry = {
  threadId: string;
  subject: string;
  participants: string[];
  matchedKeywords: string[];
  action: "skipped" | "dry-run" | "draft-created" | "send-blocked" | "error";
  note?: string;
  draftText?: string;
  threadData?: ThreadData;
  error?: string;
};

export type AppConfig = {
  baseUrl: string;
  headless: boolean;
  slowMo: number;
  timeoutMs: number;
  navigationTimeoutMs: number;
  keepBrowserOpen: boolean;
  chromiumDebugPort: number;
  sessionMode: SessionMode;
  userDataDir: string;
  storageStatePath: string;
  outputDir: string;
  defaultFolder: string;
  defaultDays: number;
  defaultLimit: number;
  dryRun: boolean;
  reviewMode: boolean;
  allowSend: boolean;
  requireSendConfirmation: boolean;
  loginWaitMs: number;
  llmMode: string;
  llmApiUrl?: string;
  llmApiKey?: string;
  llmModel?: string;
  templateReply: string;
};

export type RunOptions = {
  mode: SessionMode;
  dryRun: boolean;
  review: boolean;
  limit: number;
  keepBrowserOpen: boolean;
  allowSend: boolean;
  confirmSend?: string;
  criteria: TaskCriteria;
};

export type ComposeMessageInput = {
  to: string[];
  cc: string[];
  subject: string;
  body: string;
  send: boolean;
};
