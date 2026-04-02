import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { Locator, Page } from "playwright";
import { selectors } from "./selectors.js";
import { ThreadData } from "../types.js";
import { Logger } from "../logger.js";

const findVisibleSelector = async (page: Page, candidates: readonly string[]): Promise<string | null> => {
  for (const selector of candidates) {
    const locator = page.locator(selector).first();
    if (await locator.isVisible().catch(() => false)) {
      return selector;
    }
  }

  return null;
};

const findVisibleLocator = async (page: Page, candidates: readonly string[]): Promise<Locator | null> => {
  for (const selector of candidates) {
    const locator = page.locator(selector).first();
    if (await locator.isVisible().catch(() => false)) {
      return locator;
    }
  }

  return null;
};

const validateSendAllowed = (allowSend: boolean, confirmSend?: string): void => {
  if (!allowSend) {
    return;
  }

  if (confirmSend !== "I_UNDERSTAND") {
    throw new Error("Send is blocked. To allow sending, pass both --allowSend=true and --confirmSend=I_UNDERSTAND.");
  }
};

export const createReplyDraft = async (
  page: Page,
  logger: Logger,
  thread: ThreadData,
  draftText: string,
  replyMode: "reply" | "replyAll",
  reviewMode: boolean,
  allowSend: boolean,
  confirmSend?: string
): Promise<void> => {
  validateSendAllowed(allowSend, confirmSend);

  if ((thread.to.length + thread.cc.length + thread.participants.length) === 0) {
    throw new Error("Recipients are not visible in the opened thread. Refusing to draft.");
  }

  const replySelector = await findVisibleSelector(
    page,
    replyMode === "replyAll" ? selectors.replyAllButton : selectors.replyButton
  );
  if (!replySelector) {
    throw new Error(`${replyMode === "replyAll" ? "Reply all" : "Reply"} button is not visible.`);
  }

  await page.locator(replySelector).first().click();
  const composeModal = await findVisibleLocator(page, selectors.composeModal);
  if (!composeModal) {
    throw new Error("Compose modal did not appear after triggering reply.");
  }
  await composeModal.waitFor({ state: "visible", timeout: 10_000 });

  const editorSelector = await findVisibleSelector(page, selectors.composeEditor);
  if (!editorSelector) {
    throw new Error("Compose editor did not appear inside the reply modal.");
  }

  const editor = page.locator(editorSelector).first();
  await editor.click();
  await page.keyboard.press("ControlOrMeta+A").catch(() => undefined);
  await page.keyboard.press("Backspace").catch(() => undefined);
  await editor.evaluate((node, value) => {
    if (node instanceof HTMLElement) {
      node.focus();
      if ("value" in node) {
        (node as HTMLInputElement | HTMLTextAreaElement).value = "";
      } else {
        node.textContent = "";
      }
    }
  }, "");
  await editor.type(draftText, { delay: 8 });
  await logger.info(`Inserted ${replyMode === "replyAll" ? "reply-all" : "reply"} draft text for thread ${thread.id}`);

  if (reviewMode) {
    const rl = readline.createInterface({ input, output });
    await rl.question(`Review mode active for "${thread.subject}". Press Enter to continue and save draft.`);
    rl.close();
  }

  await page.keyboard.press("ControlOrMeta+S").catch(() => undefined);
  await page.waitForTimeout(1_500);
  await logger.info(`Draft save shortcut triggered for thread ${thread.id}`);
};
