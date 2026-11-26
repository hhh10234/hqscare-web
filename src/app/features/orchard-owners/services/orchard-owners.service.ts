import { usersRequestOrchardOwnerEmailChange, UsersRequestOrchardOwnerEmailChange$Params } from '@api/fn/users/users-request-orchard-owner-email-change';
import { Injectable, inject } from '@angular/core';
import { HttpContext } from '@angular/common/http';
import { Api } from '@api/api';
import { FEATURE_FORM_ERRORS } from '@core/constants/http-context.constants';
import {
  CreateOrchardOwnerResponseDto,
  OrchardOwnerDto,
  PaginatedListOfMemberOrchardDto,
  PaginatedListOfOrchardOwnerDto,
} from '@api/models';
import {
  usersGetOrchardOwnersPaged,
  UsersGetOrchardOwnersPaged$Params,
} from '@api/fn/users/users-get-orchard-owners-paged';
import {
  usersGetOrchardOwnerById,
  UsersGetOrchardOwnerById$Params,
} from '@api/fn/users/users-get-orchard-owner-by-id';
import {
  usersCreateOrchardOwner,
  UsersCreateOrchardOwner$Params,
} from '@api/fn/users/users-create-orchard-owner';
import {
  usersUpdateOrchardOwner,
  UsersUpdateOrchardOwner$Params,
} from '@api/fn/users/users-update-orchard-owner';
import {
  usersToggleOrchardOwnerStatus,
  UsersToggleOrchardOwnerStatus$Params,
} from '@api/fn/users/users-toggle-orchard-owner-status';
import {
  usersUnlockOrchardOwner,
  UsersUnlockOrchardOwner$Params,
} from '@api/fn/users/users-unlock-orchard-owner';
import {
  usersResetOrchardOwnerAccess,
  UsersResetOrchardOwnerAccess$Params,
} from '@api/fn/users/users-reset-orchard-owner-access';
import {
  memberOrchardsGetAvailable,
  MemberOrchardsGetAvailable$Params,
} from '@api/fn/member-orchards/member-orchards-get-available';

/**
 * Feature gateway for orchard owner account management (UC-006 to UC-009).
 */
@Injectable({ providedIn: 'root' })
export class OrchardOwnersService {
  private readonly api = inject(Api);
  /**
   * Requests mailbox verification before changing an owner's recovery email.
   * @param params - Target, email, reason and original version.
   * @returns {Promise<void>} Completion of delivery request.
   */
  requestEmailChange(params: UsersRequestOrchardOwnerEmailChange$Params): Promise<void> {
    return this.api.invoke(usersRequestOrchardOwnerEmailChange, params, this.context());
  }

  /**
   * Creates a context that lets the feature render validation errors itself.
   * @returns {HttpContext} Context flagged for feature-level form errors.
   */
  private context(): HttpContext {
    return new HttpContext().set(FEATURE_FORM_ERRORS, true);
  }

  /**
   * Reads one page of orchard owner accounts.
   * @param params - Pagination parameters.
   * @returns {Promise<PaginatedListOfOrchardOwnerDto>} Items and pagination metadata.
   */
  list(params: UsersGetOrchardOwnersPaged$Params): Promise<PaginatedListOfOrchardOwnerDto> {
    return this.api.invoke(usersGetOrchardOwnersPaged, params, this.context());
  }

  /**
   * Reads one orchard owner account with its current version and effective status.
   * @param params - Owner ID.
   * @returns {Promise<OrchardOwnerDto>} Owner detail.
   */
  get(params: UsersGetOrchardOwnerById$Params): Promise<OrchardOwnerDto> {
    return this.api.invoke(usersGetOrchardOwnerById, params, this.context());
  }

  /**
   * Creates an orchard owner account linked to an available orchard (UC-006).
   * @param params - Create command.
   * @returns {Promise<CreateOrchardOwnerResponseDto>} Created account summary.
   */
  create(params: UsersCreateOrchardOwner$Params): Promise<CreateOrchardOwnerResponseDto> {
    return this.api.invoke(usersCreateOrchardOwner, params, this.context());
  }

  /**
   * Updates an owner's full name, email and phone (UC-007).
   * @param params - Owner ID and update body with row version.
   * @returns {Promise<void>} Resolves when saved.
   */
  update(params: UsersUpdateOrchardOwner$Params): Promise<void> {
    return this.api.invoke(usersUpdateOrchardOwner, params, this.context());
  }

  /**
   * Activates or deactivates an owner account (UC-008).
   * @param params - Owner ID, target state, reason and row version.
   * @returns {Promise<void>} Resolves when the status changed.
   */
  setStatus(params: UsersToggleOrchardOwnerStatus$Params): Promise<void> {
    return this.api.invoke(usersToggleOrchardOwnerStatus, params, this.context());
  }

  /**
   * Clears a temporary sign-in lock (UC-009).
   * @param params - Owner ID and reason.
   * @returns {Promise<void>} Resolves when unlocked.
   */
  unlock(params: UsersUnlockOrchardOwner$Params): Promise<void> {
    return this.api.invoke(usersUnlockOrchardOwner, params, this.context());
  }

  /**
   * Resets an owner's access and issues a one-time temporary password (UC-009).
   * @param params - Owner ID, identity confirmation, reason and row version.
   * @returns {Promise<ResetOrchardOwnerAccessResponseDto>} Temporary password to hand over once.
   */
  resetAccess(
    params: UsersResetOrchardOwnerAccess$Params,
  ): Promise<void> {
    return this.api.invoke(usersResetOrchardOwnerAccess, params, this.context());
  }

  /**
   * Lists active orchards that do not have an owner yet.
   * @param params - Pagination parameters.
   * @returns {Promise<PaginatedListOfMemberOrchardDto>} Available orchards.
   */
  availableOrchards(
    params: MemberOrchardsGetAvailable$Params,
  ): Promise<PaginatedListOfMemberOrchardDto> {
    return this.api.invoke(memberOrchardsGetAvailable, params, this.context());
  }
}
