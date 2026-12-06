import { DestroyRef, Injectable, inject } from '@angular/core';
import { StrictHttpResponse } from '@api/strict-http-response';
import { UploadCoordinationDocumentRequest } from '@api/models/upload-coordination-document-request';
import { SessionDiscardedError } from '@core/auth/utils/auth-errors.util';
import {
  coordinationDownloadName,
  coordinationFileError,
  coordinationMime,
  validCoordinationFileName,
} from '../utils/coordination-file.util';

@Injectable({ providedIn: 'root' })
export class CoordinationFilesService {
  private readonly destroyRef = inject(DestroyRef);
  private readonly urls = new Map<string, number>();

  constructor() {
    this.destroyRef.onDestroy(() => {
      for (const [url, timer] of this.urls) {
        window.clearTimeout(timer);
        URL.revokeObjectURL(url);
      }
      this.urls.clear();
    });
  }

  /**
   * Encodes one validated file as a generated JSON upload request.
   * @param file - Original browser file.
   * @returns {Promise<UploadCoordinationDocumentRequest>} Filename and base64 without a data URL prefix.
   */
  encode(file: File): Promise<UploadCoordinationDocumentRequest> {
    const failure = coordinationFileError(file);
    if (failure) return Promise.reject(new Error(failure));
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('The file could not be read.'));
      reader.onabort = () => reject(new Error('The file could not be read.'));
      reader.onload = () => {
        const value = reader.result;
        const marker = typeof value === 'string' ? value.indexOf(';base64,') : -1;
        if (typeof value !== 'string' || marker < 0 || !value.slice(marker + 8)) {
          reject(new Error('The file could not be read.'));
          return;
        }
        resolve({ fileName: file.name, content: value.slice(marker + 8) });
      };
      reader.readAsDataURL(file);
    });
  }

  /**
   * Starts a native download only for an owned response of the expected file type.
   * @param response - Generated file response including headers.
   * @param expectedType - MIME type authorized for this operation.
   * @param fallback - Desired fallback filename, validated before use.
   * @param owns - Current page/session ownership.
   */
  download(
    response: StrictHttpResponse<Blob>,
    expectedType: string,
    fallback: string,
    owns: () => boolean,
  ): void {
    if (!owns()) throw new SessionDiscardedError();
    const mime = coordinationMime(response.headers.get('Content-Type') || response.body.type);
    if (mime !== expectedType || !response.body.size)
      throw new Error('The server did not return the expected file.');
    const extension =
      mime === 'text/csv'
        ? 'csv'
        : mime === 'application/pdf'
          ? 'pdf'
          : mime === 'image/png'
            ? 'png'
            : mime === 'image/jpeg'
              ? 'jpg'
              : null;
    if (!extension) throw new Error('The server did not return the expected file.');
    const safeFallback = validCoordinationFileName(fallback)
      ? fallback
      : `coordination-document.${extension}`;
    const candidate = coordinationDownloadName(
      response.headers.get('Content-Disposition'),
      safeFallback,
    );
    const suffix = mime === 'image/jpeg' ? /\.jpe?g$/i : new RegExp(`\\.${extension}$`, 'i');
    const name = suffix.test(candidate) ? candidate : `coordination-document.${extension}`;
    if (!owns()) throw new SessionDiscardedError();
    const url = URL.createObjectURL(response.body);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = name;
    try {
      document.body.append(anchor);
      anchor.click();
    } finally {
      anchor.remove();
      // Let native download activation finish before cleanup; this does not trigger UI rendering.
      const timer = window.setTimeout(() => {
        URL.revokeObjectURL(url);
        this.urls.delete(url);
      }, 0);
      this.urls.set(url, timer);
    }
  }
}
