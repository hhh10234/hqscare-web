import { HttpErrorResponse } from '@angular/common/http';
import {
  extractOccupiedPositionsConfirmation,
  extractOpenTasksConfirmation,
  extractRequiresReplacementPositionIds,
  parsePlantError,
} from './plant-error.util';

describe('plant-error.util', () => {
  it('returns discarded on SessionDiscardedError', () => {
    const res = parsePlantError({ name: 'SessionDiscardedError', message: 'epoch changed' });
    expect(res.kind).toBe('discarded');
  });

  it('extracts RFC 9457 extension fields on 409 Plant.OccupiedPositionsConfirmationRequired', () => {
    const err = new HttpErrorResponse({
      status: 409,
      error: {
        status: 409,
        errorCode: 'Plant.OccupiedPositionsConfirmationRequired',
        traceId: 'trace-occ',
        detail: 'RAW OCCUPIED DETAIL',
        occupiedPositionIds: ['pos-1', 'pos-2'],
        occupiedCount: 2,
        remainingEmptyCount: 3,
        confirmationSnapshotToken: 'token-abc-43',
      },
    });

    const parsed = parsePlantError(err);
    expect(parsed.kind).toBe('occupiedConfirmationRequired');
    expect(parsed.traceId).toBe('trace-occ');
    expect(parsed.messageKey).not.toContain('RAW OCCUPIED');
    expect(parsed.occupiedConfirmation).toEqual({
      occupiedPositionIds: ['pos-1', 'pos-2'],
      occupiedCount: 2,
      remainingEmptyCount: 3,
      confirmationSnapshotToken: 'token-abc-43',
    });
  });

  it('extracts requiresReplacementPositionIds on 409 Plant.PositionRequiresReplacement', () => {
    const err = new HttpErrorResponse({
      status: 409,
      error: {
        status: 409,
        errorCode: 'Plant.PositionRequiresReplacement',
        traceId: 'trace-rep',
        requiresReplacementPositionIds: ['pos-10', 'pos-11'],
      },
    });

    const parsed = parsePlantError(err);
    expect(parsed.kind).toBe('positionRequiresReplacement');
    expect(parsed.requiresReplacementPositionIds).toEqual(['pos-10', 'pos-11']);
    expect(extractRequiresReplacementPositionIds(err)).toEqual(['pos-10', 'pos-11']);
  });

  it('extracts openTasks, openTaskCount, and openTasksVersion on 409 Plant.OpenTasksNotConfirmed', () => {
    const err = new HttpErrorResponse({
      status: 409,
      error: {
        status: 409,
        errorCode: 'Plant.OpenTasksNotConfirmed',
        traceId: 'trace-tasks',
        openTaskCount: 2,
        openTasksVersion: 'v-open-1',
        openTasks: [
          {
            id: 'task-1',
            taskType: 'RoutineCare',
            targetScope: 'Plant',
            status: 'Scheduled',
            executionDate: '2026-12-01',
          },
          {
            id: 'task-2',
            taskType: 'Corrective',
            targetScope: 'Plant',
            status: 'InProgress',
            executionDate: '2026-12-02',
          },
        ],
      },
    });

    const parsed = parsePlantError(err);
    expect(parsed.kind).toBe('openTasksNotConfirmed');
    expect(parsed.openTasksConfirmation).toEqual({
      openTaskCount: 2,
      openTasksVersion: 'v-open-1',
      openTasks: [
        {
          id: 'task-1',
          taskType: 'RoutineCare',
          targetScope: 'Plant',
          status: 'Scheduled',
          executionDate: '2026-12-01',
        },
        {
          id: 'task-2',
          taskType: 'Corrective',
          targetScope: 'Plant',
          status: 'InProgress',
          executionDate: '2026-12-02',
        },
      ],
    });
    expect(extractOpenTasksConfirmation(err)?.openTaskCount).toBe(2);
  });

  it('handles JSON string error payloads cleanly for extension extraction', () => {
    const err = new HttpErrorResponse({
      status: 409,
      error: JSON.stringify({
        status: 409,
        errorCode: 'Plant.OccupiedPositionsConfirmationRequired',
        OccupiedPositionIds: ['pos-9'],
        OccupiedCount: 1,
        RemainingEmptyCount: 4,
        ConfirmationSnapshotToken: 'tok-9',
      }),
    });

    expect(extractOccupiedPositionsConfirmation(err)).toEqual({
      occupiedPositionIds: ['pos-9'],
      occupiedCount: 1,
      remainingEmptyCount: 4,
      confirmationSnapshotToken: 'tok-9',
    });
  });

  it('classifies 409 business conflicts without leaking raw detail strings', () => {
    const cases: readonly [string, string][] = [
      ['Plant.StaleConfirmationSnapshot', 'staleConfirmationSnapshot'],
      ['Plant.AllPositionsOccupied', 'allPositionsOccupied'],
      ['Plant.CurrentPlantChanged', 'currentPlantChanged'],
      ['Plant.CannotChangeTerminalPlant', 'cannotChangeTerminalPlant'],
      ['Plant.NoPlantToReplace', 'noPlantToReplace'],
      ['Variety.Inactive', 'varietyInactive'],
      ['MemberOrchard.OrchardInactive', 'orchardInactive'],
      ['Common.ConcurrencyConflict', 'conflict'],
    ];

    for (const [errorCode, expectedKind] of cases) {
      const parsed = parsePlantError(
        new HttpErrorResponse({
          status: 409,
          error: {
            status: 409,
            errorCode,
            detail: 'RAW_SERVER_SENTINEL_NEVER_SHOW',
          },
        }),
      );
      expect(parsed.kind).toBe(expectedKind);
      expect(parsed.messageKey).not.toContain('RAW_SERVER_SENTINEL');
    }
  });

  it('maps validationErrors including positionIds[i] and code-level field hints', () => {
    const err = new HttpErrorResponse({
      status: 400,
      error: {
        status: 400,
        errorCode: 'Common.ValidationFailed',
        traceId: 'trace-val',
        validationErrors: [
          { field: '$.PositionIds[0]', code: 'Plant.PositionIds.InvalidElement' },
          { field: '$.StatusReason', code: 'Plant.StatusReason.Required' },
          { field: '$.UnknownProp', code: 'Plant.BatchSizeExceeded' },
        ],
      },
    });

    const parsed = parsePlantError(err);
    expect(parsed.kind).toBe('validation');
    expect(parsed.fieldErrors['positionIds']).toBe('Selected plant position ID is invalid.');
    expect(parsed.fieldErrors['statusReason']).toBe(
      'Status reason is required for non-active plant status.',
    );
    expect(parsed.unmappedErrors).toContain(
      'You can register at most 500 plant positions in one request.',
    );

    const codeHint = parsePlantError(
      new HttpErrorResponse({
        status: 400,
        error: { status: 400, errorCode: 'Plant.StatusEffectiveDateBeforePlantingDate' },
      }),
      { effectiveDateField: 'effectiveDate' },
    );
    expect(codeHint.fieldErrors['effectiveDate']).toBe(
      'Status effective date cannot be earlier than the planting date.',
    );

    const unknownErr = parsePlantError(
      new HttpErrorResponse({
        status: 500,
        error: { status: 500, errorCode: 'Plant.UnexpectedUnknown', detail: 'RAW_DB_ERR' },
      }),
    );
    expect(unknownErr.kind).toBe('error');
    expect(unknownErr.uncertain).toBe(true);
    expect(unknownErr.messageKey).not.toContain('RAW_DB_ERR');
  });
});
