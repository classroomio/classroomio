import { vi } from 'vitest';

vi.mock('@cio/db/queries/account', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@cio/db/queries/account')>();

  return { ...actual, isOrganizationReadOnly: vi.fn().mockResolvedValue(false) };
});
