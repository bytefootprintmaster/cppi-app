# CPPI Go-Live Compliance Checklist

Practical gate list for releasing CPPI as a public web app. Tick every item under
**P0 — Blockers** before launch; **P1** should be done at or shortly after launch.

Legend: `[ ]` to do · `[x]` done · **(P0/P1)** priority · **(code)** already implemented
in this repository · **(external)** requires a process outside the codebase.

---

## A. Google OAuth & API (P0 — the hardest gate)

Google restricted scopes (`gmail.readonly`, `drive.readonly`) are the highest-risk item.

- [ ] Confirm the exact scopes requested by the app and that each is truly needed. **(code — `integrations/google.ts`, `routes/integrations.ts`)**
- [ ] Publish a **Privacy Policy** at a public HTTPS URL that names the Google scopes and states the Limited Use disclosure. **(code — `docs/compliance/privacy-policy.md`, must be hosted)**
- [ ] Ensure the **app home page / domain** is verified in Google Search Console (domain verification). **(external)**
- [ ] Complete **OAuth consent screen verification** for the restricted scopes. **(external)**
- [ ] Complete the **annual CASA security assessment** (Tier 2/3 as Google determines) from an authorised assessor. **(external)**
- [ ] Provide a working **demo video** and reviewer test account for Google. **(external)**
- [ ] Implement **account disconnection** that revokes the grant at Google. **(code — `DELETE /api/integrations/google`)**
- [ ] Publish instructions for users to revoke access via their Google account. **(external/docs)**
- [ ] Add a **Gmail/Drive data deletion** path and a stated retention for any Google-derived data. **(code — token deleted on disconnect; see Privacy Policy)**
- [ ] Re-verify scope usage whenever a scope is added or the Integration changes. **(process)**

> Reference: Google API Services User Data Policy (Limited Use) and the OAuth
> verification + CASA requirements for restricted scopes.

## B. Privacy law (P0)

- [ ] Identify the **legal entity**, registered address, and **Privacy Officer** contact. **(external)**
- [ ] Publish the **Privacy Policy** at a stable public URL. **(code draft ready; hosting external)**
- [ ] Publish the **Terms of Service**. **(code draft ready; hosting external)**
- [ ] Prepare a **Data Processing Addendum** for business customers. **(code skeleton ready)**
- [ ] **PIPEDA**: ensure consent, accountability, and a breach record-keeping process. **(process)**
- [ ] **Quebec Law 25**: assess confidentiality-incident notification, privacy officer, and cross-border requirements if serving Quebec. **(process)**
- [ ] **GDPR/UK GDPR** (if serving EEA/UK): lawful basis, Article 28 clauses, and a transfer mechanism (SCC/IDTA). **(process)**
- [ ] Document the **cross-border transfer** (data is in `us-east-2`, USA) and the safeguards relied on. **(process)**
- [ ] Publish a **sub-processor list** and a change-notification process. **(process)**
- [ ] Confirm DSR SLAs and the team that answers requests. **(process)**

## C. Data-subject rights (P0 — product features)

- [ ] **Access / portability**: a user can export their own data. **(code — `GET /api/privacy/export`)**
- [ ] **Access / portability**: an admin can export the whole Workspace. **(code — `GET /api/privacy/export/workspace`)**
- [ ] **Erasure**: a user can delete their own account (confirmed by typing their email). **(code — `DELETE /api/privacy/account`)**
- [ ] **Erasure**: an admin can delete the entire Workspace (confirmed by typing its name). **(code — `DELETE /api/privacy/workspace`)**
- [ ] Erasure **cascades** to files (S3) and all child records. **(code — `eraseSiteData` / `eraseWorkspaceData`)**
- [ ] Google tokens are excluded from exports and deleted on erasure. **(code)**
- [ ] Provide a **UI entry point** in Settings for export/delete so the rights are usable without an API call. **(code — TODO)**
- [ ] Document the response target (e.g. 30 days) and the intake channel (`privacy@…`). **(process)**

