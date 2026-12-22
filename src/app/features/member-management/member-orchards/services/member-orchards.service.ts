import {
  usersGetOrchardOwnersPaged,
  UsersGetOrchardOwnersPaged$Params,
} from '@api/fn/users/users-get-orchard-owners-paged';
import {
  usersCreateOrchardOwner,
  UsersCreateOrchardOwner$Params,
} from '@api/fn/users/users-create-orchard-owner';
import { Injectable, inject } from '@angular/core';
import { HttpContext } from '@angular/common/http';
import { Api } from '@api/api';
import { FEATURE_FORM_ERRORS } from '@core/constants/http-context.constants';
import {
  CreateOrchardOwnerResponse as CreateOrchardOwnerResponseDto,
  PaginatedListOfOrchardOwnerResponse as PaginatedListOfOrchardOwnerDto,
  MemberOrchardDetailResponse as MemberOrchardDetailDto,
  RegisterMemberOrchardResponse as RegisterMemberOrchardResponseDto,
  PaginatedListOfMemberOrchardDetailResponse as PaginatedListOfMemberOrchardDetailDto,
} from '@api/models';
import {
  memberOrchardsGetPaged,
  MemberOrchardsGetPaged$Params,
} from '@api/fn/member-orchards/member-orchards-get-paged';
import {
  memberOrchardsGetMemberOrchardById,
  MemberOrchardsGetMemberOrchardById$Params,
} from '@api/fn/member-orchards/member-orchards-get-member-orchard-by-id';
import {
  memberOrchardsRegisterMemberOrchard,
  MemberOrchardsRegisterMemberOrchard$Params,
} from '@api/fn/member-orchards/member-orchards-register-member-orchard';
import {
  memberOrchardsUpdateInformation,
  MemberOrchardsUpdateInformation$Params,
} from '@api/fn/member-orchards/member-orchards-update-information';
import {
  memberOrchardsUpdateStatus,
  MemberOrchardsUpdateStatus$Params,
} from '@api/fn/member-orchards/member-orchards-update-status';

@Injectable({ providedIn: 'root' })
export class MemberOrchardsService {
  private readonly api = inject(Api);
  /**
   * Reads owner accounts, optionally restricted to accounts available for assignment.
   * @param params - Generated pagination and availability query.
   * @returns {Promise<PaginatedListOfOrchardOwnerDto>} Owner accounts and server pagination.
   */
  owners(params: UsersGetOrchardOwnersPaged$Params): Promise<PaginatedListOfOrchardOwnerDto> {
    return this.api.invoke(
      usersGetOrchardOwnersPaged,
      params,
      new HttpContext().set(FEATURE_FORM_ERRORS, true),
    );
  }
  /**
   * Creates an independent owner account without assigning an orchard.
   * @param params - Generated account creation request.
   * @returns {Promise<CreateOrchardOwnerResponseDto>} The created account, including nullable orchard ID.
   */
  createOwner(params: UsersCreateOrchardOwner$Params): Promise<CreateOrchardOwnerResponseDto> {
    return this.api.invoke(
      usersCreateOrchardOwner,
      params,
      new HttpContext().set(FEATURE_FORM_ERRORS, true),
    );
  }
  /**
   * Reads one orchard page using the generated query contract.
   * @param params - Pagination and optional search/status filters.
   * @returns {Promise<PaginatedListOfMemberOrchardDetailDto>} Backend items and pagination metadata.
   */
  list(params: MemberOrchardsGetPaged$Params): Promise<PaginatedListOfMemberOrchardDetailDto> {
    return this.api.invoke(
      memberOrchardsGetPaged,
      params,
      new HttpContext().set(FEATURE_FORM_ERRORS, true),
    );
  }
  /**
   * Executes the orchard get operation using the generated contract.
   * @param params - Generated operation parameters.
   * @returns {Promise<MemberOrchardDetailDto>} The backend result; empty for write operations.
   */
  get(params: MemberOrchardsGetMemberOrchardById$Params): Promise<MemberOrchardDetailDto> {
    return this.api.invoke(
      memberOrchardsGetMemberOrchardById,
      params,
      new HttpContext().set(FEATURE_FORM_ERRORS, true),
    );
  }
  /**
   * Executes the orchard register operation using the generated contract.
   * @param params - Generated operation parameters.
   * @returns {Promise<RegisterMemberOrchardResponseDto>} The backend result; empty for write operations.
   */
  register(
    params: MemberOrchardsRegisterMemberOrchard$Params,
  ): Promise<RegisterMemberOrchardResponseDto> {
    return this.api.invoke(
      memberOrchardsRegisterMemberOrchard,
      params,
      new HttpContext().set(FEATURE_FORM_ERRORS, true),
    );
  }
  /**
   * Executes the orchard update operation using the generated contract.
   * @param params - Generated operation parameters.
   * @returns {Promise<void>} The backend result; empty for write operations.
   */
  update(params: MemberOrchardsUpdateInformation$Params): Promise<void> {
    return this.api.invoke(
      memberOrchardsUpdateInformation,
      params,
      new HttpContext().set(FEATURE_FORM_ERRORS, true),
    );
  }
  /**
   * Executes the orchard status operation using the generated contract.
   * @param params - Generated operation parameters.
   * @returns {Promise<void>} The backend result; empty for write operations.
   */
  status(params: MemberOrchardsUpdateStatus$Params): Promise<void> {
    return this.api.invoke(
      memberOrchardsUpdateStatus,
      params,
      new HttpContext().set(FEATURE_FORM_ERRORS, true),
    );
  }
}
