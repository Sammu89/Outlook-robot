import { SessionHandle } from "./session.js";
import { Logger } from "./logger.js";

export const logBrowserDisposition = async (
  session: SessionHandle,
  keepBrowserOpen: boolean,
  logger: Logger,
  reason: string
): Promise<void> => {
  if (!keepBrowserOpen) {
    return;
  }

  if (session.mode === "persistent") {
    if (session.reusedExistingBrowser) {
      await logger.info(`Leaving the existing Outlook browser window open: ${reason}`);
      return;
    }

    await logger.info(`Leaving the launched Outlook browser window open: ${reason}`);
  }
};

export const shouldCloseSession = (session: SessionHandle, keepBrowserOpen: boolean): boolean => {
  if (!keepBrowserOpen) {
    return true;
  }

  return session.mode !== "persistent";
};