## D. Record of processing & incidents (P0)

- [ ] **Audit trail** records every material action (who/what/when/where). **(code — `recordAudit`, `GET /api/privacy/audit`)**
- [ ] Audit rows capture actor, action, target, timestamp, **IP**, and **user-agent**. **(code)**
- [ ] Audit is **append-only** and scoped per workspace / platform. **(code)**
- [ ] **Incident / breach register** with severity, personal-data flag, risk-of-harm flag, containment, and regulator/individual notification dates. **(code — `/api/privacy/incidents`)**
- [ ] Written **breach-response procedure** with roles and regulator contacts (OPC/ICO). **(process)**
- [ ] Define the **audit and incident retention** period and a purge job if required. **(process/TODO)**

## E. Security (P0)

- [ ] **TLS** enforced everywhere; **SSL** issued for `app.cppimi.com`. **(external — see README §6.1)**
- [ ] `JWT_SECRET` is a fresh random value (not the dev default). **(external — env)**
- [ ] Secrets (`.env`, AWS keys, `TOKEN_ENCRYPTION_KEY`) are never committed and are rotated. **(process)**
- [ ] S3 bucket is **private** with a public-access block; downloads use short-lived signed URLs. **(code — `setup-infra.mjs`)**
- [ ] IAM user is **least-privilege** (not `*FullAccess` if avoidable) and keys are rotated. **(external)**
- [ ] Encrypt Google refresh tokens at rest with a dedicated key. **(code — `TOKEN_ENCRYPTION_KEY`)**
- [ ] **Tenant isolation** verified: workspace always from session, never request input. **(code)**
- [ ] Rate limiting / abuse protection on auth and webhook endpoints. **(TODO)**
- [ ] Dependency and image vulnerability scanning in CI. **(TODO)**
- [ ] Logging excludes secrets and sensitive content. **(process)**

## F. Accessibility (P0 in Ontario / P1 elsewhere)

- [ ] Target **WCAG 2.0 Level AA**. **(code — review)**
- [ ] Keyboard navigation, focus states, and semantic headings verified. **(code — review)**
- [ ] Colour contrast meets AA for the design system. **(code — review)**
- [ ] Forms have labels and error text associated with inputs. **(code — review)**
- [ ] Publish an **accessibility statement** and a feedback channel. **(external)**
- [ ] Consider **AODA** obligations if serving Ontario customers. **(process)**

## G. Terms, billing & operations (P1)

- [ ] Order form / pricing pages align with the packaging phases. **(external)**
- [ ] Support channel and SLA published. **(external)**
- [ ] Backup / disaster-recovery plan and tested restore. **(process)**
- [ ] Uptime and status monitoring with alerting. **(process)**
- [ ] Data-retention and deletion schedule documented per data category. **(process)**
- [ ] Vendor/sub-processor contracts in place (AWS, Google, host). **(process)**

## H. Pre-launch smoke test (P0)

- [ ] `GET /api/health` returns `{"ok":true,"region":"us-east-2"}`. **(verify)**
- [ ] Sign in creates/loads the correct workspace; no cross-tenant data is visible. **(verify)**
- [ ] An admin can export their Workspace and the JSON opens correctly. **(verify)**
- [ ] A test user can delete their account; a test Workspace can be deleted and its files are gone from S3. **(verify)**
- [ ] Creating a role / inviting a member / connecting Google each produces an audit row visible at `GET /api/privacy/audit`. **(verify)**
- [ ] `npm run typecheck` and `npm run build` pass. **(verify)**

---

## What is NOT implementable in code (must be done externally)

- Google **OAuth verification** and the annual **CASA security assessment**.
- **Legal review and sign-off** of the Privacy Policy, Terms, and DPA.
- Choosing and documenting the **legal entity**, **governing law**, and **transfer
  mechanism**.
- Vendor/processor **contracts** and any required **registrations**.

These are process and legal gates; the checklist marks them **(external)**.
