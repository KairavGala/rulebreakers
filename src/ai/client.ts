import { getFallbackLegalAction, searchBestAction } from './search.ts';
import type {
  AIClientHandle,
  AISearchOptions,
  AISearchResult,
  AIWorkerRequest,
  AIWorkerResponse,
} from './types.ts';

export interface WorkerLike {
  postMessage(message: AIWorkerRequest): void;
  terminate(): void;
  onmessage: ((event: MessageEvent<AIWorkerResponse>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
}

export interface AIClientConfig {
  readonly createWorker?: () => WorkerLike;
  readonly watchdogBufferMs?: number;
}

function defaultCreateWorker(): WorkerLike {
  return new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
}

function buildFallbackResult(
  state: Parameters<typeof getFallbackLegalAction>[0],
  difficulty: AISearchOptions['difficulty'],
  cancelled: boolean,
): AISearchResult {
  return {
    action: getFallbackLegalAction(state),
    diagnostics: {
      difficulty,
      nodesEvaluated: 0,
      depthReached: 0,
      durationMs: 0,
      usedFallback: true,
      cancelled,
      score: 0,
      prunedBranches: 0,
    },
  };
}

/**
 * Manages AI search execution inside a Web Worker with hard timeout watchdog,
 * cancellation support, and guaranteed legal fallback if the worker fails or is unavailable.
 */
export function createAIClient(config: AIClientConfig = {}): AIClientHandle {
  const createWorker =
    config.createWorker ??
    (typeof Worker !== 'undefined' ? defaultCreateWorker : null);
  const watchdogBufferMs = config.watchdogBufferMs ?? 350;

  let worker: WorkerLike | null = null;
  let nextRequestId = 1;
  let activeRequest: {
    requestId: number;
    state: Parameters<typeof getFallbackLegalAction>[0];
    difficulty: AISearchOptions['difficulty'];
    resolve: (result: AISearchResult) => void;
    timer: ReturnType<typeof setTimeout> | null;
  } | null = null;

  const cleanupWorker = () => {
    if (worker) {
      worker.onmessage = null;
      worker.onerror = null;
      worker.terminate();
      worker = null;
    }
  };

  const settleActiveWithFallback = (cancelled: boolean) => {
    if (!activeRequest) {
      return;
    }
    const pending = activeRequest;
    activeRequest = null;
    if (pending.timer !== null) {
      clearTimeout(pending.timer);
    }
    pending.resolve(buildFallbackResult(pending.state, pending.difficulty, cancelled));
  };

  const ensureWorker = (): WorkerLike | null => {
    if (worker) {
      return worker;
    }
    if (!createWorker) {
      return null;
    }
    try {
      const instance = createWorker();
      instance.onmessage = (event: MessageEvent<AIWorkerResponse>) => {
        const msg = event.data;
        if (!activeRequest || msg.requestId !== activeRequest.requestId) {
          return;
        }
        const pending = activeRequest;
        activeRequest = null;
        if (pending.timer !== null) {
          clearTimeout(pending.timer);
        }
        if (msg.ok) {
          pending.resolve(msg.result);
        } else {
          pending.resolve(buildFallbackResult(pending.state, pending.difficulty, false));
        }
      };
      instance.onerror = () => {
        cleanupWorker();
        settleActiveWithFallback(false);
      };
      worker = instance;
      return worker;
    } catch {
      cleanupWorker();
      return null;
    }
  };

  return {
    searchBestMove(state, options) {
      // Cancel any stale pending request before launching a new one
      if (activeRequest) {
        cleanupWorker();
        settleActiveWithFallback(true);
      }

      const requestId = nextRequestId;
      nextRequestId += 1;

      const workerInstance = ensureWorker();
      if (!workerInstance) {
        // Environment without Web Worker (e.g. Node/jsdom tests without injected worker):
        // execute bounded search safely and fall back to a guaranteed legal action on error.
        return Promise.resolve().then(() => {
          try {
            return searchBestAction(state, options);
          } catch {
            return buildFallbackResult(state, options.difficulty, false);
          }
        });
      }

      return new Promise<AISearchResult>((resolve) => {
        const budgetMs = options.timeBudgetMs ?? (options.difficulty === 'easy' ? 200 : 400);
        const timer = setTimeout(() => {
          if (activeRequest?.requestId === requestId) {
            cleanupWorker();
            settleActiveWithFallback(false);
          }
        }, budgetMs + watchdogBufferMs);

        activeRequest = {
          requestId,
          state,
          difficulty: options.difficulty,
          resolve,
          timer,
        };

        try {
          workerInstance.postMessage({
            type: 'SEARCH',
            requestId,
            state,
            options,
          });
        } catch {
          cleanupWorker();
          settleActiveWithFallback(false);
        }
      });
    },

    cancel() {
      if (!activeRequest) {
        return;
      }
      const reqId = activeRequest.requestId;
      if (worker) {
        try {
          worker.postMessage({ type: 'CANCEL', requestId: reqId });
        } catch {
          // Ignore postMessage errors during cancellation
        }
      }
      // Terminate busy worker immediately so CPU-bound search aborts without blocking
      cleanupWorker();
      settleActiveWithFallback(true);
    },

    dispose() {
      if (activeRequest) {
        settleActiveWithFallback(true);
      }
      cleanupWorker();
    },
  };
}
