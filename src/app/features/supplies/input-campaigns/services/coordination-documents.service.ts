import { HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Api } from '@api/api';
import { CoordinationDocumentResponse as CoordinationDocumentDto } from '@api/models/coordination-document-response';
import { UploadCoordinationDocumentRequest } from '@api/models/upload-coordination-document-request';
import { PaginatedListOfCoordinationDocumentResponse as PaginatedListOfCoordinationDocumentDto } from '@api/models/paginated-list-of-coordination-document-response';
import { StrictHttpResponse } from '@api/strict-http-response';
import { coordinationDocumentsGetPaged } from '@api/fn/coordination-documents/coordination-documents-get-paged';
import { coordinationDocumentsUpload } from '@api/fn/coordination-documents/coordination-documents-upload';
import { coordinationDocumentsDownload$Pdf } from '@api/fn/coordination-documents/coordination-documents-download-pdf';
import { coordinationDocumentsDownload$Png } from '@api/fn/coordination-documents/coordination-documents-download-png';
import { coordinationDocumentsDownload$Jpeg } from '@api/fn/coordination-documents/coordination-documents-download-jpeg';
import { AuthService } from '@core/auth/auth.service';
import { SessionDiscardedError } from '@core/auth/utils/auth-errors.util';
import {
  FEATURE_FORM_ERRORS,
  FEATURE_REQUEST_OWNERSHIP,
} from '@core/constants/http-context.constants';
import { isRecordId } from '@core/routing/utils/route-url.util';
import { validCoordinationTarget } from '../utils/coordination-file.util';

@Injectable({ providedIn: 'root' })
export class CoordinationDocumentsService {
  private readonly api = inject(Api);
  private readonly auth = inject(AuthService);

  /**
   * Validates the target and checks UX authorization before delegating to backend ownership checks.
   * @param type - Generated target type.
   * @param id - Target record identifier.
   * @param write - Whether upload permission is required.
   * @param owns - Presentation ownership callback.
   * @returns {HttpContext} Existing feature error and ownership context.
   */
  private context(
    type: CoordinationDocumentDto['targetType'],
    id: string,
    write: boolean,
    owns: () => boolean,
  ): HttpContext {
    if (!owns()) throw new SessionDiscardedError();
    const role = this.auth.role();
    if (
      this.auth.sessionState() !== 'authenticated' ||
      !validCoordinationTarget(type) ||
      !isRecordId(id) ||
      (role !== 'CooperativeRepresentative' &&
        (write || role !== 'OrchardOwner' || type !== 'InputHandover'))
    ) {
      throw new Error('Document access is not permitted.');
    }
    return new HttpContext().set(FEATURE_FORM_ERRORS, true).set(FEATURE_REQUEST_OWNERSHIP, owns);
  }

  /**
   * Reads one document metadata page for the authorized target.
   * @param type - Generated target type.
   * @param id - Target identifier.
   * @param page - One-based page number.
   * @param size - Page size from one through one hundred.
   * @param owns - Current presentation ownership.
   * @returns {Promise<PaginatedListOfCoordinationDocumentDto>} Authoritative document metadata page.
   */
  list(
    type: CoordinationDocumentDto['targetType'],
    id: string,
    page: number,
    size: number,
    owns: () => boolean,
  ): Promise<PaginatedListOfCoordinationDocumentDto> {
    if (
      !Number.isSafeInteger(page) ||
      page < 1 ||
      !Number.isInteger(size) ||
      size < 1 ||
      size > 100
    )
      throw new Error('Invalid document page.');
    return this.api.invoke(
      coordinationDocumentsGetPaged,
      { targetType: type, targetId: id, pageNumber: page, pageSize: size },
      this.context(type, id, false, owns),
    );
  }

  /**
   * Uploads one JSON base64 document without recreating its business target.
   * @param type - Generated target type.
   * @param id - Existing target identifier.
   * @param body - Generated JSON upload request.
   * @param owns - Current presentation ownership.
   * @returns {Promise<CoordinationDocumentDto>} Created metadata.
   */
  upload(
    type: CoordinationDocumentDto['targetType'],
    id: string,
    body: UploadCoordinationDocumentRequest,
    owns: () => boolean,
  ): Promise<CoordinationDocumentDto> {
    return this.api.invoke(
      coordinationDocumentsUpload,
      { targetType: type, targetId: id, body },
      this.context(type, id, true, owns),
    );
  }

  /**
   * Downloads through the generated transport selected from the document MIME metadata.
   * @param document - Generated metadata belonging to the current target.
   * @param owns - Current presentation ownership.
   * @returns {Promise<StrictHttpResponse<Blob>>} File bytes and safe-download headers.
   */
  download(
    document: CoordinationDocumentDto,
    owns: () => boolean,
  ): Promise<StrictHttpResponse<Blob>> {
    const context = this.context(document.targetType, document.targetId, false, owns);
    if (!isRecordId(document.id)) throw new Error('Invalid document identifier.');
    const fn =
      document.contentType === 'application/pdf'
        ? coordinationDocumentsDownload$Pdf
        : document.contentType === 'image/png'
          ? coordinationDocumentsDownload$Png
          : document.contentType === 'image/jpeg'
            ? coordinationDocumentsDownload$Jpeg
            : null;
    if (!fn) throw new Error('The server did not return the expected file.');
    return this.api.invoke$Response(
      fn,
      { targetType: document.targetType, targetId: document.targetId, id: document.id },
      context,
    );
  }
}
