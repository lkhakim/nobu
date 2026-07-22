# Nobu Bank SNAP QRIS MPM Mock Server

## Quick start
- **Run server**: `npm start` or `npm run dev` (both run `node index.js`)
- **Port**: 3000 (`.env` or default)
- **Health**: `http://localhost:3000/health`
- **Swagger UI**: `http://localhost:3000/api-docs`

## Smoke test
```powershell
.\test_api.ps1
```
Tests all 5 endpoints with positive & negative cases against localhost:3000.

## Architecture

| Directory | Purpose |
|-----------|---------|
| `src/routes/` | Express route handlers: `token.js` (B2B), `qris.js` (generate/query/cancel/notify) |
| `src/store.js` | In-memory store: tokens, transactions, duplicate detection (volatile — resets on restart) |
| `src/middleware.js` | Header validation, HMAC signature verification |
| `src/security.js` | RSA-SHA256 (B2B), HMAC-SHA512 (transaction) signature utils |
| `drive_docs/` | Reference PDFs, UAT Excel template, public key |
| `extracted_text/` | Text extracted from docs |
| `resume documentation.md` | Full integration guide compiled from all docs |
| `swagger.yaml` | OpenAPI 3.0 spec (served at `/api-docs`) |

## API endpoints (mock server)
All paths are under `app.use('/v1.0', ...)`:
- `POST /v1.0/access-token/b2b` — Get B2B token (headers: `X-TIMESTAMP`, `X-SIGNATURE`, `X-CLIENT-KEY`)
- `POST /v1.0/qr/dynamic-qris/generate` — Generate QR (headers: `Authorization`, `X-TIMESTAMP`, `X-SIGNATURE`, `X-PARTNER-ID`, `X-EXTERNAL-ID`, `CHANNEL-ID`)
- `POST /v1.0/qr/dynamic-qris/query` — Query transaction status
- `POST /v1.0/qr/dynamic-qris/cancel` — Cancel transaction
- `POST /v1.0/qr/dynamic-qris/notify` — Payment notification callback endpoint

## Quirks & gotchas
- **swagger.yaml paths differ from mock server paths**: swagger uses `/v2.0/access-token/b2b`, `/v1.0/qr/qr-mpm-generate`, etc. Mock server uses `/v1.0/access-token/b2b`, `/v1.0/qr/dynamic-qris/generate`. The swagger doc describes the real Nobu Bank API, not the mock.
- **Sandbox mode skips RSA signature verification** for B2B token (token.js:34). Test with any `X-CLIENT-KEY` and any `X-SIGNATURE`.
- **Mock tokens** are `NOBU_<base64url>` strings, not real JWTs. Valid for 900s.
- **All storage is in-memory**: restarting the server clears all tokens and transactions.
- **`validTime` must be a string** (`"300"` not `300`) per SNAP v1.4.5.

## Python tooling
- `src/security.py` — Python impl of RSA + HMAC signature generation (mirrors `security.js`)
- `src/nobu_service.py` — Simulator for all 24 UAT scenarios
- `src/uat_runner.py` — Runs all 24 UAT scenarios against the simulator
- `src/update_excel.py` — Runs UAT suite and writes results into `Skenario_UAT_QR_MPM.xlsx`
- `src/convert_swagger.py` — Converts `swagger.yaml` → `swagger.json` + standalone HTML
- Dependencies: `cryptography`, `openpyxl`, `PyYAML`
