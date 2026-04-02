import { buildComposeMessageInput, buildRunOptions, loadConfig, parseCliArgs } from "./config.js";
import { Logger } from "./logger.js";
import { runSetupSession } from "./commands/setup-session.js";
import { runTask } from "./commands/run-task.js";
import { runInspect } from "./commands/inspect.js";
import { runComposeMessage } from "./commands/compose-message.js";

const main = async (): Promise<void> => {
  const config = loadConfig();
  const args = parseCliArgs(process.argv.slice(2));
  const options = buildRunOptions(args, config);
  const logger = new Logger(config.outputDir);
  await logger.init();

  switch (args.command) {
    case "setup-session":
      await runSetupSession(config, logger);
      return;
    case "task":
    case "dry-run":
      await runTask(config, options, logger);
      return;
    case "inspect":
      await runInspect(config, options, logger);
      return;
    case "compose":
      await runComposeMessage(config, options, buildComposeMessageInput(args), logger);
      return;
    default:
      throw new Error(`Unsupported command: ${String(args.command)}`);
  }
};

main().catch((error) => {
  const message = error instanceof Error ? error.stack ?? error.message : String(error);
  console.error(message);
  process.exitCode = 1;
});
