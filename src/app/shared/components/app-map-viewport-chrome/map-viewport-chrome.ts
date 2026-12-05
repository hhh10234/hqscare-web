import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ZoneMapAttributionSegment } from '@shared/components/app-zone-map-picker/models/zone-map-picker.model';
import {
  MAPTILER_LOGO_ASSET_PATH,
  MAPTILER_SITE_URL,
} from '@shared/components/app-zone-map-picker/utils/zone-map-satellite.util';
import { ButtonModule } from 'primeng/button';
import { Tooltip } from 'primeng/tooltip';

/**
 * Shared in-canvas HUD chrome for compact/modal OpenLayers map viewports,
 * unifying zoom controls, base-map toggle, legend pill, grid fallback,
 * and centered MapTiler satellite attribution across the application.
 */
@Component({
  selector: 'app-map-viewport-chrome',
  standalone: true,
  imports: [CommonModule, TranslatePipe, ButtonModule, Tooltip],
  templateUrl: './map-viewport-chrome.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MapViewportChrome {
  readonly heightClass = input<string>('h-72 sm:h-80');
  readonly isSatelliteAvailable = input<boolean>(false);
  readonly isTilesEnabled = input<boolean>(true);
  readonly attribution = input<readonly ZoneMapAttributionSegment[]>([]);
  readonly showLegend = input<boolean>(true);
  readonly zoomInTestId = input<string | null>(null);
  readonly zoomOutTestId = input<string | null>(null);
  readonly fitTestId = input<string | null>(null);
  readonly tilesToggleTestId = input<string | null>(null);
  readonly attributionTestId = input<string | null>(null);

  readonly zoomIn = output<void>();
  readonly zoomOut = output<void>();
  readonly fitExtent = output<void>();
  readonly toggleTiles = output<void>();
  readonly viewportMouseLeave = output<void>();

  readonly mapTilerLogoSrc = MAPTILER_LOGO_ASSET_PATH;
  readonly mapTilerSiteUrl = MAPTILER_SITE_URL;
}
