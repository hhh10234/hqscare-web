import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FindingDetailResponse as FindingDetailDto } from '@api/models/finding-detail-response';
import { FindingPhotoAttachmentResponse as FindingPhotoAttachmentDto } from '@api/models/finding-photo-attachment-response';
import { API_ERROR_CODES } from '@core/http/api-error-codes';
import { AppMissingTranslationHandler } from '@core/i18n/app-missing-translation.handler';
import { MissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';
import { CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES } from '@core/care-tasks/constants/care-task.constants';
import { InspectionFindingResult } from '@app/features/orchard-management/models/inspection-finding.model';
import { FindingService } from '../services/finding.service';
import { FindingPhotoPanel } from './finding-photo-panel';

describe('FindingPhotoPanel', () => {
  const findingId = '11111111-1111-4111-8111-111111111111';
  const findingId2 = '22222222-2222-4222-8222-222222222222';
  const photoId1 = '33333333-3333-4333-8333-333333333333';
  const photoId2 = '44444444-4444-4444-8444-444444444444';

  let fixture: ComponentFixture<FindingPhotoPanel>;
  let uploadPhotoSpy: ReturnType<typeof vi.fn>;
  let getPhotoBlobSpy: ReturnType<typeof vi.fn>;
  let createObjectUrlSpy: ReturnType<typeof vi.spyOn>;
  let revokeObjectUrlSpy: ReturnType<typeof vi.spyOn>;
  let urlCounter = 0;

  async function mountPanel(detail: FindingDetailDto): Promise<void> {
    urlCounter = 0;
    createObjectUrlSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockImplementation(() => `blob:mock-${++urlCounter}`);
    revokeObjectUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);

    uploadPhotoSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        id: photoId2,
        findingId,
        fileName: 'spot.jpg',
        contentType: 'image/jpeg',
        fileSize: 2048,
        width: 800,
        height: 600,
        uploadedAt: '2026-11-27T01:00:00Z',
      },
    } satisfies InspectionFindingResult<FindingPhotoAttachmentDto>);

    getPhotoBlobSpy = vi.fn().mockResolvedValue({
      ok: true,
      value: new Blob(['img'], { type: 'image/png' }),
    } satisfies InspectionFindingResult<Blob>);

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [FindingPhotoPanel],
      providers: [
        MessageService,
        provideTranslateService({
          fallbackLang: 'en',
          missingTranslationHandler: {
            provide: MissingTranslationHandler,
            useClass: AppMissingTranslationHandler,
          },
        }),
        {
          provide: FindingService,
          useValue: {
            uploadPhoto: uploadPhotoSpy,
            getPhotoBlob: getPhotoBlobSpy,
          },
        },
      ],
    });

    fixture = TestBed.createComponent(FindingPhotoPanel);
    fixture.componentRef.setInput('detail', detail);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  afterEach(() => {
    try {
      fixture?.destroy();
    } finally {
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
    }
  });

  it('downloads private photo Blobs and revokes all created object URLs on destroy or finding switch', async () => {
    await mountPanel({
      id: findingId,
      status: 'OpenMonitoring',
      photos: [
        {
          id: photoId1,
          fileName: 'existing.png',
          contentType: 'image/png',
          fileSize: 1024,
        },
      ],
    });

    expect(getPhotoBlobSpy).toHaveBeenCalledWith(
      findingId,
      photoId1,
      'image/png',
      expect.any(Function),
    );
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
    const createdUrl = 'blob:mock-1';
    expect(revokeObjectUrlSpy).not.toHaveBeenCalled();

    // Switching to another finding must revoke previous blob URL
    fixture.componentRef.setInput('detail', {
      id: findingId2,
      status: 'OpenMonitoring',
      photos: [],
    });
    fixture.detectChanges();
    await fixture.whenStable();
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith(createdUrl);

    // Loading a photo again and destroying fixture must revoke it
    fixture.componentRef.setInput('detail', {
      id: findingId,
      status: 'OpenMonitoring',
      photos: [
        { id: photoId1, fileName: 'existing.png', contentType: 'image/png', fileSize: 1024 },
      ],
    });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.destroy();
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:mock-2');
  });

  it('preserves Idempotency-Key across 503 retries, rotates on 410, and locks upload when Resolved or at 10 photos', async () => {
    await mountPanel({
      id: findingId,
      status: 'OpenMonitoring',
      photos: [],
    });

    const uploadedEvents: number[] = [];
    fixture.componentInstance.photoUploaded.subscribe(() => uploadedEvents.push(1));

    // 1. Transient 503 keeps same Idempotency-Key
    uploadPhotoSpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'storageUnavailable',
        messageKey: 'Photo storage service is temporarily unavailable. Try again.',
        errorCode: API_ERROR_CODES.Storage_BlobUnavailable,
        fieldErrors: {},
        resourceErrors: {},
        unmappedErrors: [],
        uncertain: true,
      },
    });

    const badGif = new File([new Uint8Array([1, 2])], 'anim.gif', { type: 'image/gif' });
    const validFile = new File([new Uint8Array(128)], 'leaf.jpg', { type: 'image/jpeg' });
    const host = fixture.debugElement.nativeElement;
    if (!(host instanceof HTMLElement)) {
      throw new Error('Expected HTMLElement host');
    }
    const inputEl = host.querySelector('#finding-photo-upload-input');
    if (!(inputEl instanceof HTMLInputElement)) {
      throw new Error('Expected file input element');
    }

    Object.defineProperty(inputEl, 'files', { value: [badGif], configurable: true });
    inputEl.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(uploadPhotoSpy).not.toHaveBeenCalled();

    Object.defineProperty(inputEl, 'files', { value: [validFile], configurable: true });
    inputEl.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(uploadPhotoSpy).toHaveBeenCalledTimes(1);
    const firstKey: unknown = uploadPhotoSpy.mock.calls[0]?.[2];
    expect(typeof firstKey).toBe('string');
    if (typeof firstKey !== 'string' || !firstKey) {
      throw new Error('Expected non-empty idempotency key');
    }

    // Retry after 503 preserves exact Idempotency-Key; return 410 LeaseExpired
    uploadPhotoSpy.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: 'photoAttachmentError',
        messageKey: 'The photo upload session expired. Retry to start a new upload.',
        errorCode: CARE_TASK_UNCATALOGED_PHOTO_ERROR_CODES.LeaseExpired,
        fieldErrors: {},
        resourceErrors: {},
        unmappedErrors: [],
        uncertain: false,
      },
    });

    const retryBtn = Array.from(host.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Retry upload'),
    );
    expect(retryBtn).toBeTruthy();
    retryBtn?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(uploadPhotoSpy).toHaveBeenCalledTimes(2);
    expect(uploadPhotoSpy.mock.calls[1]?.[2]).toBe(firstKey);

    // Retry after 410 rotates Idempotency-Key and succeeds
    const retryBtn2 = Array.from(host.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Retry upload'),
    );
    retryBtn2?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(uploadPhotoSpy).toHaveBeenCalledTimes(3);
    const rotatedKey: unknown = uploadPhotoSpy.mock.calls[2]?.[2];
    expect(typeof rotatedKey).toBe('string');
    expect(rotatedKey).not.toBe(firstKey);
    expect(uploadedEvents).toHaveLength(1);

    // Locked when Resolved -> upload input removed
    fixture.componentRef.setInput('detail', {
      id: findingId,
      status: 'Resolved',
      photos: [],
    });
    fixture.detectChanges();
    expect(host.querySelector('#finding-photo-upload-input')).toBeNull();

    // Locked when 10 photos already attached
    const tenPhotos = Array.from({ length: 10 }, (_, idx) => ({
      id: `00000000-0000-4000-8000-00000000000${idx}`,
      fileName: `p-${idx}.jpg`,
      contentType: 'image/jpeg',
      fileSize: 100,
    }));
    fixture.componentRef.setInput('detail', {
      id: findingId,
      status: 'OpenMonitoring',
      photos: tenPhotos,
    });
    fixture.detectChanges();
    const uploadBtn = Array.from(host.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Upload photos'),
    );
    expect(uploadBtn?.disabled).toBe(true);
  });
});
