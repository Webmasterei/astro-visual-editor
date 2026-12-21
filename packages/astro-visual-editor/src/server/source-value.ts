import type { NormalizedOptions } from '../options.js';
import type { SourceValueRequest, SourceValueResponse } from '../shared/types.js';
import { readFieldValueWithAdapter } from './adapters/index.js';
import { readSourceSnapshot } from './source-files.js';

/**
 * Reads one field as written in its source file, so the editor can offer a
 * value with links or other markup as text. readSourceSnapshot keeps the same
 * limits as saving: project-relative path inside srcDir, allowed extension,
 * file size.
 */
export async function readSourceValue(
  projectRoot: string,
  sourceRoot: string,
  request: SourceValueRequest,
  options: NormalizedOptions,
): Promise<SourceValueResponse> {
  const ids = { clientId: request.clientId, requestId: request.requestId };
  try {
    const snapshot = await readSourceSnapshot(projectRoot, sourceRoot, request.filePath, options);
    return {
      ...ids,
      success: true,
      filePath: request.filePath,
      sourcePath: request.sourcePath,
      value: readFieldValueWithAdapter(snapshot.source, snapshot.extension, request.sourcePath),
    };
  } catch (error) {
    return {
      ...ids,
      success: false,
      filePath: request.filePath,
      sourcePath: request.sourcePath,
      error: error instanceof Error ? error.message : 'Unknown source value error.',
    };
  }
}
