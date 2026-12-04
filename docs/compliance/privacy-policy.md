# Privacy Policy — CPPI (Construction Project Portfolio Intelligence)

> **Status: DRAFT — requires review and sign-off by qualified privacy counsel before publication.**
> Placeholders in `[square brackets]` must be filled in with the legal entity's details.
> This document describes what the product *actually does* (see §5 "How this policy maps to the product").

**Last updated:** [YYYY-MM-DD]
**Effective date:** [YYYY-MM-DD]

---

## 1. Who we are

CPPI ("Construction Project Portfolio Intelligence", the "Service") is operated by
**[LEGAL ENTITY NAME]** ("we", "us", "our"), with its registered office at
**[ADDRESS]**.

We are the **controller** of the personal information described in this policy for our
own account and billing records, and we act as a **processor (service provider)** on
behalf of each customer organisation ("Workspace") for the project data its users put
into the Service.

For privacy questions, contact our Privacy Officer:

- Email: **[privacy@cppimi.com]**
- Post: **[ADDRESS]**

## 2. Scope

This policy covers personal information we handle when you:

- visit `https://app.cppimi.com` (the "Portal");
- create or use a CPPI account;
- connect a Google account to the Service; or
- upload files, post remarks, or otherwise use the project tools.

It does **not** cover third-party websites or services we link to.

## 3. Information we collect

### 3.1 Information you give us

| Category | Examples | Why |
| --- | --- | --- |
| Account details | Name, email address, profile photo, role, workspace membership | To create and secure your account |
| Credentials | A password **hash** (never the password itself) when password login is used | To authenticate you |
| Project content | Project details, remarks, budgets, invoices, scopes, findings, milestones | To provide the Service to your Workspace |
| Files | Photos and documents you upload (stored in a private object store) | To provide the Service |
| Field notes | Voice notes and their transcriptions, and check-in sessions | To record on-site activity |

### 3.2 Information collected automatically

| Category | Examples | Why |
| --- | --- | --- |
| Session data | Session token issued at sign-in | To keep you signed in |
| Audit trail | Actor, action, target, timestamp, **IP address** and **user-agent** | Security, integrity, and a record of processing |
| Technical data | Error and diagnostic logs | To operate and secure the Service |

### 3.3 Information from connected Google accounts

If you connect a Google account, we receive and store:

- your Google **email address** (to label the connection), and
- an **OAuth refresh token** (encrypted at rest), used to call Google on your behalf.

The scopes we request are **read-only and limited**:

| Scope | What it allows |
| --- | --- |
| `gmail.readonly` | Read your Gmail messages so the Assistant can work from project email |
| `drive.readonly` | List and download files you choose to import into a project |

**Google API Limited Use disclosure.** CPPI's use and transfer of information received
from Google APIs adheres to the
[Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy),
including the **Limited Use** requirements. We use Google user data only to provide and
improve the user-facing features described above. We do **not**:

- sell Google user data;
- use it for advertising, including retargeting or personalised ads;
- transfer it to third parties except as needed to provide the Service, comply with law,
  or as part of a merger/acquisition with notice;
- allow humans to read your Gmail or Drive content, except (i) with your explicit consent,
  (ii) for security purposes such as investigating abuse, or (iii) as required by law.

You can disconnect a Google account at any time from **Settings → Integrate**, which
revokes the grant at Google and deletes our stored token.

## 4. How we use information

We use personal information to:

1. provide, operate, and maintain the Service;
2. authenticate users and enforce workspace isolation;
3. provide the file search, Assistant, and reporting features your Workspace enables;
4. secure the Service and produce a record of processing (the audit trail);
5. respond to support requests and legal obligations; and
6. detect, investigate, and report security incidents.

We do **not** use personal information for automated decision-making that produces legal
or similarly significant effects, and we do **not** sell personal information.

## 5. How this policy maps to the product

The following implementation notes are provided for transparency and to assist a
reviewer. They describe concrete controls in the deployed Service.

- **Tenant isolation.** Every record is scoped to a Workspace (`orgId`). The Workspace is
  always resolved from your authenticated session on the server and is never taken from
  request input, so one Workspace cannot read or modify another's data.
