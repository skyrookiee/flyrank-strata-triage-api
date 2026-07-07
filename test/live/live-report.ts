   
                                                       
  
                                                                             
                                                                            
  
                                                                              
                                                                            
                                                                              
                                                               
   

export type LiveOutcome = 'success' | 'invalid_output' | 'credential_rejected' | 'unreachable' | 'timeout';

export const LIVE_REPORT_MEMBERS = [
  'ranAt',
  'model',
  'promptVersion',
  'outcome',
  'diagnostics',
  'classification',
  'attempt',
  'task',
] as const;

export interface LiveClassification {
  readonly category: string;
  readonly priority: string;
  readonly confidence: number;
  readonly reason: string;
  readonly suggestedLabels: readonly string[];
  readonly status: string;
}

export interface LiveAttempt {
  readonly status: string;
  readonly repairCount: number;
  readonly inputTokens: number | null;
  readonly outputTokens: number | null;
  readonly durationMs: number | null;
}

export interface LiveTask {
  readonly id: string;
  readonly category: string | null;
  readonly priority: string | null;
}

export interface LiveReport {
  readonly ranAt: string;
  readonly model: string;
  readonly promptVersion: string | null;
  readonly outcome: LiveOutcome;
  readonly diagnostics: string;
  readonly classification: LiveClassification | null;
  readonly attempt: LiveAttempt | null;
  readonly task: LiveTask | null;
}

export const LIVE_DIAGNOSTICS = {
  success: 'The provider accepted the request shape and the answer validated.',
  invalid_output:
    "The provider answered and the answer did not satisfy the closed schema even after one repair. The prompt or the provider's behaviour has changed; the validator is not at fault.",
  credential_rejected: 'The provider rejected the credential. The value of OPENAI_API_KEY is wrong or expired.',
  unreachable:
    "The endpoint could not be reached from this environment. Check OPENAI_BASE_URL and the provider's status.",
  throttled:
    "The provider throttled the request. It asked the caller to wait; check the provider's own rate limit before the next attempt.",
  timeout:
    "The provider did not answer inside the total budget. Check the provider's latency and the configured budgets.",
} as const;

export interface LiveResponse {
  readonly status: number;
  readonly code: string | null;
  readonly failureReason: string | null;
  readonly retryAfterSeconds: number | null;
}

export interface LiveOutcomeReading {
  readonly outcome: LiveOutcome;
  readonly diagnostics: string;
}

export function classifyLiveOutcome(response: LiveResponse): LiveOutcomeReading {
  if (response.status === 200) {
    return { outcome: 'success', diagnostics: LIVE_DIAGNOSTICS.success };
  }

  if (response.code === 'ai_invalid_output') {
    return { outcome: 'invalid_output', diagnostics: LIVE_DIAGNOSTICS.invalid_output };
  }

  if (response.code === 'ai_provider_timeout') {
    return { outcome: 'timeout', diagnostics: LIVE_DIAGNOSTICS.timeout };
  }

  if (response.code === 'ai_provider_unavailable') {
    if (response.failureReason === 'credential_rejected') {
      return { outcome: 'credential_rejected', diagnostics: LIVE_DIAGNOSTICS.credential_rejected };
    }

    if (response.failureReason === 'throttled') {
      return { outcome: 'unreachable', diagnostics: LIVE_DIAGNOSTICS.throttled };
    }

    return { outcome: 'unreachable', diagnostics: LIVE_DIAGNOSTICS.unreachable };
  }

  return {
    outcome: 'unreachable',
    diagnostics: `The service answered ${response.status}${response.code === null ? '' : ` ${response.code}`}, which is not one of the provider's failure classes. Treat this as a defect in the service rather than an outage of the provider.`,
  };
}

export function serialiseLiveReport(report: LiveReport): string {
  const written = {
    ranAt: report.ranAt,
    model: report.model,
    promptVersion: report.promptVersion,
    outcome: report.outcome,
    diagnostics: report.diagnostics,
    classification: report.classification,
    attempt: report.attempt,
    task: report.task,
  };

  return `${JSON.stringify(written, null, 2)}\n`;
}
