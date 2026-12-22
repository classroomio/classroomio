import type { TKbSourceProvider } from '@cio/db/types';

export interface KbSourceContainerInfo {
  externalId: string;
  name: string;
  url: string | null;
  pageCount: number;
}

export interface KbSourceExternalPage {
  externalId: string;
  containerExternalId: string;
  parentExternalId: string | null;
  title: string;
  url: string | null;
  version: string;
  position: number;
  isRestricted?: boolean;
}

export interface KbSourceDownload {
  bytes: Buffer;
  contentType: string;
  fileName: string;
}

/** `too_large` means the body passed the download cap and was not read; null means the download failed. */
export type KbSourceDownloadResult = KbSourceDownload | 'too_large' | null;

export type KbSourceContentPart =
  | { kind: 'html'; html: string }
  | { kind: 'image'; ref: string; revision: string; alt: string; download: () => Promise<KbSourceDownloadResult> }
  | { kind: 'file'; ref: string; revision: string; name: string; download: () => Promise<KbSourceDownloadResult> };

export interface KbSourceConnector {
  provider: TKbSourceProvider;
  listContainers(): Promise<KbSourceContainerInfo[]>;
  /** Lists every page in the given containers with enough metadata to detect changes; no bodies. */
  listPages(containerExternalIds: string[]): Promise<KbSourceExternalPage[]>;
  /** Whether the page has read restrictions in the source. Providers without restrictions return false. */
  isRestricted(page: KbSourceExternalPage): Promise<boolean>;
  fetchContent(page: KbSourceExternalPage): Promise<KbSourceContentPart[]>;
}

export interface KbSourceTokens {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: string | null;
}

export interface KbSourceAccount {
  externalAccountId: string;
  accountName: string;
  accountUrl: string | null;
}

export interface KbSourceSession {
  accessToken(): Promise<string>;
  /** Refreshes and stores a new token pair, returning the new access token. */
  refresh(): Promise<string>;
}
