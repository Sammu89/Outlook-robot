import fs from "node:fs/promises";
import path from "node:path";
import { Browser, BrowserContext, chromium, Page } from "playwright";
import { AppConfig, SessionMode } from "./types.js";
import { Logger } from "./logger.js";

export type SessionHandle = {
  browser?: Browser;
  context: BrowserContext;
  page: Page;
  mode: SessionMode;
  reusedExistingBrowser: boolean;
  close: () => Promise<void>;
  saveStorageState: () => Promise<void>;
};

const ensureDir = async (targetPath: string): Promise<void> => {
  await fs.mkdir(targetPath, { recursive: true });
};

const configureContext = (context: BrowserContext, config: AppConfig): void => {
  context.setDefaultTimeout(config.timeoutMs);
  context.setDefaultNavigationTimeout(config.navigationTimeoutMs);
};

const connectToExistingPersistentBrowser = async (
  config: AppConfig,
  logger: Logger
): Promise<SessionHandle | null> => {
  const endpoint = `http://127.0.0.1:${config.chromiumDebugPort}`;

  try {
    const browser = await chromium.connectOverCDP(endpoint);
    const context = browser.contexts()[0];
    if (!context) {
      await browser.close().catch(() => undefined);
      return null;
    }

    configureContext(context, config);
    const page = context.pages()[0] ?? await context.newPage();
    await logger.info(`Attached to existing persistent Chromium session on port ${config.chromiumDebugPort}`);

    return {
      browser,
      context,
      page,
      mode: "persistent",
      reusedExistingBrowser: true,
      close: async () => {
        await logger.info("Detached from existing persistent Chromium session");
        await browser.close();
      },
      saveStorageState: async () => {
        await context.storageState({ path: config.storageStatePath });
        await logger.info(`Saved storage state to ${config.storageStatePath}`);
      }
    };
  } catch {
    return null;
  }
};

export const openSession = async (
  config: AppConfig,
  logger: Logger,
  mode: SessionMode
): Promise<SessionHandle> => {
  await ensureDir(config.userDataDir);
  await ensureDir(path.dirname(config.storageStatePath));

  if (mode === "persistent") {
    const attached = await connectToExistingPersistentBrowser(config, logger);
    if (attached) {
      return attached;
    }

    const context = await chromium.launchPersistentContext(config.userDataDir, {
      headless: config.headless,
      slowMo: config.slowMo,
      viewport: { width: 1440, height: 960 },
      args: [`--remote-debugging-port=${config.chromiumDebugPort}`]
    });

    configureContext(context, config);

    const page = context.pages()[0] ?? await context.newPage();
    await logger.info(`Opened persistent browser context using ${config.userDataDir} on debug port ${config.chromiumDebugPort}`);

    return {
      context,
      page,
      mode,
      reusedExistingBrowser: false,
      close: () => context.close(),
      saveStorageState: async () => {
        await context.storageState({ path: config.storageStatePath });
        await logger.info(`Saved storage state to ${config.storageStatePath}`);
      }
    };
  }

  const stateExists = await fs.access(config.storageStatePath).then(() => true).catch(() => false);
  if (!stateExists) {
    throw new Error(`Storage state file not found: ${config.storageStatePath}. Run setup-session first.`);
  }

  const browser = await chromium.launch({
    headless: config.headless,
    slowMo: config.slowMo
  });
  const context = await browser.newContext({
    storageState: config.storageStatePath,
    viewport: { width: 1440, height: 960 }
  });
  configureContext(context, config);
  const page = await context.newPage();
  await logger.info(`Opened storageState browser context using ${config.storageStatePath}`);

  return {
    browser,
    context,
    page,
    mode,
    reusedExistingBrowser: false,
    close: () => browser.close(),
    saveStorageState: async () => {
      await context.storageState({ path: config.storageStatePath });
      await logger.info(`Updated storage state at ${config.storageStatePath}`);
    }
  };
};
