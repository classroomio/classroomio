import type { Component } from 'svelte';

import type { OrgLandingPageTheme } from '../../org-landing-page/types';
import {
  nav as minimalNav,
  hero as minimalHero,
  courseCard as minimalCourseCard,
  coursesGridClass as minimalGridClass
} from '../../org-landing-page/minimal';
import {
  nav as boldNav,
  hero as boldHero,
  courseCard as boldCourseCard,
  coursesGridClass as boldGridClass
} from '../../org-landing-page/bold';
import {
  nav as classicNav,
  hero as classicHero,
  courseCard as classicCourseCard,
  coursesGridClass as classicGridClass
} from '../../org-landing-page/classic';
import {
  nav as saasNav,
  hero as saasHero,
  courseCard as saasCourseCard,
  coursesGridClass as saasGridClass
} from '../../org-landing-page/saas';
import {
  nav as techNav,
  hero as techHero,
  courseCard as techCourseCard,
  coursesGridClass as techGridClass
} from '../../org-landing-page/tech';
import {
  nav as studioNav,
  hero as studioHero,
  courseCard as studioCourseCard,
  coursesGridClass as studioGridClass
} from '../../org-landing-page/studio';
import {
  nav as corporateNav,
  hero as corporateHero,
  courseCard as corporateCourseCard,
  coursesGridClass as corporateGridClass
} from '../../org-landing-page/corporate';
import {
  nav as terminalNav,
  hero as terminalHero,
  courseCard as terminalCourseCard,
  coursesGridClass as terminalGridClass
} from '../../org-landing-page/terminal';
import {
  nav as editorialNav,
  hero as editorialHero,
  courseCard as editorialCourseCard,
  coursesGridClass as editorialGridClass
} from '../../org-landing-page/editorial';
import {
  nav as vibrantNav,
  hero as vibrantHero,
  courseCard as vibrantCourseCard,
  coursesGridClass as vibrantGridClass
} from '../../org-landing-page/vibrant';
import {
  nav as quartzNav,
  hero as quartzHero,
  courseCard as quartzCourseCard,
  coursesGridClass as quartzGridClass
} from '../../org-landing-page/quartz';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyComponent = Component<any>;

export type ThemeComponents = {
  nav: AnyComponent;
  hero: AnyComponent;
  courseCard: AnyComponent;
  coursesGridClass: string;
};

/**
 * Each theme's existing nav, hero and course card, registered as the theme's default variant of the header, hero and course grid.
 */
export const THEME_COMPONENTS: Record<OrgLandingPageTheme, ThemeComponents> = {
  minimal: { nav: minimalNav, hero: minimalHero, courseCard: minimalCourseCard, coursesGridClass: minimalGridClass },
  bold: { nav: boldNav, hero: boldHero, courseCard: boldCourseCard, coursesGridClass: boldGridClass },
  classic: { nav: classicNav, hero: classicHero, courseCard: classicCourseCard, coursesGridClass: classicGridClass },
  saas: { nav: saasNav, hero: saasHero, courseCard: saasCourseCard, coursesGridClass: saasGridClass },
  tech: { nav: techNav, hero: techHero, courseCard: techCourseCard, coursesGridClass: techGridClass },
  studio: { nav: studioNav, hero: studioHero, courseCard: studioCourseCard, coursesGridClass: studioGridClass },
  corporate: {
    nav: corporateNav,
    hero: corporateHero,
    courseCard: corporateCourseCard,
    coursesGridClass: corporateGridClass
  },
  terminal: {
    nav: terminalNav,
    hero: terminalHero,
    courseCard: terminalCourseCard,
    coursesGridClass: terminalGridClass
  },
  editorial: {
    nav: editorialNav,
    hero: editorialHero,
    courseCard: editorialCourseCard,
    coursesGridClass: editorialGridClass
  },
  vibrant: { nav: vibrantNav, hero: vibrantHero, courseCard: vibrantCourseCard, coursesGridClass: vibrantGridClass },
  quartz: { nav: quartzNav, hero: quartzHero, courseCard: quartzCourseCard, coursesGridClass: quartzGridClass }
};

/** Themes whose hero renders the navigation inside its own background, so the header moves into the hero. */
export const NAV_IN_HERO_THEMES: readonly OrgLandingPageTheme[] = [
  'minimal',
  'saas',
  'tech',
  'studio',
  'corporate',
  'terminal',
  'editorial',
  'vibrant'
];
