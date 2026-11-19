import type { Component } from 'svelte';

import ArrowRightIcon from '@lucide/svelte/icons/arrow-right';
import ArrowUpRightIcon from '@lucide/svelte/icons/arrow-up-right';
import CheckIcon from '@lucide/svelte/icons/check';
import UsersIcon from '@lucide/svelte/icons/users';
import BookOpenIcon from '@lucide/svelte/icons/book-open';
import FileTextIcon from '@lucide/svelte/icons/file-text';
import MessageCircleIcon from '@lucide/svelte/icons/message-circle';
import RocketIcon from '@lucide/svelte/icons/rocket';
import ClockIcon from '@lucide/svelte/icons/clock';
import PoundSterlingIcon from '@lucide/svelte/icons/pound-sterling';
import BriefcaseIcon from '@lucide/svelte/icons/briefcase';
import GlobeIcon from '@lucide/svelte/icons/globe';
import AwardIcon from '@lucide/svelte/icons/award';
import ChartColumnIcon from '@lucide/svelte/icons/chart-column';
import StarIcon from '@lucide/svelte/icons/star';
import HeartIcon from '@lucide/svelte/icons/heart';
import ShieldCheckIcon from '@lucide/svelte/icons/shield-check';
import ZapIcon from '@lucide/svelte/icons/zap';
import TargetIcon from '@lucide/svelte/icons/target';
import LightbulbIcon from '@lucide/svelte/icons/lightbulb';
import GraduationCapIcon from '@lucide/svelte/icons/graduation-cap';
import CalendarIcon from '@lucide/svelte/icons/calendar';
import MailIcon from '@lucide/svelte/icons/mail';
import PhoneIcon from '@lucide/svelte/icons/phone';
import PlayIcon from '@lucide/svelte/icons/play';
import VideoIcon from '@lucide/svelte/icons/video';
import LaptopIcon from '@lucide/svelte/icons/laptop';
import CodeIcon from '@lucide/svelte/icons/code';
import DatabaseIcon from '@lucide/svelte/icons/database';
import LayersIcon from '@lucide/svelte/icons/layers';
import SparklesIcon from '@lucide/svelte/icons/sparkles';
import TrendingUpIcon from '@lucide/svelte/icons/trending-up';
import UserCheckIcon from '@lucide/svelte/icons/user-check';
import HandshakeIcon from '@lucide/svelte/icons/handshake';
import Building2Icon from '@lucide/svelte/icons/building-2';
import MapPinIcon from '@lucide/svelte/icons/map-pin';
import LockIcon from '@lucide/svelte/icons/lock';
import SettingsIcon from '@lucide/svelte/icons/settings';
import SearchIcon from '@lucide/svelte/icons/search';
import MenuIcon from '@lucide/svelte/icons/menu';
import XIcon from '@lucide/svelte/icons/x';
import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
import ChevronLeftIcon from '@lucide/svelte/icons/chevron-left';
import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
import QuoteIcon from '@lucide/svelte/icons/quote';
import CircleCheckIcon from '@lucide/svelte/icons/circle-check';
import MessageSquareIcon from '@lucide/svelte/icons/message-square';
import HelpCircleIcon from '@lucide/svelte/icons/help-circle';
import LifeBuoyIcon from '@lucide/svelte/icons/life-buoy';
import NewspaperIcon from '@lucide/svelte/icons/newspaper';

const ICONS: Record<string, Component<{ class?: string }>> = {
  'arrow-right': ArrowRightIcon,
  'arrow-up-right': ArrowUpRightIcon,
  check: CheckIcon,
  users: UsersIcon,
  'book-open': BookOpenIcon,
  'file-text': FileTextIcon,
  'message-circle': MessageCircleIcon,
  rocket: RocketIcon,
  clock: ClockIcon,
  'pound-sterling': PoundSterlingIcon,
  briefcase: BriefcaseIcon,
  globe: GlobeIcon,
  award: AwardIcon,
  'chart-column': ChartColumnIcon,
  star: StarIcon,
  heart: HeartIcon,
  'shield-check': ShieldCheckIcon,
  zap: ZapIcon,
  target: TargetIcon,
  lightbulb: LightbulbIcon,
  'graduation-cap': GraduationCapIcon,
  calendar: CalendarIcon,
  mail: MailIcon,
  phone: PhoneIcon,
  play: PlayIcon,
  video: VideoIcon,
  laptop: LaptopIcon,
  code: CodeIcon,
  database: DatabaseIcon,
  layers: LayersIcon,
  sparkles: SparklesIcon,
  'trending-up': TrendingUpIcon,
  'user-check': UserCheckIcon,
  handshake: HandshakeIcon,
  'building-2': Building2Icon,
  'map-pin': MapPinIcon,
  lock: LockIcon,
  settings: SettingsIcon,
  search: SearchIcon,
  menu: MenuIcon,
  x: XIcon,
  'chevron-down': ChevronDownIcon,
  'chevron-left': ChevronLeftIcon,
  'chevron-right': ChevronRightIcon,
  quote: QuoteIcon,
  'circle-check': CircleCheckIcon,
  'message-square': MessageSquareIcon,
  'help-circle': HelpCircleIcon,
  'life-buoy': LifeBuoyIcon,
  newspaper: NewspaperIcon
};

/** Names an author can pick for a block icon. */
export const SITE_ICON_NAMES: string[] = Object.keys(ICONS);

const ICON_ALIASES: Record<string, string> = {
  'bar-chart': 'chart-column',
  pound: 'pound-sterling',
  book: 'book-open',
  file: 'file-text',
  message: 'message-circle'
};

/**
 * Icon component for a stored icon name. Unknown names fall back to sparkles so a stale name never breaks a block.
 */
export function resolveSiteIcon(name: string | undefined): Component<{ class?: string }> {
  const key = name ? (ICON_ALIASES[name] ?? name) : '';

  return ICONS[key] ?? ICONS.sparkles;
}
