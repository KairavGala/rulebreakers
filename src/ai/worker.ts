import { searchBestAction } from './search.ts';
import type { AIWorkerRequest, AIWorkerResponse } from './types.ts';

const cancelledRequests = new Set<number>();

self.onmessage = (event: MessageEvent<AIWorkerRequest>) => {
  const msg = event.data;

  if (msg.type === 'CANCEL') {
    cancelledRequests.add(msg.requestId);
    return;
  }

  if (msg.type === 'SEARCH') {
    const { requestId, state, options } = msg;
    if (cancelledRequests.has(requestId)) {
      cancelledRequests.delete(requestId);
      const response: AIWorkerResponse = {
        requestId,
        ok: false,
        error: 'Search cancelled before execution.',
      };
      self.postMessage(response);
      return;
    }

    try {
      const result = searchBestAction(state, {
        ...options,
        shouldCancel: () => cancelledRequests.has(requestId),
      });
      cancelledRequests.delete(requestId);
      const response: AIWorkerResponse = {
        requestId,
        ok: true,
        result,
      };
      self.postMessage(response);
    } catch (err) {
      cancelledRequests.delete(requestId);
      const response: AIWorkerResponse = {
        requestId,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
      self.postMessage(response);
    }
  }
};
