# MODE affiliate functions (not deployed)

Design: `/workspace/affiliate-plan/plan.md`. Creator gets 85% of the net commission MODE receives (config `artifacts/{app}/affiliateConfig/main.creatorSplit`, default 0.85, snapshotted per conversion). No user-visible codes: every Shop tap mints a clickId used as the network subId.

| Function | Type | What it does |
|---|---|---|
| `createClick` | callable | Records `affiliateClicks/{clickId}` (posterUid, postId, productId, viewerUid, selfClick) and returns the provider deep link with subId=clickId |
| `go` | HTTPS | `/go/<clickId>` -> 302 to the stored deep link |
| `postback` | HTTPS POST | Verifies `x-mode-postback-secret`, upserts `affiliateConversions`, attributes to the poster, writes ledger, recomputes summary |
| `importReports` | schedule 6h | Pulls provider reports (fallback for missed postbacks) |
| `lockConversions` | schedule daily | pending -> approved after `lockDays` once the network has locked the sale |
| `exportPayouts` | callable, admin claim | Batches approved balances >= `minPayout` into `affiliatePayouts` and returns a PayPal Payouts CSV |

Status machine: pending -> approved (lock window + network locked) | reversed (return). Returns after payout create a negative ledger entry that nets against the next payout. Self-purchases earn the creator nothing.

Env / secrets: `AFFILIATE_PROVIDER` (wildfire|sovrn|mock), `AFFILIATE_POSTBACK_SECRET` (>=16 chars), `WILDFIRE_APP_ID`, `WILDFIRE_APP_KEY`, `WILDFIRE_DEVICE_TOKEN`, optional `WILDFIRE_API_BASE`; or `SOVRN_API_KEY`, `SOVRN_SECRET`. Optional `AFFILIATE_CREATOR_SPLIT`, `AFFILIATE_LOCK_DAYS`, `AFFILIATE_MIN_PAYOUT`. Client: `NEXT_PUBLIC_AFFILIATE_GO_BASE` (e.g. https://mode.app) to hand out short /go links.

Tests (from repo root):
- `cd functions && npm test` (unit)
- `npx firebase emulators:exec --project demo-mode --only firestore "node --test functions/test/affiliate-e2e.test.mjs"`
- Rules: `npx firebase emulators:exec --only firestore "node --test tests/firestore.rules.test.mjs"` (needs @firebase/rules-unit-testing@5)

Wildfire endpoint paths/auth follow the public wildlink-api clients; confirm against the docs Wildfire issues at onboarding.
