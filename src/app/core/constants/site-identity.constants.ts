const LOGO_SHORT_PATH = 'logos/logo-short.svg';

export interface SiteIdentity {
  readonly title: string;
  readonly logo: string;
  readonly logoShort: string;
  readonly favicon: string;
}

export const SITE_IDENTITY: SiteIdentity = Object.freeze({
  title: 'HQSCare',
  logo: '/logos/logo-full.svg',
  logoShort: `/${LOGO_SHORT_PATH}`,
  favicon: LOGO_SHORT_PATH,
});
