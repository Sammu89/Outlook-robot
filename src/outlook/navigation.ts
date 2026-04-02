import { Locator, Page } from "playwright";
import { selectors } from "./selectors.js";
import { Logger } from "../logger.js";

const firstVisible = async (page: Page, selectorList: readonly string[], timeout = 5000): Promise<Locator | null> => {
  for (const selector of selectorList) {
    const locator = page.locator(selector).first();
    try {
      await locator.waitFor({ state: "visible", timeout });
      return locator;
    } catch {
      continue;
    }
  }

  return null;
};

export const ensureOutlookLoaded = async (page: Page, logger: Logger): Promise<void> => {
  await page.waitForLoadState("domcontentloaded");
  const ready = await firstVisible(page, selectors.shellReady, 20_000);
  if (!ready) {
    throw new Error("Outlook mailbox UI did not become ready.");
  }

  await logger.info("Outlook mailbox UI is ready");
};

export const gotoOutlookHome = async (page: Page, baseUrl: string, logger: Logger): Promise<void> => {
  await logger.info(`Navigating to ${baseUrl}`);
  await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
  await ensureOutlookLoaded(page, logger);
};

const normalizeFolderName = (value: string): string =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

const folderAliases: Record<string, string[]> = {
  sentitems: ["sentitems", "sent items", "elements envoyes", "éléments envoyés"],
  inbox: ["inbox", "boite de reception", "boîte de réception"],
  drafts: ["drafts", "brouillons"],
  "nouveau ortho": ["nouveau ortho"]
};

const expandFolderAliases = (folder: string): string[] => {
  const normalized = normalizeFolderName(folder);
  const aliases = folderAliases[normalized] ?? [folder];
  return Array.from(new Set(aliases.map(normalizeFolderName)));
};

const findFolderTreeIndex = async (page: Page, folder: string): Promise<number | null> => {
  const aliases = expandFolderAliases(folder);
  const treeItems = page.locator('[role="treeitem"]');
  const count = await treeItems.count();

  for (let index = 0; index < count; index += 1) {
    const item = treeItems.nth(index);
    const title = await item.getAttribute("title").catch(() => null);
    const dataFolderName = await item.getAttribute("data-folder-name").catch(() => null);
    const text = await item.innerText().catch(() => "");
    const candidates = [title ?? "", dataFolderName ?? "", text].map(normalizeFolderName);

    if (aliases.some((alias) => candidates.some((candidate) => candidate.includes(alias)))) {
      return index;
    }
  }

  return null;
};

export const gotoFolder = async (page: Page, folder: string, logger: Logger): Promise<void> => {
  const normalizedFolder = normalizeFolderName(folder);
  if (folderAliases.sentitems.includes(normalizedFolder)) {
    const navTarget = await firstVisible(page, selectors.sentItemsNav, 6_000);
    if (navTarget) {
      await logger.info("Opening Sent Items via dedicated selector");
      await navTarget.click();
      await page.waitForTimeout(2_000);
      return;
    }
  }

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const treeIndex = await findFolderTreeIndex(page, folder);
    if (treeIndex !== null) {
      const folderNode = page.locator('[role="treeitem"]').nth(treeIndex);
      await logger.info(`Opening folder "${folder}" via folder tree, attempt ${attempt}`);
      await folderNode.scrollIntoViewIfNeeded().catch(() => undefined);
      await folderNode.click();
      await page.waitForTimeout(2_000);
      return;
    }

    await logger.warn(`Folder "${folder}" not found in visible tree on attempt ${attempt}`);
    await page.waitForTimeout(1_500);
  }

  throw new Error(`Unable to locate folder "${folder}" in the Outlook navigation tree.`);
};

export type VisibleMessageRow = {
  id: string;
  text: string;
  sender?: string;
  recipients?: string;
  timestampLabel?: string;
};

export const listVisibleMessageRows = async (page: Page): Promise<VisibleMessageRow[]> => {
  const handle = await firstVisible(page, selectors.messageRows, 10_000);
  if (!handle) {
    throw new Error("No visible Outlook message rows were found.");
  }

  const rows = page.locator(selectors.messageRows.join(", "));
  const count = await rows.count();
  const items: VisibleMessageRow[] = [];

  for (let index = 0; index < count; index += 1) {
    const row = rows.nth(index);
    const id =
      (await row.getAttribute("data-convid"))
      ?? (await row.getAttribute("id"))
      ?? `row-${index + 1}`;
    const text = (await row.innerText().catch(() => "")).replace(/\s+/g, " ").trim();
    if (!text) {
      continue;
    }

    items.push({
      id,
      text,
      sender: await row.getAttribute("data-sender").catch(() => null) ?? undefined,
      recipients: await row.getAttribute("data-recipients").catch(() => null) ?? undefined,
      timestampLabel: await row.getAttribute("data-time").catch(() => null) ?? undefined
    });
  }

  return items;
};

const escapeAttributeValue = (value: string): string => value.replace(/"/g, '\\"');

const clickVisibleCandidate = async (locator: Locator): Promise<boolean> => {
  const count = await locator.count().catch(() => 0);
  for (let index = 0; index < count; index += 1) {
    const candidate = locator.nth(index);
    const visible = await candidate.isVisible().catch(() => false);
    if (!visible) {
      continue;
    }

    await candidate.scrollIntoViewIfNeeded().catch(() => undefined);
    await candidate.click({ timeout: 10_000 }).catch(async () => {
      await candidate.click({ timeout: 10_000, force: true });
    });
    return true;
  }

  return false;
};

export const openMessageRow = async (
  page: Page,
  rowId: string,
  logger: Logger,
  rowText?: string
): Promise<void> => {
  const candidates = [
    page.locator(`[data-convid="${escapeAttributeValue(rowId)}"]`),
    page.locator(`[id="${escapeAttributeValue(rowId)}"]`),
    rowText ? page.locator('[role="option"]').filter({ hasText: rowText }) : null
  ];

  for (const candidate of candidates) {
    if (!candidate) {
      continue;
    }
    if (await clickVisibleCandidate(candidate)) {
      const pane = await firstVisible(page, selectors.readingPane, 10_000);
      if (pane) {
        await logger.info(`Opened message row ${rowId}`);
        return;
      }
    }
  }

  throw new Error(`Unable to open message row ${rowId}`);
};
