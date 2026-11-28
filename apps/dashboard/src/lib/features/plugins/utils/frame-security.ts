import { isIsolatedPluginSubdomainOrigin, isVerifiedFirstPartyPluginId } from '@cio/utils/validation/plugin';

const SAAS_PLUGIN_ASSET_ORIGIN = 'https://plugins.classroomio.com';

export interface PluginFrameSecurityOptions {
  pluginId?: string | null;
  srcUrl?: string;
  srcDoc?: string;
  configuredPluginAssetOrigin?: string;
  isSelfHosted: boolean;
  serverOrigin?: string;
  isDev?: boolean;
  currentOrigin?: string;
}

export interface PluginFrameSecurity {
  allowSameOrigin: boolean;
  sandbox: string;
  targetOrigin: string;
}

function parseHttpOrigin(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;

    return url.origin;
  } catch {
    return null;
  }
}

function isLoopbackOrigin(origin: string): boolean {
  try {
    const { hostname } = new URL(origin);
    return hostname === 'localhost' || hostname === '127.0.0.1';
  } catch {
    return false;
  }
}

export function resolvePluginFrameSecurity({
  pluginId,
  srcUrl,
  srcDoc,
  configuredPluginAssetOrigin,
  isSelfHosted,
  serverOrigin,
  isDev = false,
  currentOrigin
}: PluginFrameSecurityOptions): PluginFrameSecurity {
  const opaqueFrameSecurity: PluginFrameSecurity = {
    allowSameOrigin: false,
    sandbox: 'allow-scripts allow-forms',
    targetOrigin: '*'
  };

  if (!srcUrl || srcDoc) return opaqueFrameSecurity;

  const frameOrigin = parseHttpOrigin(srcUrl);
  if (!frameOrigin) return opaqueFrameSecurity;

  const parsedHostOrigin = currentOrigin ? parseHttpOrigin(currentOrigin) : null;
  if (parsedHostOrigin && frameOrigin === parsedHostOrigin) {
    return opaqueFrameSecurity;
  }

  const localDevOrigin = isDev && serverOrigin ? parseHttpOrigin(serverOrigin) : null;
  const fallbackOrigin = localDevOrigin || (isSelfHosted ? '' : SAAS_PLUGIN_ASSET_ORIGIN);
  const expectedOriginValue = configuredPluginAssetOrigin || fallbackOrigin;
  const expectedOrigin = parseHttpOrigin(expectedOriginValue);
  if (!expectedOrigin) return opaqueFrameSecurity;

  if (isIsolatedPluginSubdomainOrigin(frameOrigin, expectedOrigin, pluginId)) {
    return {
      allowSameOrigin: true,
      sandbox: 'allow-scripts allow-forms allow-same-origin',
      targetOrigin: frameOrigin
    };
  }

  if (frameOrigin !== expectedOrigin) return opaqueFrameSecurity;

  const isLocalDevLoopback = isDev && localDevOrigin === expectedOrigin && isLoopbackOrigin(expectedOrigin);
  if (!isVerifiedFirstPartyPluginId(pluginId) && !isLocalDevLoopback) {
    return opaqueFrameSecurity;
  }

  return {
    allowSameOrigin: true,
    sandbox: 'allow-scripts allow-forms allow-same-origin',
    targetOrigin: frameOrigin
  };
}
