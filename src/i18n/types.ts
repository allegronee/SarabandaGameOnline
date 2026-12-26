export type LocaleCode = 'it' | 'en' | 'es' | 'fr' | 'de';

export interface LocaleMeta {
  code: LocaleCode;
  name: string;
  nativeName: string;
  flag: string;
  bcp47: string;
  /** 'full' = complete translation, 'beta' = core UI translated & expanding soon */
  status: 'full' | 'beta';
}

export interface TranslationDictionary {
  // Common & Navbar
  'common.tagline': string;
  'common.createMatch': string;
  'common.login': string;
  'common.adminArea': string;
  'common.close': string;
  'common.pointsShort': string;
  'common.language': string;
  'common.languageRolloutNote': string;

  // Home Hero
  'home.heroPill': string;
  'home.heroTitlePrefix': string;
  'home.heroTitleSuffix': string;
  'home.heroSubtitle': string;
  'home.createNewMatch': string;
  'home.gamePinPlaceholder': string;
  'home.joinNow': string;
  'home.badgeReverse': string;
  'home.badgeInstrumental': string;
  'home.badgeVolume': string;
  'home.badgeModes': string;
  'home.badgeSongs': string;

  // Home Showcase
  'home.showcaseKicker': string;
  'home.showcaseTitle': string;
  'home.showcaseAutoLock': string;
  'home.showcaseLockedResume': string;
  'home.showcaseLock': string;
  'home.showcaseUnlock': string;
  'home.tabStage': string;
  'home.tabPlayer': string;
  'home.tabDirector': string;
  'home.tabModes': string;
  'home.tabLibrary': string;
  'home.openDirector': string;
  'home.exploreCommunity': string;

  // Home Role Launch Cards
  'home.cardHostTitle': string;
  'home.cardHostDesc': string;
  'home.cardHostCta': string;
  'home.cardPlayerTitle': string;
  'home.cardPlayerDesc': string;
  'home.cardPlayerCta': string;
  'home.cardDirectorTitle': string;
  'home.cardDirectorDesc': string;
  'home.cardDirectorCta': string;

  // Resumable Session
  'home.interruptedMatch': string;
  'home.roomLabel': string;
  'home.reopenRoom': string;
  'home.reconnect': string;

  // Legal Footer
  'footer.summary': string;
  'footer.colLegal': string;
  'footer.colPrivacy': string;
  'footer.colPlatform': string;
  'footer.terms': string;
  'footer.copyright': string;
  'footer.privacy': string;
  'footer.cookies': string;
  'footer.api': string;
  'footer.security': string;
  'footer.allRightsReserved': string;
  'footer.gdprBadge': string;
  'footer.storageBadge': string;
  'footer.youtubeBadge': string;

  // App Loaders
  'loader.admin': string;
  'loader.host': string;
  'loader.player': string;
  'loader.director': string;
}

export type TranslationKey = keyof TranslationDictionary;
