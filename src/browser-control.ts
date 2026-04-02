import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { Logger } from "./logger.js";

export const pauseBeforeClose = async (enabled: boolean, logger: Logger, reason: string): Promise<void> => {
  if (!enabled) {
    return;
  }

  await logger.info(`Browser kept open: ${reason}`);
  const rl = readline.createInterface({ input, output });
  try {
    await rl.question("Outlook will stay open. Press Enter here when you want the browser session to close. ");
  } finally {
    rl.close();
  }
};
