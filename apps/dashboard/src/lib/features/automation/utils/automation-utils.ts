import type { ApiKeyAccessBadge, ApiKeyScopeSelection, AutomationKeyScope, AutomationKeyType } from './types';
import { PUBLIC_API_BASE_URL } from '@cio/utils/openapi/public-api';

const PUBLIC_API_SETUP_SECRET_PLACEHOLDER = '<paste-your-api-key>';

export const MCP_DOCS_URL = 'https://classroomio.com/docs/developers/mcp';
export const PUBLIC_API_DOCS_URL = 'https://classroomio.com/docs/api';
export const WEBHOOKS_DOCS_URL = 'https://classroomio.com/docs/developers/webhooks';
export const WEBHOOKS_VERIFY_SIGNATURE_DOCS_URL = `${WEBHOOKS_DOCS_URL}#verify-the-signature`;
export const ZAPIER_HELP_URL = 'https://classroomio.com/help/integrations-and-automation/connect-classroomio-to-zapier';

export function getPublicApiSetupSecret(secret: string | null) {
  return secret ?? PUBLIC_API_SETUP_SECRET_PLACEHOLDER;
}

export function getPublicApiCurlSnippet(secret: string | null) {
  const apiKey = getPublicApiSetupSecret(secret);

  return `curl ${PUBLIC_API_BASE_URL}/audience \\
  -H "Authorization: Bearer ${apiKey}"`;
}

export function getPublicApiJavaScriptSnippet(secret: string | null) {
  const apiKey = getPublicApiSetupSecret(secret);

  return `const response = await fetch('${PUBLIC_API_BASE_URL}/audience', {
  headers: {
    Authorization: 'Bearer ${apiKey}'
  }
});

const { data } = await response.json();
console.log(data);`;
}

export function getPublicApiPythonSnippet(secret: string | null) {
  const apiKey = getPublicApiSetupSecret(secret);

  return `import requests

response = requests.get(
    "${PUBLIC_API_BASE_URL}/audience",
    headers={"Authorization": f"Bearer ${apiKey}"},
)
response.raise_for_status()

data = response.json()["data"]
print(data)`;
}

export function getPublicApiGoSnippet(secret: string | null) {
  const apiKey = getPublicApiSetupSecret(secret);

  return `package main

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
)

func main() {
	req, err := http.NewRequest(http.MethodGet, "${PUBLIC_API_BASE_URL}/audience", nil)
	if err != nil {
		panic(err)
	}

	req.Header.Set("Authorization", "Bearer ${apiKey}")

	res, err := http.DefaultClient.Do(req)
	if err != nil {
		panic(err)
	}
	defer res.Body.Close()

	body, err := io.ReadAll(res.Body)
	if err != nil {
		panic(err)
	}

	if res.StatusCode >= 400 {
		panic(fmt.Sprintf("request failed: %s", body))
	}

	var payload struct {
		Data json.RawMessage \`json:"data"\`
	}
	if err := json.Unmarshal(body, &payload); err != nil {
		panic(err)
	}

	fmt.Println(string(payload.Data))
}`;
}

export function getDefaultAutomationKeyLabel(type: AutomationKeyType) {
  switch (type) {
    case 'mcp':
      return 'ClassroomIO MCP';
    case 'api':
      return 'ClassroomIO API';
    case 'zapier':
      return 'ClassroomIO Zapier';
  }
}

export function getAutomationKeyTypeLabel(type: AutomationKeyType) {
  switch (type) {
    case 'mcp':
      return 'MCP';
    case 'api':
      return 'API';
    case 'zapier':
      return 'Zapier';
  }
}

export function getMaskedAutomationSecret(prefix: string) {
  return `${prefix}...`;
}

export const DEFAULT_API_KEY_SCOPE_SELECTION: ApiKeyScopeSelection = {
  fullAccess: true,
  dataRead: false,
  dataPii: false
};

/** Unticking data:read also unticks personal data, which needs it. */
export function setDataReadScope(selection: ApiKeyScopeSelection, checked: boolean): ApiKeyScopeSelection {
  return { ...selection, dataRead: checked, dataPii: checked && selection.dataPii };
}

/** Ticking personal data also ticks data:read, which it needs. */
export function setDataPiiScope(selection: ApiKeyScopeSelection, checked: boolean): ApiKeyScopeSelection {
  return { ...selection, dataPii: checked, dataRead: checked || selection.dataRead };
}

/** The scopes a new API key gets; empty when nothing is selected. */
export function getApiKeyScopes(selection: ApiKeyScopeSelection): AutomationKeyScope[] {
  const scopes: AutomationKeyScope[] = [];
  if (selection.fullAccess) scopes.push('public_api:*');
  if (selection.dataRead) scopes.push('data:read');
  if (selection.dataPii) scopes.push('data:read:pii');

  return scopes;
}

/** What a key can reach, for the badges in the key list. */
export function getApiKeyAccessBadges(scopes: readonly string[] | null | undefined): ApiKeyAccessBadge[] {
  const held = scopes ?? [];
  const badges: ApiKeyAccessBadge[] = [];
  if (held.includes('public_api:*')) badges.push('full_access');
  if (held.includes('data:read:pii')) badges.push('data_pii');
  else if (held.includes('data:read')) badges.push('data');

  return badges;
}
