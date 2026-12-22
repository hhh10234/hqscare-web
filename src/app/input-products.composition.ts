import {
  CATALOG_INPUT_PRODUCTS_ROUTE,
  loadInputProducts,
} from '@features/catalogs/input-products/input-products.routes';
import { createOwnerInputProductsRoute } from '@features/supplies/input-products/input-products.routes';

export { CATALOG_INPUT_PRODUCTS_ROUTE };

export const OWNER_INPUT_PRODUCTS_ROUTE = createOwnerInputProductsRoute(loadInputProducts);
