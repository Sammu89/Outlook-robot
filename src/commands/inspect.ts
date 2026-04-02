import { AppConfig, RunOptions } from "../types.js";
import { Logger } from "../logger.js";
import { openSession } from "../session.js";
import { ensureOutlookLoaded, gotoOutlookHome } from "../outlook/navigation.js";
import { parseOpenedThread } from "../outlook/parser.js";
import { logBrowserDisposition, shouldCloseSession } from "../browser-control.js";

export const runInspect = async (config: AppConfig, options: RunOptions, logger: Logger): Promise<void> => {
  const session = await openSession(config, logger, options.mode);

  try {
    await gotoOutlookHome(session.page, config.baseUrl, logger);
    await ensureOutlookLoaded(session.page, logger);
    const parsed = await parseOpenedThread(session.page, "current-thread");
    const resultPath = await logger.writeJsonResult("inspect", parsed);
    console.log(JSON.stringify(parsed, null, 2));
    await logger.info(`Wrote inspect result to ${resultPath}`);
    await session.saveStorageState();
    await logBrowserDisposition(session, options.keepBrowserOpen, logger, "inspect the opened Outlook thread");
  } finally {
    if (shouldCloseSession(session, options.keepBrowserOpen)) {
      await session.close();
    }
  }
};
