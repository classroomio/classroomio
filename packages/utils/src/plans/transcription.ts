import { PLAN } from './constants';

/** Minutes every Starter, Growth, Scale or Enterprise account gets once, the first time it turns transcription on. */
export const TRANSCRIPTION_WELCOME_MINUTES = 30;

export const TRANSCRIPTION_PACK_IDS = ['5h', '10h', '50h'] as const;
export type TranscriptionPackId = (typeof TRANSCRIPTION_PACK_IDS)[number];

export type TranscriptionPack = {
  id: TranscriptionPackId;
  minutes: number;
  priceUsdCents: number;
  /** Polar one-time product. The webhook reads the minutes from this table by product id, never from the checkout. */
  productId: string;
};

export const TRANSCRIPTION_PACKS: readonly TranscriptionPack[] = [
  { id: '5h', minutes: 300, priceUsdCents: 500, productId: 'b20d1cdd-8109-4c6f-9c94-2e1463dd45da' },
  { id: '10h', minutes: 600, priceUsdCents: 1_000, productId: '66348808-d87d-4c62-a5fe-45ffb7239616' },
  { id: '50h', minutes: 3_000, priceUsdCents: 4_500, productId: 'ae8cde80-4e94-4049-9875-05f1f01ebf8c' }
];

export const TRANSCRIPTION_PACK_CHECKOUT_KIND = 'transcription_pack';

export function getTranscriptionPack(packId: string | null | undefined): TranscriptionPack | null {
  return TRANSCRIPTION_PACKS.find((pack) => pack.id === packId) ?? null;
}

export function getTranscriptionPackForProductId(productId: string | null | undefined): TranscriptionPack | null {
  if (!productId) return null;

  return TRANSCRIPTION_PACKS.find((pack) => pack.productId === productId) ?? null;
}

/** Plans that can buy transcription minutes: every plan that can upload video. */
const TRANSCRIPTION_PURCHASE_PLANS: readonly string[] = [
  PLAN.EARLY_ADOPTER,
  PLAN.STARTER,
  PLAN.GROWTH,
  PLAN.SCALE,
  PLAN.ENTERPRISE
];

export function canBuyTranscriptionMinutes(planName: string | null | undefined): boolean {
  return typeof planName === 'string' && TRANSCRIPTION_PURCHASE_PLANS.includes(planName);
}

const TRANSCRIPTION_WELCOME_PLANS: readonly string[] = [PLAN.STARTER, PLAN.GROWTH, PLAN.SCALE, PLAN.ENTERPRISE];

export function getsTranscriptionWelcomeMinutes(planName: string | null | undefined): boolean {
  return typeof planName === 'string' && TRANSCRIPTION_WELCOME_PLANS.includes(planName);
}

/** Minutes a video of this length uses: whole minutes, rounded up, at least one. */
export function transcriptionMinutesForDuration(durationSeconds: number | null | undefined): number {
  const seconds = Number(durationSeconds);
  if (!Number.isFinite(seconds) || seconds <= 0) return 1;

  return Math.max(1, Math.ceil(seconds / 60));
}

/** Formats minutes for plan cards and meters, e.g. 45 min, 5 h, 20 h 30 min. */
export function formatTranscriptionMinutes(minutes: number): string {
  if (!Number.isFinite(minutes)) return 'Unlimited';

  const whole = Math.max(0, Math.round(minutes));
  const hours = Math.floor(whole / 60);
  const rest = whole % 60;

  if (hours === 0) return `${rest} min`;
  if (rest === 0) return `${hours} h`;

  return `${hours} h ${rest} min`;
}
