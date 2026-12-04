# Data Processing Addendum (DPA) — Skeleton

> **Status: DRAFT SKELETON — for counsel to complete before signing with any customer.**
> This is a structural template, not legal advice. Bracketed fields and the optional
> clauses in §12 must be tailored to the governing law (PIPEDA / Quebec Law 25 / GDPR).

This Data Processing Addendum ("DPA") forms part of the agreement between
**[CUSTOMER LEGAL NAME]** ("Customer", the **controller**) and **[PROVIDER LEGAL NAME]**
("Provider", the **processor**) for the CPPI service (the "Service").

---

## 1. Definitions

Terms such as **personal data**, **processing**, **data subject**, **controller**,
**processor**, **sub-processor**, and **supervisory authority** have the meanings given
in applicable data-protection law (including the **GDPR/UK GDPR** and, in Canada,
**PIPEDA** and **Quebec Law 25**).

- **Customer Data** — personal data that Customer (or its users) submits to the Service.
- **Sub-processor** — a third party engaged by Provider to process Customer Data.
- **Security Incident** — a breach of security leading to accidental or unlawful
  destruction, loss, alteration, or unauthorised disclosure of Customer Data.

## 2. Roles and scope

1. Customer is the **controller**; Provider is the **processor** (and, where PIPEDA uses
   the term, a **service provider** processing on Customer's behalf).
2. Provider will process Customer Data **only on Customer's documented instructions**,
   including as set out in this DPA and the agreement.
3. Provider will not process Customer Data for its own purposes, and will not sell it.
4. **Annex 1** describes the processing (subject matter, duration, nature, purpose, and
   categories of data and data subjects).

## 3. Provider obligations

Provider will:

1. process Customer Data only as needed to provide the Service;
2. ensure personnel authorised to process Customer Data are bound by confidentiality;
3. implement the **technical and organisational measures** in **Annex 2**;
4. assist Customer in responding to data-subject requests (see §6);
5. assist Customer with security, breach notification, and data-protection impact
   assessments, taking into account the nature of processing and information available
   to Provider; and
6. delete or return Customer Data on termination (§9).

## 4. Sub-processors

1. Customer grants general authorisation for Provider to engage sub-processors.
2. Provider maintains a current list of sub-processors at **[URL / Annex 3]** and will
   give notice of intended changes so Customer can object.
3. Provider imposes data-protection obligations on each sub-processor equivalent to those
   in this DPA, and remains liable for their performance.

**Current sub-processors (example — confirm before signing):**

| Sub-processor | Purpose | Location |
| --- | --- | --- |
| Amazon Web Services | Hosting: compute, database (DynamoDB), object storage (S3) | `us-east-2` (Ohio, USA) |
| Google | Sign-in; optional Gmail/Drive read-only integration | USA / global |
| [Hosting provider] | Application hosting | [region] |

## 5. Security

Provider will implement appropriate measures, including (as described in Annex 2):
encryption in transit and at rest (including encrypted OAuth tokens), tenant isolation by
workspace, role-based access control, an immutable audit trail, and a documented incident
response process.

## 6. Data-subject rights

1. The Service provides self-serve tooling for **access/portability** (a user can export
   their own data; a Workspace administrator can export the Workspace) and **erasure**
   (account deletion by the user; Workspace deletion by the administrator).
2. Taking into account the nature of the processing, Provider will assist Customer in
   fulfilling data-subject requests. If Provider receives a request directly, it will
   refer the data subject to Customer without undue delay, unless legally required to act.

## 7. Cross-border transfers

Customer Data is stored in **`us-east-2`, United States**. Where Customer Data is
transferred from the EEA/UK, the parties will put in place an appropriate transfer
mechanism — for example, the **EU Standard Contractual Clauses** (Module Two:
controller-to-processor) or the **UK International Data Transfer Addendum** — completed in
**Annex 4**. For transfers from Canada, the parties will assess and address the
requirements of PIPEDA and Quebec Law 25.

## 8. Security incidents

1. Provider will notify Customer **without undue delay** after becoming aware of a
   Security Incident affecting Customer Data.
2. The notification will describe, to the extent known: the nature of the incident, the
   categories and approximate number of data subjects and records affected, the likely
   consequences, and the measures taken or proposed.
3. Provider maintains an **incident register** recording each incident, its severity,
   whether personal data and risk of significant harm are involved, containment, and the
   dates the regulator and individuals were notified.
4. Provider will cooperate with Customer and assist with any notification obligations
   (including to the Office of the Privacy Commissioner, the ICO, or other authorities).

## 9. Return and deletion

On termination, Provider will, at Customer's choice, **delete or return** Customer Data
and delete existing copies, unless law requires retention. Deletion is cascading and
irreversible; residual copies in backups are deleted on the normal backup cycle
(**[period]**).

## 10. Audit

Provider will make available information reasonably necessary to demonstrate compliance
with this DPA and will allow for and contribute to audits, including inspections, by
Customer or a mandated auditor, subject to confidentiality and reasonable notice.

## 11. Liability

Each party's liability under this DPA is subject to the limitations in the agreement,
except where law prohibits limitation.

## 12. Optional law-specific clauses (pick per governing law)

- **Quebec Law 25 / PIPEDA (Canada):** confidentiality of personnel; use of service
  providers; notification of confidentiality incidents; assessment of privacy-related
  factors for cross-border transfers; **privacy officer** contact.
- **GDPR (EEA/UK):** Article 28(3) mandatory clauses; SCC/IDTA annexes; DPO/representative
  details if applicable.

---

## Annex 1 — Details of processing

| Item | Detail |
| --- | --- |
| Subject matter | Provision of the CPPI project-portfolio service |
| Duration | The term of the agreement |
| Nature & purpose | Storage, retrieval, display, search, and reporting of project content; authentication; audit logging |
| Categories of personal data | Account details (name, email, photo), credentials (hashed), project content, remarks, uploaded files, field notes and transcriptions, IP/user-agent in audit rows, connected-account token (encrypted) |
| Categories of data subjects | Customer's employees, contractors, and other authorised users |
| Special-category data | None intended; Customer must not submit special-category data without a lawful basis |

## Annex 2 — Technical and organisational measures

- **Encryption:** TLS in transit; encryption at rest where provided by AWS; Google OAuth
  tokens encrypted with a server-held key.
- **Isolation:** strict multi-tenant separation by Workspace (`orgId`); workspace resolved
  from the server-side session, never from request input.
- **Access control:** role-based (admin / manager / contractor / viewer, plus custom
  roles) with per-user overrides.
- **Auditability:** append-only audit trail for all material actions.
- **Availability:** managed AWS services; **[backup / DR details to complete]**.
- **Personnel:** least-privilege production access; **[onboarding/offboarding to complete]**.

## Annex 3 — Sub-processor list

See the table in §4 (to be maintained as a living list).

## Annex 4 — Transfer mechanism

**[Attach completed EU SCCs (Module Two) and/or the UK IDTA, with the parties, modules,
and clauses specified.]**
