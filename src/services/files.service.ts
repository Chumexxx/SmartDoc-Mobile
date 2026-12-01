import { api, shareAuthenticatedFile } from '../api/http';
import { unwrap } from '../api/errors';

/** Private files: short-lived signed links and authenticated downloads. */
export const filesService = {
  /** Signed, short-lived URL for a private file (voice note, photo, document). */
  url: async (attachmentId: string) => unwrap(await api.GET('/api/v1/files/{id}/url', { params: { path: { id: attachmentId } } })).url,
  share: (path: string, filename: string, mimeType: string) => shareAuthenticatedFile(path, filename, mimeType),
};
