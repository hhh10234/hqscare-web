import { Component } from '@angular/core';
import { Routes } from '@angular/router';
import { ORCHARD_ROUTES } from '@features/orchard/orchard.routes';
import { TranslatePipe } from '@ngx-translate/core';

/**
 * Transient reload component for synthetic preview reset workflow.
 */
@Component({
  standalone: true,
  template: '',
})
export class PreviewReloadComponent {}

/**
 * Component displayed when route context (orchardId) is missing.
 * Renders translated notice without nesting preview host or hardcoding text.
 */
@Component({
  standalone: true,
  imports: [TranslatePipe],
  template: `
    <div
      class="p-6 max-w-xl mx-auto flex flex-col items-center justify-center text-center gap-3 h-full"
    >
      <i class="pi pi-exclamation-circle text-4xl text-muted-color"></i>
      <h2 class="text-xl font-semibold text-color">
        {{ 'Missing Orchard Context' | translate }}
      </h2>
      <p class="text-sm text-muted-color">
        {{
          'An orchard context is required to view boundary and zones. Please select an orchard from the dashboard first.'
            | translate
        }}
      </p>
    </div>
  `,
})
export class PreviewMissingContextComponent {}

/**
 * Route table for synthetic preview host.
 * Reuses actual feature routes directly without modification,
 * defaulting navigation to Synthetic Orchard A.
 */
export const PREVIEW_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    redirectTo: 'orchard/boundary',
  },
  {
    path: '__reload__',
    component: PreviewReloadComponent,
  },
  {
    path: 'missing-context',
    component: PreviewMissingContextComponent,
  },
  ...ORCHARD_ROUTES,
  {
    path: '**',
    redirectTo: 'orchard/boundary',
  },
];
