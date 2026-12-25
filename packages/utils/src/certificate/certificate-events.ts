export const CERTIFICATE_EVENT_ACTIONS = ['revoked', 'reinstated'] as const;

export type TCertificateEventAction = (typeof CERTIFICATE_EVENT_ACTIONS)[number];
