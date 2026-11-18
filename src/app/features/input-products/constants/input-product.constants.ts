import { InputProductFilter } from '../models/input-product.model';

export const INPUT_PRODUCT_LIMITS = {
  productName: 150,
  category: 50,
  purchasePackage: 100,
  brand: 100,
  manufacturer: 150,
  activeIngredient: 250,
  searchTerm: 100,
} as const;

export const INPUT_PRODUCT_DEFAULT_FILTER: InputProductFilter = {
  searchTerm: '',
  category: '',
  status: null,
};
