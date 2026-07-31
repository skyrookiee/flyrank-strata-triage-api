import { renderFailure } from '../response/answer-failure';
import type { Failure } from '../response/answer-failure';
import type { PromptTask } from '../prompt/prompt-builder';

export function renderRepairPrompt(failures: readonly Failure[], task: PromptTask): string {
  const problems = failures.map((failure) => renderFailure(failure)).join('\n');

  return [
    'Your previous answer did not satisfy the required output shape.',
    '',
    'Problems found:',
    problems,
    '',
    'Reply with a single corrected JSON object and nothing else. Do not explain the correction.',
    '',
    `Task title: ${JSON.stringify(task.title)}`,
    `Task description: ${JSON.stringify(task.description)}`,
  ].join('\n');
}
