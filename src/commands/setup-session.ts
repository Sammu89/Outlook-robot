import { AppConfig } from "../types.js";
import { Logger } from "../logger.js";
import { openSession } from "../session.js";
import { ensureOutlookLoaded, gotoOutlookHome } from "../outlook/navigation.js";
import { logBrowserDisposition, shouldCloseSession } from "../browser-control.js";

export const runSetupSession = async (config: AppConfig, logger: Logger): Promise<void> => {
  const session = await openSession(config, logger, "persistent");

  try {
    await gotoOutlookHome(session.page, config.baseUrl, logger);
  } catch {
    await logger.warn("Mailbox UI not ready yet. Complete manual login in the opened browser window.");
    if (config.loginWaitMs > 0) {
      await session.page.waitForTimeout(config.loginWaitMs);
    } else {
      await session.page.waitForTimeout(60_000);
    }
    await ensureOutlookLoaded(session.page, logger);
  }

  await session.saveStorageState();
  await logger.info("Session setup completed. Future runs can reuse the persistent profile or storage state.");
  await logBrowserDisposition(session, config.keepBrowserOpen, logger, "manual inspection after setup-session");
  if (shouldCloseSession(session, config.keepBrowserOpen)) {
    await session.close();
  }
};
