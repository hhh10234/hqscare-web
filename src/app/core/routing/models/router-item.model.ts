export type RouterChildModel = Record<string, RouterItemModel>;

export interface RouterItemModel {
  title?: string;
  router?: string;
  path?: string;
  displayInNav?: boolean;
  icon?: string;
  protected?: boolean;
  role?: string[];
  guestOnly?: boolean;
  child?: RouterChildModel;
}
