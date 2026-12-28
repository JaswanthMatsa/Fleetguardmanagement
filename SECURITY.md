# Security

## In place

- **Accounts:** bcrypt passwords, tokens that last 24 hours (HS256 only), roles checked on every route, sign-in limited to 10 tries a minute per address and email. Unknown and known emails take equally long to refuse.
- **Server:** refuses to start in production without a random `JWT_SECRET` of 32 characters or more. Bodies are limited to 200 KB and validated. Errors are logged in full but answered in general words.
- **Browser:** content policy, HSTS, no framing. The API answers only the addresses in `FRONTEND_URL`. There are no cookies, so other sites cannot act for a signed-in user.
- **Inside:** the ML service listens on localhost only. The container runs without root. Sockets need a valid token.
- **Data:** prompts sent to a language model leave out driver names, emails, positions and heart rate.
- **CI:** secret scan, dependency audits, actions pinned to a commit, read-only token.

## Known limits

- A password reset ends old sessions at once, but that list is in memory: after a restart an old token works until it expires, at most 24 hours.
- The camera stream takes its token in the address, because an image tag cannot send headers. It is not used in the hosted demo.
- `CVE-2026-92786` (LightGBM 4.7.0) has no fix yet. It needs a malicious model file; this service only loads the two in this repository. Never load a model from an unknown source.
- The token is kept in the browser's local storage. The content policy is what protects it from injected scripts.

## Rules for the public demo

Use made-up people and routes only. Never upload real faces, recordings, health readings or location history. Never commit `.env`.

Found a problem? Tell the repository owners privately, not in a public issue.
