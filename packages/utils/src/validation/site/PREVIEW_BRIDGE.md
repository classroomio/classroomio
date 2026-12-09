# Site preview bridge

The editor canvas is an iframe that loads the draft preview route of `apps/sites`, `/_site-preview/[pageId]?token=…`. The two windows talk over `postMessage` using the messages in `preview-bridge.ts`. Every message carries `channel: 'cio-site-preview'` and `version: 1`; build them with `createSitePreviewMessage` and validate what you receive with `ZSitePreviewInboundMessage` (in the preview) or `ZSitePreviewOutboundMessage` (in the editor).

## Trust

- The preview accepts a message only when `event.source === window.parent` and `event.origin` is in `SITES_PREVIEW_ORIGINS` (comma-separated origins, set on `apps/sites`). It posts to the same origins, never to `*`.
- The editor must check `event.source === iframe.contentWindow` and that `event.origin` is the origin of the preview URL it set on the iframe.
- The bridge only exists on the preview route. Public pages never load it. A preview needs a signed, page-scoped token from `POST /site/preview-token` and answers `noindex`, `no-referrer` and `private, no-store`.

## Editor → preview

| `type` | Fields | Effect |
| --- | --- | --- |
| `draft:update` | `document`, optional `chrome`, `theme`, `data` | Re-renders with the new draft. Omitted fields keep the previous value. |
| `draft:reload` | none | Refetches the saved draft and its data blocks from the API. Use it after a data block's source changes. |
| `select` | `id` or `null` | Marks that node as selected. |
| `hover` | `id` or `null` | Marks that node as hovered. |
| `locks` | `ids` | The nodes the author locked. The preview does not start an in-place edit inside one. |

## Preview → editor

| `type` | Fields | Sent when |
| --- | --- | --- |
| `ready` | `pageId` | The bridge is listening. Send the first `draft:update` after this. |
| `node:select` | `id`, `kind` | The author clicks a node. Links never navigate in the preview. |
| `node:hover` | `id` or `null` | The pointer enters or leaves a node. |
| `selection:rect` | `id`, `rect` (viewport coordinates) or `null` | The selected node changes, moves or resizes. The editor uses it to place its floating toolbar. |
| `inline:commit` | `id`, `prop` (1 to 40 characters), `value` (up to 100,000 characters) | The author double-clicked a heading title or rich-text body, edited it in place and the text changed. The editor applies it only when the block exists, is not locked and `prop` is that block type's in-place editable prop. |

Node ids are the ids of the document's sections, columns and blocks. The header, announcement bar and footer use `chrome:header`, `chrome:announcement` and `chrome:footer` with kind `chrome`.
