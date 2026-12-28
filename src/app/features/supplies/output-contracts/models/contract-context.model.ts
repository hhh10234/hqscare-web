import { OutputContractItemResponse as OutputContractItemDto } from '@api/models';
import { ContractLookups } from './contract-lookups.model';

/**
 * Contract data shared by every panel of the contract workspace.
 */
export interface ContractContext {
  /** Output contract UUID. */
  readonly contractId: string;
  /** Whether the contract is still Open (mutations are allowed). */
  readonly open: boolean;
  /** Whether the contract was completed or closed short, so orchards can be settled (UC-097). */
  readonly ended?: boolean;
  /** Last day of the contract; nothing can be due after it. */
  readonly expiryDate?: string | null;
  /** Contract items with commercial terms. */
  readonly items: readonly OutputContractItemDto[];
  /** Catalogs and orchards used to label rows. */
  readonly lookups: ContractLookups;
}
