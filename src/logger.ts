import fs from "node:fs/promises";
import path from "node:path";

type LogLevel = "INFO" | "WARN" | "ERROR";

export class Logger {
  private readonly runId: string;
  private readonly logFilePath: string;

  constructor(private readonly outputDir: string) {
    this.runId = new Date().toISOString().replace(/[:.]/g, "-");
    this.logFilePath = path.join(this.outputDir, "logs", `${this.runId}.log`);
  }

  getRunId(): string {
    return this.runId;
  }

  async init(): Promise<void> {
    await fs.mkdir(path.join(this.outputDir, "logs"), { recursive: true });
    await fs.mkdir(path.join(this.outputDir, "results"), { recursive: true });
    await fs.mkdir(path.join(this.outputDir, "screenshots"), { recursive: true });
  }

  async log(message: string, level: LogLevel = "INFO"): Promise<void> {
    const line = `[${new Date().toISOString()}] [${level}] ${message}`;
    console.log(line);
    await fs.appendFile(this.logFilePath, `${line}\n`, "utf8");
  }

  async info(message: string): Promise<void> {
    await this.log(message, "INFO");
  }

  async warn(message: string): Promise<void> {
    await this.log(message, "WARN");
  }

  async error(message: string): Promise<void> {
    await this.log(message, "ERROR");
  }

  async writeJsonResult(name: string, payload: unknown): Promise<string> {
    const filePath = path.join(this.outputDir, "results", `${this.runId}-${name}.json`);
    await fs.writeFile(filePath, JSON.stringify(payload, null, 2), "utf8");
    return filePath;
  }

  buildScreenshotPath(label: string): string {
    return path.join(this.outputDir, "screenshots", `${this.runId}-${label}.png`);
  }
}