- **Data residency.** Application data is stored in **Amazon Web Services region
  `us-east-2` (Ohio, United States)** — see §7 on cross-border transfer. File objects are
  held in a single private bucket; the browser never receives AWS credentials and
  downloads use short-lived signed URLs.
- **Encryption.** Data is encrypted in transit (TLS). Google refresh tokens are encrypted
  at rest with a server-held key. Where the managed services provide it, data is
  encrypted at rest by AWS.
- **Audit trail.** Every material change (roles, users, invitations, integrations,
  project lifecycle, privacy actions) appends an immutable audit row capturing the actor,
  action, target, timestamp, IP address, and user-agent.
- **Access controls.** Roles (admin / manager / contractor / viewer, plus custom roles)
  and per-user overrides gate what each user can see and do.

## 6. Sharing information

We share personal information only with:

- **Service providers (sub-processors)** that host and operate the Service, under contract
  and only on our instructions — chiefly **Amazon Web Services** (compute, database, and
  object storage), **Google** (sign-in and, if you connect it, Gmail/Drive), and our
  hosting provider (**[Hostinger / host name]**);
- **Your Workspace administrators**, who control the projects and people in their tenant;
- **Authorities**, where required by law or to protect rights and safety.

A current list of sub-processors is maintained at **[URL / attached schedule]**.

## 7. Cross-border transfer

The Service stores data in the **United States** (`us-east-2`). If you are in Canada or
the EEA/UK, this means your information is transferred to and processed in the United
States. Where required, we rely on appropriate safeguards — such as standard contractual
clauses or an equivalent transfer mechanism — and we enter into a data processing
agreement with each Workspace. See the [Data Processing Addendum](./data-processing-addendum.md).

## 8. Retention

| Data | Retention |
| --- | --- |
| Account and project content | While the Workspace is active, then deleted on erasure |
| Uploaded files | Until deleted by a user or on project/workspace erasure |
| Audit trail | **[e.g. 12 months]**, or as required for security and legal purposes |
| Connected Google token | Until you disconnect the account |
| Support correspondence | **[e.g. 24 months]** |

When a project or Workspace is erased, we delete its files, its child records, and the
project/workspace rows — see §9.

## 9. Your rights

Subject to applicable law (including **PIPEDA**, **Quebec Law 25**, and the **GDPR/UK
GDPR**), you may have the right to:

- **access** your personal information;
- **correct** inaccurate information;
- **delete** your account and its data ("right to erasure");
- **port / receive a copy** of your information in a portable format;
- **withdraw consent** (for example, disconnect Google); and
- **complain** to a supervisory authority (in Canada, the Office of the Privacy
  Commissioner; in the UK, the ICO).

**Self-serve tools in the product:**

- **Access / portability** — a signed-in user can export **their own data** as JSON;
  a Workspace **administrator** can export the **whole workspace**.
- **Erasure** — a user can delete **their own account** (confirmed by typing their email,
  refused for a platform super admin); an administrator can delete the **entire
  workspace** (confirmed by typing the workspace name). Deletion cascades to files and
  child records and cannot be undone.

Requests can also be sent to **[privacy@cppimi.com]**; we aim to respond within 30 days
(or within the shorter period a regulator requires).

## 10. Security incidents

We maintain an incident register and a breach-response procedure. Where a breach of
security safeguards involves personal information and creates a **real risk of
significant harm**, we will notify the relevant regulator (for example, the Office of the
Privacy Commissioner of Canada) and affected individuals without unreasonable delay, as
required by law.

## 11. Children

The Service is a business tool and is not directed to children. We do not knowingly
collect information from children.

## 12. Cookies and local storage

The Portal uses your browser's local storage to hold your session token. We do not use
advertising cookies.

## 13. Changes

We may update this policy from time to time. Material changes will be announced in the
Portal or by email, and the "Last updated" date will change.

## 14. Contact

**[LEGAL ENTITY NAME]**
**[ADDRESS]**
Privacy Officer: **[privacy@cppimi.com]**
