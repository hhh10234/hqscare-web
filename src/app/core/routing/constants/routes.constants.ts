import type { RouterChildModel } from '../models/router-item.model';

type RouteRegistry<Tree extends RouterChildModel> = Tree & {
  [Key in keyof Tree]: { router: string } & (Tree[Key] extends {
    child: infer Children extends RouterChildModel;
  }
    ? { child: RouteRegistry<Children> }
    : unknown);
};

/**
 * Assigns absolute URLs to pages and prefixes using the registry path segments.
 * @param tree - Registry branch to populate.
 * @param parent - Absolute path to the parent, or an empty string at the root.
 * @returns {void} Updates the branch and its children in place.
 */
function setRouteUrls<Tree extends RouterChildModel>(
  tree: Tree,
  parent: string,
): asserts tree is RouteRegistry<Tree> {
  for (const item of Object.values(tree)) {
    const path = item.path ? parent + '/' + item.path : parent;
    item.router = path || '/';
    if (item.child) setRouteUrls(item.child, path);
  }
}

/**
 * Resolves the absolute route URLs once before the registry is exposed to callers.
 * @param tree - Declarative registry with relative path segments.
 * @returns {RouteRegistry<Tree>} The same registry with its absolute page URLs.
 */
function defineRouteTree<Tree extends RouterChildModel>(tree: Tree): RouteRegistry<Tree> {
  setRouteUrls(tree, '');
  return tree;
}

const protectedPage = { protected: true, displayInNav: false };
const cooperativePage = { ...protectedPage, role: ['CooperativeRepresentative'] };
const orchardOwnerPage = { ...protectedPage, role: ['OrchardOwner'] };
const catalogPage = { ...protectedPage, role: ['CooperativeRepresentative', 'OrchardOwner'] };
const bothRolesPage = { ...protectedPage, role: ['OrchardOwner', 'CooperativeRepresentative'] };

const inputProductPage = {
  path: 'input-products',
  title: 'Input Product Catalog',
  icon: 'pi pi-box',
  ...catalogPage,
  displayInNav: true,
};

