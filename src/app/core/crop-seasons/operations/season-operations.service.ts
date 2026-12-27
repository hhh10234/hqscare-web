import { HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Api } from '@api/api';
import {
  FEATURE_FORM_ERRORS,
  FEATURE_REQUEST_OWNERSHIP,
} from '@core/constants/http-context.constants';
import { seasonOperationsRead } from '@api/fn/season-operations/season-operations-read';
import { seasonOperationsRecord } from '@api/fn/season-operations/season-operations-record';
import { OperationInput } from '@api/models/operation-input';

@Injectable({ providedIn: 'root' })
export class SeasonOperationsService {
  private readonly api = inject(Api);

  /** Load only the records available to the current user. */
  operations(cropSeasonId: string, owns: () => boolean) {
    return this.api.invoke(seasonOperationsRead, { cropSeasonId }, this.context(owns));
  }

  /** Submit the form through the generated client. */
  recordOperation(cropSeasonId: string, body: OperationInput, owns: () => boolean) {
    return this.api.invoke(seasonOperationsRecord, { cropSeasonId, body }, this.context(owns));
  }

  /** Tie inline errors and response handling to the initiating session. */
  private context(owns: () => boolean): HttpContext {
    return new HttpContext().set(FEATURE_FORM_ERRORS, true).set(FEATURE_REQUEST_OWNERSHIP, owns);
  }
}
