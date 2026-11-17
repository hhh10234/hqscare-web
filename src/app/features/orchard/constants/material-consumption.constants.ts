import { MaterialConsumptionFilter } from '../models/material-consumption.model';

/** Default report filters include the entire orchard. */
export const MATERIAL_CONSUMPTION_DEFAULT_FILTER: Readonly<MaterialConsumptionFilter> = {
  zoneId: null,
  cropSeasonId: null,
  inventoryItemId: null,
  fromDate: null,
  toDate: null,
};

/** Default number of rows per report page. */
export const MATERIAL_CONSUMPTION_DEFAULT_PAGE_SIZE = 12;

/** English-text i18n key with quantity and unit parameters. */
export const MATERIAL_UNKNOWN_COST_LABEL = 'Missing unit cost: {{quantity}} {{unit}}';