/** Route metadata organized by URL segment. Branches without a page only declare their path. */
export const ROUTES_REGISTRY = defineRouteTree({
  forbidden: {
    path: '403',
    title: '403 - Forbidden',
    displayInNav: false,
    protected: false,
  },

  notFound: {
    path: '404',
    title: '404 - Not Found',
    displayInNav: false,
    protected: false,
  },

  overview: {
    path: 'overview',
    title: 'Overview',
    displayInNav: true,
    icon: 'pi pi-chart-bar',
    protected: true,
  },

  careTasks: {
    path: 'care-tasks',
    title: 'Care Tasks',
    ...orchardOwnerPage,
    child: {
      detail: {
        path: ':id',
        title: 'Care Task Details',
        ...orchardOwnerPage,
      },
    },
  },

  cropSeasons: {
    path: 'crop-seasons',
    title: 'Crop Seasons',
    ...orchardOwnerPage,
    child: {
      detail: {
        path: ':id',
        title: 'Crop Season Details',
        ...orchardOwnerPage,
        child: {
          phiEvidence: {
            path: 'phi-evidence',
            title: 'PHI evidence',
            ...bothRolesPage,
          },
        },
      },
    },
  },

  profile: {
    path: 'profile',
    title: 'My profile',
    icon: 'pi pi-id-card',
    ...catalogPage,
    displayInNav: true,
  },

  orchardManagement: {
    path: 'orchard-management',
    child: {
      orchardMap: {
        path: 'orchard-map',
        title: 'Orchard Map Workspace',
        ...orchardOwnerPage,
      },
      plants: {
        path: 'plants',
        title: 'Orchard Plants',
        ...orchardOwnerPage,
        child: {
          register: {
            path: 'register',
            title: 'Register Plants',
            ...orchardOwnerPage,
          },
          positions: {
            path: 'positions',
            child: {
              history: {
                path: ':positionId',
                title: 'Plant Position History',
                ...orchardOwnerPage,
              },
            },
          },
          detail: {
            path: ':id',
            title: 'Plant Details',
            ...orchardOwnerPage,
          },
        },
      },
      inspections: {
        path: 'inspections',
        title: 'Field Inspections',
        ...orchardOwnerPage,
        child: {
          detail: {
            path: ':id',
            title: 'Inspection Details',
            ...orchardOwnerPage,
          },
        },
      },
      findings: {
        path: 'findings',
        title: 'Abnormal Findings',
        ...orchardOwnerPage,
        child: {
          detail: {
            path: ':id',
            title: 'Finding Details',
            ...orchardOwnerPage,
          },
        },
      },
    },
  },

  memberManagement: {
    path: 'member-management',
    child: {
      orchards: {
        path: 'member-orchards',
        title: 'Member orchards',
        icon: 'pi pi-map',
        ...cooperativePage,
        displayInNav: true,
        child: {
          detail: {
            path: ':id',
            title: 'Orchard details',
            icon: 'pi pi-map-marker',
            ...cooperativePage,
          },
        },
      },

      orchardOwners: {
        path: 'orchard-owners',
        title: 'Orchard owner accounts',
        icon: 'pi pi-users',
        ...cooperativePage,
        displayInNav: true,
        child: {
          detail: {
            path: ':id',
            title: 'Orchard owner account',
            icon: 'pi pi-user',
            ...cooperativePage,
          },
        },
      },
    },
  },
  supplies: {
    path: 'supplies',
    child: {
      inventoryItems: {
        path: 'inventory-items',
        title: 'Orchard Inventory',
        ...orchardOwnerPage,
      },

      inputCampaigns: {
        path: 'input-campaigns',
        title: 'Input purchase rounds',
        icon: 'pi pi-shopping-bag',
        ...catalogPage,
        displayInNav: true,
        child: {
          detail: {
            path: ':id',
            title: 'Purchase round details',
            ...catalogPage,
            child: {
              coordination: {
                path: 'coordination',
                title: 'Cooperative coordination',
                ...cooperativePage,
              },
              purchase: {
                path: 'purchase',
                title: 'Confirm purchase',
                ...cooperativePage,
              },
              allocations: {
                path: 'allocations',
                title: 'Manage allocations',
                ...cooperativePage,
              },
            },
          },
        },
      },

      materialConsumption: {
        path: 'material-consumption',
        title: 'Material Consumption',
        ...orchardOwnerPage,
      },

      inputProducts: { ...inputProductPage },

      supplyCapacity: {
        path: 'supply-capacity',
        title: 'Supply capacity',
        icon: 'pi pi-chart-bar',
        ...cooperativePage,
        displayInNav: true,
      },

      outputContracts: {
        path: 'output-contracts',
        title: 'Output contracts',
        icon: 'pi pi-file-edit',
        ...cooperativePage,
        displayInNav: true,
        child: {
          detail: {
            path: ':id',
            title: 'Output contract details',
            icon: 'pi pi-file',
            ...cooperativePage,
          },
        },
      },
    },
  },
  harvestSupply: {
    path: 'harvest-supply',
    child: {
      harvests: {
        path: 'harvests',
        title: 'Harvests',
        ...orchardOwnerPage,
      },

      supplyBoard: {
        path: 'supply-requests',
        title: 'Supply requests',
        icon: 'pi pi-megaphone',
        ...orchardOwnerPage,
        displayInNav: true,
      },

      myDeliveryLots: {
        path: 'my-delivery-lots',
        title: 'My delivery lots',
        icon: 'pi pi-truck',
        ...orchardOwnerPage,
        displayInNav: true,
      },

      mySupplyContributions: {
        path: 'my-supply-contributions',
        title: 'Supply progress',
        icon: 'pi pi-chart-bar',
        ...orchardOwnerPage,
        displayInNav: true,
      },

      mySettlements: {
        path: 'my-settlements',
        title: 'My settlement statements',
        icon: 'pi pi-wallet',
        ...orchardOwnerPage,
        displayInNav: true,
      },
    },
  },
  costManagement: {
    path: 'cost-management',
    child: {
      laborCosts: {
        path: 'labor-costs',
        title: 'Labor Costs',
        ...orchardOwnerPage,
      },

      operationalExpenses: {
        path: 'operational-expenses',
        title: 'Operational Expenses',
        ...orchardOwnerPage,
      },

      costSummary: {
        path: 'cost-summary',
        title: 'Operational Cost Summary',
        ...orchardOwnerPage,
      },
    },
  },
  monitoring: {
    path: 'monitoring',
    child: {
      owner: {
        path: 'owner',
        title: 'Owner Operational Monitoring',
        icon: 'pi pi-chart-line',
        ...orchardOwnerPage,
      },
      cooperative: {
        path: 'cooperative',
        title: 'Cooperative Coordination Monitoring',
        icon: 'pi pi-chart-bar',
        ...cooperativePage,
      },
      compare: {
        path: 'compare',
        title: 'Season Compare',
        icon: 'pi pi-sliders-h',
        ...orchardOwnerPage,
      },
      productionSummary: {
        path: 'production-summary',
        title: 'Production Summary',
        icon: 'pi pi-file',
        ...bothRolesPage,
      },
      seasonResults: {
        path: 'season-results',
        title: 'Season Results',
        ...orchardOwnerPage,
      },
    },
  },

  catalogs: {
    path: 'catalogs',
    child: {
      crops: {
        path: 'crops',
        title: 'Crop catalog',
        icon: 'pi pi-apple',
        ...catalogPage,
        displayInNav: true,
        child: {
          fruitType: {
            path: ':fruitTypeId',
            child: {
              varieties: {
                path: 'varieties',
                title: 'Varieties',
                ...catalogPage,
              },
            },
          },
        },
      },
      units: {
        path: 'units',
        title: 'Units',
        icon: 'pi pi-calculator',
        ...catalogPage,
        displayInNav: true,
      },
      varietyLifecycles: {
        path: 'variety-lifecycles',
        title: 'Variety Lifecycles',
        ...orchardOwnerPage,
        child: {
          detail: {
            path: ':id',
            title: 'Variety Lifecycle Details',
            ...orchardOwnerPage,
          },
        },
      },

      inputProducts: { ...inputProductPage },
    },
  },

  vietgapGovernance: {
    path: 'vietgap-governance',
    child: {
      varietyLifecycles: {
        path: 'variety-lifecycles',
        title: 'VietGAP protocols',
        ...cooperativePage,
        displayInNav: true,
        icon: 'pi pi-sitemap',
        child: {
          detail: {
            path: ':id',
            title: 'Variety Lifecycle Details',
            ...cooperativePage,
            icon: 'pi pi-sitemap',
          },
        },
      },

      exceptions: {
        path: 'exceptions',
        title: 'Protocol exceptions',
        ...cooperativePage,
        displayInNav: true,
        icon: 'pi pi-exclamation-circle',
      },

      protocolCompliance: {
        path: 'protocol-compliance',
        title: 'VietGAP compliance report',
        ...cooperativePage,
        displayInNav: true,
        icon: 'pi pi-verified',
        child: {
          deviations: {
            path: 'deviations',
            child: {
              detail: {
                path: ':adjustmentId',
                title: 'Adjustment details',
                ...cooperativePage,
                icon: 'pi pi-file',
              },
            },
          },
          orchards: {
            path: 'orchards',
            child: {
              detail: {
                path: ':orchardId',
                title: 'Orchard VietGAP report',
                ...cooperativePage,
                icon: 'pi pi-sitemap',
              },
            },
          },
        },
      },
    },
  },
  auth: {
    path: 'auth',
    child: {
      login: {
        path: 'login',
        title: 'Login',
        displayInNav: false,
        icon: 'pi pi-sign-in',
        protected: false,
        guestOnly: true,
      },
      forgotPassword: {
        path: 'forgot-password',
        title: 'Forgot Password',
        displayInNav: false,
        icon: 'pi pi-key',
        protected: false,
        guestOnly: true,
      },
      resetPassword: {
        path: 'reset-password',
        title: 'Reset Password',
        displayInNav: false,
        icon: 'pi pi-refresh',
        protected: false,
        guestOnly: true,
      },
      resetAccess: {
        path: 'reset-access',
        title: 'Reset account access',
        displayInNav: false,
        protected: false,
        guestOnly: false,
      },
    },
  },

  notifications: {
    path: 'notifications',
    title: 'Notifications',
    icon: 'pi pi-bell',
    ...bothRolesPage,
    displayInNav: true,
  },

  workerPortal: {
    path: 'worker-portal',
    title: 'Worker Portal',
    displayInNav: false,
    protected: false,
  },
});

