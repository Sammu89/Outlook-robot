import { Page } from "playwright";
import { AppConfig, ComposeMessageInput, RunOptions } from "../types.js";
import { Logger } from "../logger.js";
import { openSession } from "../session.js";
import { ensureOutlookLoaded, gotoOutlookHome } from "../outlook/navigation.js";
import { selectors } from "../outlook/selectors.js";
import { pauseBeforeClose } from "../browser-control.js";

const findVisibleSelector = async (page: Page, candidates: readonly string[]): Promise<string | null> => {
  for (const selector of candidates) {
    const locator = page.locator(selector).first();
    if (await locator.isVisible().catch(() => false)) {
      return selector;
    }
  }

  return null;
};

const ensureSendAllowed = (send: boolean, options: RunOptions): void => {
  if (!send) {
    return;
  }

  if (!options.allowSend || options.confirmSend !== "I_UNDERSTAND") {
    throw new Error("Sending is blocked. Use --send=true --allowSend=true --confirmSend=I_UNDERSTAND.");
  }
};

const fillAddressField = async (page: Page, selector: string, values: string[]): Promise<void> => {
  if (values.length === 0) {
    return;
  }

  const field = page.locator(selector).first();
  await field.click();
  for (const value of values) {
    await page.keyboard.type(value, { delay: 10 });
    await page.keyboard.press("Enter");
    await page.waitForTimeout(250);
  }
};

export const runComposeMessage = async (
  config: AppConfig,
  options: RunOptions,
  input: ComposeMessageInput,
  logger: Logger
): Promise<void> => {
  const session = await openSession(config, logger, options.mode);

  try {
    await gotoOutlookHome(session.page, config.baseUrl, logger);
    await ensureOutlookLoaded(session.page, logger);

    await session.page.keyboard.press("KeyN").catch(async () => {
      const selector = await findVisibleSelector(session.page, selectors.newMessageButton);
      if (!selector) {
        throw new Error("Unable to trigger Nouveau message.");
      }
      await session.page.locator(selector).first().click();
    });

    const modalSelector = await findVisibleSelector(session.page, selectors.composeModal);
    if (!modalSelector) {
      throw new Error("Compose modal did not open.");
    }
    await session.page.locator(modalSelector).first().waitFor({ state: "visible", timeout: 10_000 });

    const toSelector = await findVisibleSelector(session.page, selectors.composeToField);
    if (!toSelector) {
      throw new Error("Compose To field not found.");
    }
    await fillAddressField(session.page, toSelector, input.to);

    if (input.cc.length > 0) {
      const ccSelector = await findVisibleSelector(session.page, selectors.composeCcField);
      if (!ccSelector) {
        const ccToggle = await findVisibleSelector(session.page, selectors.composeCcToggle);
        if (ccToggle) {
          await session.page.locator(ccToggle).first().click();
        }
      }
      const composeCcSelector = await findVisibleSelector(session.page, selectors.composeCcField);
      if (!composeCcSelector) {
        throw new Error("Compose Cc field not found.");
      }
      await fillAddressField(session.page, composeCcSelector, input.cc);
    }

    const subjectSelector = await findVisibleSelector(session.page, selectors.composeSubjectField);
    if (!subjectSelector) {
      throw new Error("Compose subject field not found.");
    }
    await session.page.locator(subjectSelector).first().fill(input.subject);

    const editorSelector = await findVisibleSelector(session.page, selectors.composeEditor);
    if (!editorSelector) {
      throw new Error("Compose body editor not found.");
    }
    const editor = session.page.locator(editorSelector).first();
    await editor.click();
    await session.page.keyboard.type(input.body, { delay: 8 });

    ensureSendAllowed(input.send, options);

    if (input.send) {
      await logger.info(`Sending new message to ${input.to.join(", ")}`);
      await session.page.keyboard.press("ControlOrMeta+Enter");
      await session.page.waitForTimeout(1500);
    } else {
      await logger.info(`Drafting new message to ${input.to.join(", ")}`);
      await session.page.keyboard.press("ControlOrMeta+S").catch(() => undefined);
      await session.page.waitForTimeout(1500);
    }

    const resultPath = await logger.writeJsonResult("compose", {
      input: {
        ...input,
        body: input.body,
        send: input.send
      },
      action: input.send ? "sent" : "draft-saved"
    });
    await logger.info(`Wrote compose result to ${resultPath}`);
    await session.saveStorageState();
    await pauseBeforeClose(
      options.keepBrowserOpen && !session.reusedExistingBrowser,
      logger,
      "review the compose action"
    );
  } finally {
    await session.close();
  }
};
