import { onlineManager } from '@tanstack/react-query';
import { getNetworkStateAsync } from 'expo-network';

import { isOnline } from '@/feature/common/helpers/query-network';

/** Reads the network state now and updates React Query with it. Resolves to whether the device is online. */
export async function recheckNetwork() {
  const state = await getNetworkStateAsync();
  const online = isOnline(state);
  onlineManager.setOnline(online);

  return online;
}