const authPages = ROUTES_REGISTRY.auth.child;
const catalogPages = ROUTES_REGISTRY.catalogs.child;
const suppliesPages = ROUTES_REGISTRY.supplies.child;
const inputCampaignPages = suppliesPages.inputCampaigns.child;
const memberPages = ROUTES_REGISTRY.memberManagement.child;
const harvestPages = ROUTES_REGISTRY.harvestSupply.child;
const costPages = ROUTES_REGISTRY.costManagement.child;
const orchardManagementPages = ROUTES_REGISTRY.orchardManagement.child;
const governancePages = ROUTES_REGISTRY.vietgapGovernance.child;
const monitoringPages = ROUTES_REGISTRY.monitoring.child;

/** Named destinations for navigation. Each value is a reference to its registry node. */
export const ROUTE_LINKS = {
  overview: ROUTES_REGISTRY.overview,
  orchards: memberPages.orchards,
  orchardDetail: memberPages.orchards.child.detail,
  orchardOwners: memberPages.orchardOwners,
  orchardOwnerDetail: memberPages.orchardOwners.child.detail,
  profile: ROUTES_REGISTRY.profile,
  crops: catalogPages.crops,
  units: catalogPages.units,
  inputProducts: catalogPages.inputProducts,
  ownerInputProducts: suppliesPages.inputProducts,
  inputCampaigns: suppliesPages.inputCampaigns,
  inputCampaignCoordination: inputCampaignPages.detail.child.coordination,
  inputCampaignPurchase: inputCampaignPages.detail.child.purchase,
  inputCampaignAllocations: inputCampaignPages.detail.child.allocations,
  inputCampaignDetail: inputCampaignPages.detail,
  supplyCapacity: suppliesPages.supplyCapacity,
  outputContracts: suppliesPages.outputContracts,
  outputContractDetail: suppliesPages.outputContracts.child.detail,
  supplyBoard: harvestPages.supplyBoard,
  myDeliveryLots: harvestPages.myDeliveryLots,
  mySupplyContributions: harvestPages.mySupplyContributions,
  mySettlements: harvestPages.mySettlements,
  login: authPages.login,
  forgotPassword: authPages.forgotPassword,
  resetPassword: authPages.resetPassword,
  resetAccess: authPages.resetAccess,
  forbidden: ROUTES_REGISTRY.forbidden,
  notFound: ROUTES_REGISTRY.notFound,
  orchardMap: orchardManagementPages.orchardMap,
  orchardInventoryItems: suppliesPages.inventoryItems,
  orchardLaborCosts: costPages.laborCosts,
  orchardOperationalExpenses: costPages.operationalExpenses,
  orchardCostSummary: costPages.costSummary,
  orchardMaterialConsumption: suppliesPages.materialConsumption,
  orchardHarvests: harvestPages.harvests,
  orchardSeasonResults: monitoringPages.seasonResults,
  orchardVarietyLifecycles: catalogPages.varietyLifecycles,
  cooperativeVarietyLifecycles: governancePages.varietyLifecycles,
  cooperativeProtocolExceptions: governancePages.exceptions,
  cooperativeProtocolCompliance: governancePages.protocolCompliance,
  orchardProtocolCompliance: governancePages.protocolCompliance.child.orchards.child.detail,
  protocolDeviationDetail: governancePages.protocolCompliance.child.deviations.child.detail,
  cooperativeVarietyLifecycleDetail: governancePages.varietyLifecycles.child.detail,
  orchardVarietyLifecycleDetail: catalogPages.varietyLifecycles.child.detail,
  orchardCropSeasons: ROUTES_REGISTRY.cropSeasons,
  orchardCropSeasonDetail: ROUTES_REGISTRY.cropSeasons.child.detail,
  cropSeasonPhiEvidence: ROUTES_REGISTRY.cropSeasons.child.detail.child.phiEvidence,
  orchardCareTasks: ROUTES_REGISTRY.careTasks,
  orchardCareTaskDetail: ROUTES_REGISTRY.careTasks.child.detail,
  orchardPlants: orchardManagementPages.plants,
  orchardPlantRegister: orchardManagementPages.plants.child.register,
  orchardPlantPositionHistory: orchardManagementPages.plants.child.positions.child.history,
  orchardPlantDetail: orchardManagementPages.plants.child.detail,
  orchardInspections: orchardManagementPages.inspections,
  orchardInspectionDetail: orchardManagementPages.inspections.child.detail,
  orchardFindings: orchardManagementPages.findings,
  orchardFindingDetail: orchardManagementPages.findings.child.detail,
  monitoringOwner: monitoringPages.owner,
  monitoringCooperative: monitoringPages.cooperative,
  monitoringCompare: monitoringPages.compare,
  monitoringProductionSummary: monitoringPages.productionSummary,
  notifications: ROUTES_REGISTRY.notifications,
  workerPortal: ROUTES_REGISTRY.workerPortal,
  cropVarieties: catalogPages.crops.child.fruitType.child.varieties,
} satisfies RouterChildModel;
