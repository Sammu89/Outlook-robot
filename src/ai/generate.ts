import { AppConfig, ThreadData } from "../types.js";

const buildTemplateReply = (threadData: ThreadData, replyHint: string | undefined, templateReply: string): string => {
  const firstParticipant = threadData.participants[0] ?? "all";
  const opener = `Hello ${firstParticipant},`;
  const core = replyHint?.trim() || templateReply;
  return `${opener}\n\n${core}\n\nRegards,`;
};

const callRemoteLlm = async (threadData: ThreadData, instruction: string | undefined, config: AppConfig): Promise<string> => {
  if (!config.llmApiUrl || !config.llmApiKey) {
    return buildTemplateReply(threadData, instruction, config.templateReply);
  }

  const prompt = [
    "Draft a concise professional reply-all email.",
    `Subject: ${threadData.subject}`,
    `Participants: ${threadData.participants.join(", ")}`,
    `Instruction: ${instruction ?? config.templateReply}`,
    `Thread preview: ${threadData.previewText.slice(0, 3000)}`
  ].join("\n");

  const response = await fetch(config.llmApiUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.llmApiKey}`
    },
    body: JSON.stringify({
      model: config.llmModel,
      prompt
    })
  });

  if (!response.ok) {
    throw new Error(`LLM request failed with status ${response.status}`);
  }

  const data = await response.json() as { text?: string; output?: string; choices?: Array<{ text?: string }> };
  return data.text ?? data.output ?? data.choices?.[0]?.text ?? buildTemplateReply(threadData, instruction, config.templateReply);
};

export const generateReply = async (
  threadData: ThreadData,
  instruction: string | undefined,
  config: AppConfig
): Promise<string> => {
  if (config.llmMode === "llm") {
    return callRemoteLlm(threadData, instruction, config);
  }

  return buildTemplateReply(threadData, instruction, config.templateReply);
};
