# Owner Action Items — What I Need To Do (Non-Code)

Everything in this file is **external work**: accounts, legal, process, and ops. No coding
required. Work top-to-bottom; consider the **Blockers** section first, and start the Google
items early because verification + CASA are slow.

Related docs in this folder:
[Privacy Policy](./privacy-policy.md) · [Terms of Service](./terms-of-service.md) ·
[Data Processing Addendum](./data-processing-addendum.md) · [Go-live Checklist](./go-live-checklist.md)

---

## Phase 1 — Blockers (do before launch)

### 1A. Google OAuth (the hardest gate — start now)

- [ ] Verify the domain `app.cppimi.com` in **Google Search Console**.
- [ ] Confirm the exact scopes the app requests (`gmail.readonly`, `drive.readonly`) are each truly needed.
- [ ] Complete **OAuth consent screen verification** for those restricted scopes.
- [ ] Book and complete the **annual CASA security assessment** (Tier 2/3 as Google determines) with an authorised assessor. *This is the long pole — schedule it first.*
- [ ] Record a **demo video** and create a **reviewer test account** for Google's review team.
- [ ] Publish the **Privacy Policy** at a public HTTPS URL that names the Google scopes and states the Limited Use disclosure.

### 1B. Legal entity & documents

- [ ] Decide the **legal entity name**, registered **address**, **governing law/venue**, and a **Privacy Officer** contact email.
- [ ] Fill every `[placeholder]` in the [Privacy Policy](./privacy-policy.md), [Terms of Service](./terms-of-service.md), and [DPA skeleton](./dpa-skeleton.md).
- [ ] Get all three documents **reviewed and signed off by qualified counsel**.
- [ ] Publish the Privacy Policy and Terms at stable public URLs (link them in the app footer and Google consent screen).

### 1C. Privacy programme (process)

- [ ] **PIPEDA**: document consent, accountability, and breach record-keeping.
- [ ] **Quebec Law 25**: complete the requirements if you serve Quebec (confidentiality-incident rules, privacy officer, cross-border assessment).
- [ ] **GDPR/UK GDPR** (if serving EEA/UK): document lawful basis, Article 28 clauses, and a transfer mechanism (SCC / UK IDTA).
- [ ] Write a **breach-response procedure** with roles and regulator contacts (OPC / ICO).
- [ ] Sign the **DPA** with your sub-processors and confirm their data-protection terms: **AWS**, **Google**, **hosting provider**.
- [ ] Publish a **sub-processor list**.

---

## Phase 2 — Should-do at launch (or shortly after)

### 2A. Infra & environment

- [ ] Generate and set a fresh **`JWT_SECRET`** (not the dev default).
- [ ] Set **`TOKEN_ENCRYPTION_KEY`** (encrypts stored Google refresh tokens).
- [ ] Re-run **`npm run setup:infra`** — creates the new `audit_log` + `incidents` tables and updates S3 CORS.
- [ ] Confirm **`AWS_REGION=us-east-2`**.
- [ ] Lock down the **IAM user** to least-privilege; rotate keys.
- [ ] Confirm the S3 bucket is private (public-access block on).

### 2B. Accessibility

- [ ] Run a **WCAG 2.0 Level AA** review (keyboard nav, focus states, contrast, form labels, headings).
- [ ] Publish an **accessibility statement** and a feedback channel.
- [ ] Confirm **AODA** obligations if serving Ontario customers.

### 2C. Operations

- [ ] Set up **backups** and test a **restore**.
- [ ] Add **uptime / status monitoring** with alerting.
- [ ] Decide and document **audit and incident retention** periods.
- [ ] Publish a **support channel** and SLA.

---

## Phase 3 — Optional product UI (can ask to be built)

The data-subject-rights features are **API-only** today. A **Settings UI** would make them
usable without command-line calls:

- [ ] Request the **Settings UI**:
  - user: "Export my data" and "Delete my account"
  - admin: workspace export, audit-log viewer, and breach-register panel

---

## Notes / decisions log

Use this space to record choices as you go:

- Legal entity: ______________________
- Governing law / venue: ______________________
- Privacy Officer email: ______________________
- DPA / transfer mechanism chosen: ______________________
- Google reviewer test account: ______________________
