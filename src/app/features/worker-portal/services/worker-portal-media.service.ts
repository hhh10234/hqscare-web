import { DestroyRef, inject, Injectable } from '@angular/core';
import {
  WORKER_PORTAL_ALLOWED_PHOTO_EXTENSIONS,
  WORKER_PORTAL_ALLOWED_PHOTO_MIME_TYPES,
  WORKER_PORTAL_MAX_PHOTO_BYTES,
} from '../constants/worker-portal.constants';
import { WorkerPhotoMimeType } from '../models/worker-portal.model';
import { WorkerPortalApiService } from './worker-portal-api.service';
import { WorkerPortalSessionService } from './worker-portal-session.service';

export type PhotoFileValidationResult =
  { valid: true; contentType: WorkerPhotoMimeType } | { valid: false; messageKey: string };

/**
 * Error indicating an asynchronous protected photo fetch finished after the session rotated or unmounted.
 */
export class WorkerStaleMediaError extends Error {
  /**
   * Initializes a stale media lifecycle error.
   */
  constructor() {
    super('Worker photo fetch aborted because session generation is no longer active.');
    this.name = 'WorkerStaleMediaError';
  }
}

/**
 * Manages client-side completion photo validation and strict `URL.createObjectURL` / `URL.revokeObjectURL`
 * lifecycle cleanup for private Worker Portal media (`FE-WP-012`, `FE-WP-014`).
 */
@Injectable({ providedIn: 'root' })
export class WorkerPortalMediaService {
  private readonly api = inject(WorkerPortalApiService);
  private readonly session = inject(WorkerPortalSessionService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly activeBlobUrls = new Set<string>();

  constructor() {
    const unregister = this.session.registerCleanupCallback(() => {
      this.revokeAllUrls();
    });
    this.destroyRef.onDestroy(() => {
      unregister();
      this.revokeAllUrls();
    });
  }

  /**
   * Validates photo file MIME type (falling back to allowed lowercase extensions when `File.type` is empty)
   * and byte size (`1..10_000_000`) on the client prior to any HTTP upload (`FE-WP-012`).
   *
   * @param {File} file - Selected file from `<input type="file">`.
   * @returns {PhotoFileValidationResult} Canonical allowed MIME type or localized error key.
   */
  validatePhotoFile(file: File): PhotoFileValidationResult {
    if (file.size <= 0) {
      return { valid: false, messageKey: 'The selected photo file is empty.' };
    }
    if (file.size > WORKER_PORTAL_MAX_PHOTO_BYTES) {
      return {
        valid: false,
        messageKey: 'Selected photo exceeds the maximum allowed size of 10 MB.',
      };
    }

    const normalizedType = file.type.trim().toLowerCase();
    if (normalizedType.length > 0) {
      const matchedMime = WORKER_PORTAL_ALLOWED_PHOTO_MIME_TYPES.find((m) => m === normalizedType);
      if (matchedMime) {
        return { valid: true, contentType: matchedMime };
      }
      return {
        valid: false,
        messageKey: 'Only JPEG, PNG, and WEBP photos are allowed.',
      };
    }

    const lowerName = file.name.trim().toLowerCase();
    const matchedExt = WORKER_PORTAL_ALLOWED_PHOTO_EXTENSIONS.find((ext) =>
      lowerName.endsWith(ext),
    );
    if (!matchedExt) {
      return {
        valid: false,
        messageKey: 'Only JPEG, PNG, and WEBP photos are allowed.',
      };
    }

    if (matchedExt === '.png') {
      return { valid: true, contentType: 'image/png' };
    }
    if (matchedExt === '.webp') {
      return { valid: true, contentType: 'image/webp' };
    }
    return { valid: true, contentType: 'image/jpeg' };
  }

  /**
   * Creates and registers an object URL (`blob:...`) so it is guaranteed to be revoked on cleanup.
   *
   * @param {Blob} blob - Image or `File` blob.
   * @returns {string} Newly created `blob:` object URL.
   */
  createTrackedObjectUrl(blob: Blob): string {
    const objectUrl = URL.createObjectURL(blob);
    this.activeBlobUrls.add(objectUrl);
    return objectUrl;
  }

  /**
   * Revokes a tracked `blob:` URL immediately if valid and removes it from tracking.
   *
   * @param {string | null | undefined} url - Object URL to release.
   * @returns {void}
   */
  revokeObjectUrl(url: string | null | undefined): void {
    if (!url || !url.startsWith('blob:')) {
      return;
    }
    this.activeBlobUrls.delete(url);
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore browser revocation errors during teardown.
    }
  }

  /**
   * Revokes every currently tracked `blob:` URL (on session expiry, logout, reload, or destroy).
   *
   * @returns {void}
   */
  revokeAllUrls(): void {
    for (const url of this.activeBlobUrls) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore individual revocation failures so all remaining URLs are released.
      }
    }
    this.activeBlobUrls.clear();
  }

  /**
   * Downloads a protected completion photo via Bearer `WorkerTask` `Blob` and returns a tracked `blob:` URL.
   * Guards against stale async completion using `WorkerPortalSessionService.owns` before creating an object URL.
   *
   * @param {string} taskId - Care task UUID.
   * @param {string} photoId - Attachment UUID.
   * @param {string} contentType - Server MIME contentType (`image/jpeg | image/png | image/webp`).
   * @returns {Promise<string>} Tracked `blob:` URL ready for `<img [src]>`.
   */
  async loadProtectedPhotoUrl(
    taskId: string,
    photoId: string,
    contentType: string,
  ): Promise<string> {
    const capturedGen = this.session.sessionGeneration();
    const blob = await this.api.getPhoto(taskId, photoId, contentType);
    if (!this.session.owns(capturedGen, taskId)) {
      throw new WorkerStaleMediaError();
    }
    return this.createTrackedObjectUrl(blob);
  }
}
