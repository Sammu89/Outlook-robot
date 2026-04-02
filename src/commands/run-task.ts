import { Page } from "playwright";
import { generateReply } from "../ai/generate.js";
import { AppConfig, AuditEntry, RunOptions, ThreadData } from "../types.js";
import { Logger } from "../logger.js";
import { openSession } from "../session.js";
import { matchesRowPreview, matchesThread } from "../outlook/filter.js";
import { createReplyDraft } from "../outlook/reply.js";
import { ensureOutlookLoaded, gotoFolder, gotoOutlookHome, listVisibleMessageRows, openMessageRow } from "../outlook/navigation.js";
import { parseOpenedThread } from "../outlook/parser.js";
import { logBrowserDisposition, shouldCloseSession } from "../browser-control.js";

const takeFailureScreenshot = async (page: Page, logger: Logger, label: string): Promise<string> => {
  const filePath = logger.buildScreenshotPath(label);
  await page.screenshot({ path: filePath, fullPage: true }).catch(() => undefined);
  return filePath;
};

export const runTask = async (config: AppConfig, options: RunOptions, logger: Logger): Promise<void> => {
  const session = await openSession(config, logger, options.mode);
  const audit: AuditEntry[] = [];
  let selectorFailures = 0;

  try {
    await gotoOutlookHome(session.page, config.baseUrl, logger);
    await ensureOutlookLoaded(session.page, logger);
    await gotoFolder(session.page, options.criteria.folder, logger);

    const rows = await listVisibleMessageRows(session.page);
    await logger.info(`Found ${rows.length} visible rows in folder "${options.criteria.folder}"`);

    const previewCandidates = rows.filter((row) => matchesRowPreview(row, options.criteria)).slice(0, options.limit * 3);
    await logger.info(`Preview filtering produced ${previewCandidates.length} candidate rows`);

    const matchedThreads: ThreadData[] = [];
    for (const row of previewCandidates) {
      if (matchedThreads.length >= options.limit) {
        break;
      }

      try {
        await openMessageRow(session.page, row.id, logger, row.text);
        const parsed = await parseOpenedThread(session.page, row.id, row.text);
        parsed.rowMeta = {
          sender: row.sender,
          recipients: row.recipients,
          timestampLabel: row.timestampLabel
        };
        const matched = matchesThread(parsed, options.criteria);
        if (!matched) {
          audit.push({
            threadId: row.id,
            subject: parsed.subject,
            participants: parsed.participants,
            matchedKeywords: [],
            action: "skipped",
            note: "Parsed thread did not satisfy full match criteria.",
            threadData: parsed
          });
          continue;
        }

        matchedThreads.push(matched);
      } catch (error) {
        selectorFailures += 1;
        const screenshot = await takeFailureScreenshot(session.page, logger, `parse-failure-${row.id}`);
        const message = error instanceof Error ? error.message : String(error);
        await logger.error(`Failed on row ${row.id}: ${message}. Screenshot: ${screenshot}`);
        audit.push({
          threadId: row.id,
          subject: row.text,
          participants: [],
          matchedKeywords: [],
          action: "error",
          error: message
        });
        if (selectorFailures >= 3) {
          throw new Error("Kill switch triggered after repeated selector failures.");
        }
      }
    }

    await logger.info(`Fully matched ${matchedThreads.length} threads`);
    for (const thread of matchedThreads) {
      try {
        const draftText = await generateReply(
          thread,
          options.criteria.draftReply ?? options.criteria.instruction,
          config
        );

        if (options.dryRun) {
          await logger.info(`Dry-run: would create draft for "${thread.subject}"`);
          audit.push({
            threadId: thread.id,
            subject: thread.subject,
            participants: thread.participants,
            matchedKeywords: thread.matchedKeywords,
            action: "dry-run",
            note: "Dry-run mode skipped reply drafting.",
            draftText,
            threadData: thread
          });
          continue;
        }

        await openMessageRow(session.page, thread.id, logger, thread.rowPreview);
        await createReplyDraft(
          session.page,
          logger,
          thread,
          draftText,
          options.criteria.action === "draft-reply" ? "reply" : "replyAll",
          options.review,
          options.allowSend,
          options.confirmSend
        );

        audit.push({
          threadId: thread.id,
          subject: thread.subject,
          participants: thread.participants,
          matchedKeywords: thread.matchedKeywords,
          action: "draft-created",
          draftText,
          threadData: thread
        });
      } catch (error) {
        const screenshot = await takeFailureScreenshot(session.page, logger, `draft-failure-${thread.id}`);
        const message = error instanceof Error ? error.message : String(error);
        await logger.error(`Draft creation failed for ${thread.id}: ${message}. Screenshot: ${screenshot}`);
        audit.push({
          threadId: thread.id,
          subject: thread.subject,
          participants: thread.participants,
          matchedKeywords: thread.matchedKeywords,
          action: "error",
          error: message,
          threadData: thread
        });
      }
    }

    const resultPath = await logger.writeJsonResult("task", {
      options,
      matchedCount: matchedThreads.length,
      audit
    });
    await logger.info(`Wrote task result to ${resultPath}`);
    await session.saveStorageState();
    await logBrowserDisposition(session, options.keepBrowserOpen, logger, "review the mailbox after task execution");
  } finally {
    if (shouldCloseSession(session, options.keepBrowserOpen)) {
      await session.close();
    }
  }
};
