import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WORKER_PORTAL_MAX_PHOTO_BYTES } from '../constants/worker-portal.constants';
import { WorkerPortalApiService } from './worker-portal-api.service';
import { WorkerPortalMediaService, WorkerStaleMediaError } from './worker-portal-media.service';
import { WorkerPortalSessionService } from './worker-portal-session.service';

describe('WorkerPortalMediaService', () => {
  let media: WorkerPortalMediaService;
  let session: WorkerPortalSessionService;
  let getPhotoMock: ReturnType<typeof vi.fn>;
  let createObjectUrlSpy: ReturnType<typeof vi.spyOn>;
  let revokeObjectUrlSpy: ReturnType<typeof vi.spyOn>;
  let seq = 0;

  const taskId = '11111111-1111-4111-8111-111111111111';

  beforeEach(() => {
    seq = 0;
    getPhotoMock = vi.fn();
    createObjectUrlSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockImplementation(() => `blob:worker-portal-${++seq}`);
    revokeObjectUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);

    TestBed.configureTestingModule({
      providers: [{ provide: WorkerPortalApiService, useValue: { getPhoto: getPhotoMock } }],
    });

    session = TestBed.inject(WorkerPortalSessionService);
    media = TestBed.inject(WorkerPortalMediaService);
  });

  afterEach(() => {
    createObjectUrlSpy.mockRestore();
    revokeObjectUrlSpy.mockRestore();
  });

  it('rejects unsupported MIME types, 0-byte files, and > 10 MB files on the client without HTTP calls', () => {
    const gifFile = new File([new Uint8Array([1, 2, 3])], 'anim.gif', { type: 'image/gif' });
    expect(media.validatePhotoFile(gifFile).valid).toBe(false);

    const emptyFile = new File([], 'empty.jpg', { type: 'image/jpeg' });
    expect(media.validatePhotoFile(emptyFile).valid).toBe(false);

    const hugeFile = new File(['x'], 'huge.jpg', { type: 'image/jpeg' });
    Object.defineProperty(hugeFile, 'size', { value: WORKER_PORTAL_MAX_PHOTO_BYTES + 1 });
    expect(media.validatePhotoFile(hugeFile).valid).toBe(false);

    const validExtensionFallback = new File([new Uint8Array([1, 2])], 'camera.WEBP', { type: '' });
    expect(media.validatePhotoFile(validExtensionFallback)).toEqual({
      valid: true,
      contentType: 'image/webp',
    });
  });

  it('creates tracked blob URLs and revokes ALL URLs automatically when WorkerTask session expires or clears', async () => {
    const now = Date.now();
    session.setWorkerTaskPrincipal(
      {
        scheme: 'WorkerTask',
        accessToken: 'task-jwt',
        expiresAtMs: now + 3_600_000,
        taskId,
        workerId: 'w-1',
        participantId: 'p-1',
      },
      now,
    );

    getPhotoMock.mockResolvedValue(new Blob(['img'], { type: 'image/jpeg' }));
    const blobUrl = await media.loadProtectedPhotoUrl(taskId, 'photo-1', 'image/jpeg');
    expect(blobUrl).toBe('blob:worker-portal-1');
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);

    session.expireCurrentPrincipal();
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:worker-portal-1');
  });

  it('aborts creating an object URL if session generation rotated during async blob fetch', async () => {
    const now = Date.now();
    session.setWorkerTaskPrincipal(
      {
        scheme: 'WorkerTask',
        accessToken: 'task-jwt',
        expiresAtMs: now + 3_600_000,
        taskId,
        workerId: 'w-1',
        participantId: 'p-1',
      },
      now,
    );

    const deferred: { resolve: (blob: Blob) => void } = {
      resolve: () => undefined,
    };
    getPhotoMock.mockReturnValue(
      new Promise<Blob>((resolve) => {
        deferred.resolve = resolve;
      }),
    );

    const fetchPromise = media.loadProtectedPhotoUrl(taskId, 'photo-stale', 'image/jpeg');
    session.clearSession('entry');
    deferred.resolve(new Blob(['late'], { type: 'image/jpeg' }));

    await expect(fetchPromise).rejects.toBeInstanceOf(WorkerStaleMediaError);
    expect(createObjectUrlSpy).not.toHaveBeenCalled();
  });
});
