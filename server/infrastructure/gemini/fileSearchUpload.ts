import { GoogleGenAI, type CustomMetadata, type UploadToFileSearchStoreOperation } from '@google/genai';
import { GeminiUpstreamError } from '../../domain/errors.ts';

const POLL_INTERVAL_MS = 3_000;
const MAX_WAIT_MS = 5 * 60_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface UploadToStoreParams {
  readonly storeName: string;
  readonly bytes: Uint8Array;
  readonly mimeType: string;
  readonly displayName: string;
  readonly customMetadata: readonly CustomMetadata[];
  readonly maxWaitMs?: number;
}

/**
 * Uploads one document into a File Search store and waits until it is indexed.
 * Shared by the teacher upload endpoint and the curriculum ingestion scripts.
 */
export async function uploadToFileSearchStore(
  ai: GoogleGenAI,
  params: UploadToStoreParams,
): Promise<string | null> {
  const blob = new Blob([params.bytes as BlobPart], { type: params.mimeType });
  let operation: UploadToFileSearchStoreOperation = await ai.fileSearchStores.uploadToFileSearchStore({
    file: blob,
    fileSearchStoreName: params.storeName,
    config: {
      mimeType: params.mimeType,
      displayName: params.displayName,
      customMetadata: [...params.customMetadata],
    },
  });

  const deadline = Date.now() + (params.maxWaitMs ?? MAX_WAIT_MS);
  while (!operation.done) {
    if (Date.now() > deadline) {
      throw new GeminiUpstreamError(`Indexing "${params.displayName}" did not finish in time.`);
    }
    await sleep(POLL_INTERVAL_MS);
    operation = (await ai.operations.get({ operation })) as UploadToFileSearchStoreOperation;
  }

  if (operation.error) {
    const message = typeof operation.error.message === 'string' ? operation.error.message : 'unknown error';
    throw new GeminiUpstreamError(`Indexing "${params.displayName}" failed: ${message}`);
  }
  return operation.response?.documentName ?? null;
}
