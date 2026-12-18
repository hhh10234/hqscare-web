import { Type } from '@angular/core';
import { Routes } from '@angular/router';
import { ROUTE_LINKS } from '@core/routing/constants/routes.constants';
import { MEMBER_ORCHARDS_ROUTES } from '@features/member-management/member-orchards/member-orchards.routes';
import {
  EmbeddedOwnerCreate,
  ORCHARD_REGISTER_OWNER_CREATE,
} from '@features/member-management/member-orchards/components/orchard-register/embedded-owner-create';
import { OwnerCreate } from '@features/member-management/orchard-owners/components/owner-create/owner-create';

import { memberManagementRoute } from '@features/member-management/member-management.routes';

const ownerCreate: Type<EmbeddedOwnerCreate> = OwnerCreate;

const memberOrchardRoutes = MEMBER_ORCHARDS_ROUTES.map((branch) => ({
  ...branch,
  children: branch.children?.map((route) =>
    route.data?.['routeItem'] === ROUTE_LINKS.orchards
      ? {
          ...route,
          providers: [
            ...(route.providers ?? []),
            { provide: ORCHARD_REGISTER_OWNER_CREATE, useValue: ownerCreate },
          ],
        }
      : route,
  ),
}));

export const MEMBER_ORCHARDS_APP_ROUTES: Routes = [memberManagementRoute(memberOrchardRoutes)];
