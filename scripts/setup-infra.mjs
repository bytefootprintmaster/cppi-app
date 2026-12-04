/**
 * One-time infrastructure provisioning for CPPI.
 *
 *   node scripts/setup-infra.mjs
 *
 * Creates the DynamoDB tables and the private S3 bucket used for files/photos.
 * Safe to re-run: existing resources are left untouched.
 */
import fs from 'node:fs'
import path from 'node:path'
import dotenv from 'dotenv'
import {
  CreateTableCommand,
  DescribeTableCommand,
  DynamoDBClient,
  ListTablesCommand,
  UpdateTableCommand
} from '@aws-sdk/client-dynamodb'
import {
  CreateBucketCommand,
  HeadBucketCommand,
  PutBucketCorsCommand,
  PutPublicAccessBlockCommand,
  S3Client
} from '@aws-sdk/client-s3'

for (const candidate of [path.resolve(process.cwd(), '.env')]) {
  if (fs.existsSync(candidate)) {
    dotenv.config({ path: candidate })
    break
  }
}

const region = process.env.AWS_REGION || 'us-east-2'
const prefix = process.env.TABLE_PREFIX || 'cppi_'
const bucket = process.env.S3_BUCKET || 'cppi-portal-files'
const appUrl = process.env.APP_URL || 'http://cppimi.com'

const ddb = new DynamoDBClient({ region })
const s3 = new S3Client({ region })

const TABLE_DEFS = [
  // Workspaces. One row per tenant; users, sites and invites carry its `orgId`.
  { name: `${prefix}orgs`, hash: 'orgId' },
  {
    name: `${prefix}users`,
    hash: 'userId',
    gsis: [
      { name: 'email-index', hash: 'email' },
      { name: 'orgId-index', hash: 'orgId' }
    ]
  },
  { name: `${prefix}credentials`, hash: 'email' },
  // Connected Google accounts (Gmail read + Drive import). One row per user;
  // the refresh token inside is encrypted at rest.
  { name: `${prefix}google_connections`, hash: 'userId' },
  // Compliance. audit_log records who did what and when (append-only, keyed by
  // workspace or 'platform'); incidents is the breach register PIPEDA/Law 25
  // expect, kept for reporting and for the 24-month retention rule.
  { name: `${prefix}audit_log`, hash: 'scope', range: 'logId' },
  { name: `${prefix}incidents`, hash: 'scope', range: 'incidentId' },
  {
    name: `${prefix}invites`,
    hash: 'token',
    gsis: [
      { name: 'email-index', hash: 'email' },
      { name: 'orgId-index', hash: 'orgId' }
    ]
  },
  // Role definitions. The built-in roles are seeded on first server start;
  // admins can add custom roles with their own permission bundles.
  { name: `${prefix}roles`, hash: 'roleId' },
  { name: `${prefix}sites`, hash: 'siteId', gsis: [
    { name: 'orgId-index', hash: 'orgId' },
    // Resolves an inbound email's alias (a non-key attribute on sites) to the
    // project it belongs to. Sparse: only projects that have an alias appear.
    { name: 'inbound-index', hash: 'inboundAlias' }
  ] },
  // One row per project holding the knowledge-base facts (owner, roll number,
  // legal description, zoning, scope metrics) that municipal forms are filled from.
  { name: `${prefix}project_facts`, hash: 'siteId' },
  // Contractor portal: scopes of work and white-label invoices, one set per project.
  { name: `${prefix}scopes`, hash: 'siteId', range: 'scopeId' },
  { name: `${prefix}invoices`, hash: 'siteId', range: 'invoiceId' },
  // Inbound project email: one row per message delivered to a project's alias.
  { name: `${prefix}inbound_emails`, hash: 'siteId', range: 'emailId' },
  { name: `${prefix}stages`, hash: 'siteId', range: 'stageId' },
  { name: `${prefix}milestones`, hash: 'siteId', range: 'milestoneId' },
  { name: `${prefix}folders`, hash: 'siteId', range: 'folderId' },
  { name: `${prefix}assets`, hash: 'siteId', range: 'assetId' },
  { name: `${prefix}remarks`, hash: 'siteId', range: 'remarkId' },
  { name: `${prefix}budget`, hash: 'siteId', range: 'lineId' },
  { name: `${prefix}budget_categories`, hash: 'siteId', range: 'categoryId' },
  // File search index, written by the agent when it processes an upload.
  // file_index: one row per file (metadata + extracted text + optional vector).
  // file_terms: the inverted index, one row per (word, file) pair.
  // file_chunks: the file's text cut into page-sized windows, so a question can be
  // answered from the page that matched instead of only the first 8000 characters.
  { name: `${prefix}file_index`, hash: 'siteId', range: 'docId' },
  { name: `${prefix}file_terms`, hash: 'term', range: 'ref' },
  { name: `${prefix}file_chunks`, hash: 'docRef', range: 'chunkId' },
  // Intelligence layer, written by the agent.
  // document_intelligence: what the agent understood about one file (one row per asset).
  // findings: gaps its proactive review has raised (missing doc, expiring certificate, ...).
  // relationships: the property -> project -> contractor -> payment map.
  { name: `${prefix}document_intelligence`, hash: 'siteId', range: 'assetId' },
  { name: `${prefix}findings`, hash: 'siteId', range: 'findingId' },
  { name: `${prefix}relationships`, hash: 'siteId', range: 'relId' },
  { name: `${prefix}kpis`, hash: 'userId' },
  // Field visits: one row per site-session, keyed by the worker so the field
  // screen can find its open visit without scanning. Holds the automatic
  // check-in, the manual Start/End timer and the geofence auto-close state.
  { name: `${prefix}site_sessions`, hash: 'userId', range: 'sessionId' },
  // Assistant chat. chat_threads: one row per saved conversation (listed per user).
  // chat_messages: the turns inside a thread, oldest first.
  { name: `${prefix}chat_threads`, hash: 'threadId', gsis: [{ name: 'user-index', hash: 'userId' }] },
  { name: `${prefix}chat_messages`, hash: 'threadId', range: 'messageId' },
  // Municipal regulations corpus, scraped by regulatory-scraper and written by the
  // agent's scripts/ingest_regulations.py. Mirrors the file index but is keyed by
  // `place` (a town/city slug) instead of siteId, because a bylaw belongs to a
  // jurisdiction rather than to a project.
  // regulations: one row per page/PDF (metadata + extracted text + source URL).
  // regulation_terms: the inverted index, one row per (word, document) pair.
  // regulation_chunks: the document cut into page-sized windows, for quoting.
  // regulations_meta: one row per jurisdiction, so the portal can list places.
  { name: `${prefix}regulations`, hash: 'place', range: 'docId' },
  { name: `${prefix}regulation_terms`, hash: 'term', range: 'ref' },
  { name: `${prefix}regulation_chunks`, hash: 'docRef', range: 'chunkId' },
  { name: `${prefix}regulations_meta`, hash: 'place' }
]

async function ensureTables() {
  const existing = new Set((await ddb.send(new ListTablesCommand({}))).TableNames ?? [])
  for (const def of TABLE_DEFS) {
    if (existing.has(def.name)) {
      console.log(`• table exists: ${def.name}`)
      continue
    }

    const attributeDefinitions = [
      { AttributeName: def.hash, AttributeType: 'S' },
      ...(def.range ? [{ AttributeName: def.range, AttributeType: 'S' }] : [])
    ]
    for (const gsi of def.gsis ?? []) {
      if (!attributeDefinitions.some((a) => a.AttributeName === gsi.hash)) {
        attributeDefinitions.push({ AttributeName: gsi.hash, AttributeType: 'S' })
      }
    }

    await ddb.send(
      new CreateTableCommand({
        TableName: def.name,
        BillingMode: 'PAY_PER_REQUEST',
        KeySchema: [
          { AttributeName: def.hash, KeyType: 'HASH' },
          ...(def.range ? [{ AttributeName: def.range, KeyType: 'RANGE' }] : [])
        ],
        AttributeDefinitions: attributeDefinitions,
        ...(def.gsis
          ? {
              GlobalSecondaryIndexes: def.gsis.map((g) => ({
                IndexName: g.name,
                KeySchema: [{ AttributeName: g.hash, KeyType: 'HASH' }],
                Projection: { ProjectionType: 'ALL' }
              }))
            }
          : {})
      })
    )
    console.log(`✔ created table: ${def.name}`)
  }
}

/**
 * The `orgId-index` GSI on the tables that predate multi-tenancy. `ensureTables`
 * only creates missing tables, so a pre-existing one has to have the index added
 * in place. No-op when the index is already there.
 */
const ORG_INDEX_TABLES = ['users', 'sites', 'invites']

async function ensureOrgIndexes() {
  for (const table of ORG_INDEX_TABLES) {
    const name = `${prefix}${table}`
    let desc
    try {
      desc = await ddb.send(new DescribeTableCommand({ TableName: name }))
    } catch {
      console.log(`• no index needed yet, table not created: ${name}`)
      continue
    }

    const has = (desc.Table?.GlobalSecondaryIndexes ?? []).some((g) => g.IndexName === 'orgId-index')
    if (has) {
      console.log(`• index exists: ${name}.orgId-index`)
      continue
    }

    await ddb.send(
      new UpdateTableCommand({
        TableName: name,
        AttributeDefinitions: [{ AttributeName: 'orgId', AttributeType: 'S' }],
        GlobalSecondaryIndexUpdates: [
          {
            Create: {
              IndexName: 'orgId-index',
              KeySchema: [{ AttributeName: 'orgId', KeyType: 'HASH' }],
              Projection: { ProjectionType: 'ALL' }
            }
          }
        ]
      })
    )
    console.log(`✔ created index: ${name}.orgId-index`)
  }
}

/**
 * The `inbound-index` GSI on `sites`, which resolves an inbound email alias to
 * its project. Like `ensureOrgIndexes`, this adds the index in place on an
 * install whose `sites` table predates it. No-op when it is already there.
 */
async function ensureInboundAliasIndex() {
  const name = `${prefix}sites`
  let desc
  try {
    desc = await ddb.send(new DescribeTableCommand({ TableName: name }))
  } catch {
    console.log(`• no index needed yet, table not created: ${name}`)
    return
  }

  const has = (desc.Table?.GlobalSecondaryIndexes ?? []).some((g) => g.IndexName === 'inbound-index')
  if (has) {
    console.log(`• index exists: ${name}.inbound-index`)
    return
  }

  await ddb.send(
    new UpdateTableCommand({
      TableName: name,
      AttributeDefinitions: [{ AttributeName: 'inboundAlias', AttributeType: 'S' }],
      GlobalSecondaryIndexUpdates: [
        {
          Create: {
            IndexName: 'inbound-index',
            KeySchema: [{ AttributeName: 'inboundAlias', KeyType: 'HASH' }],
            Projection: { ProjectionType: 'ALL' }
          }
        }
      ]
    })
  )
  console.log(`✔ created index: ${name}.inbound-index`)
}

async function ensureBucket() {
  try {
    await s3.send(new HeadBucketCommand({ Bucket: bucket }))
    console.log(`• bucket exists: ${bucket}`)
  } catch {
    await s3.send(
      new CreateBucketCommand({
        Bucket: bucket,
        ...(region === 'us-east-1'
          ? {}
          : { CreateBucketConfiguration: { LocationConstraint: region } })
      })
    )
    console.log(`✔ created bucket: ${bucket}`)
  }

  await s3
    .send(
      new PutPublicAccessBlockCommand({
        Bucket: bucket,
        PublicAccessBlockConfiguration: {
          BlockPublicAcls: true,
          IgnorePublicAcls: true,
          BlockPublicPolicy: true,
          RestrictPublicBuckets: true
        }
      })
    )
    .catch((e) => console.warn(`  (public-access-block skipped: ${e?.name ?? e})`))

  await s3
    .send(
      new PutBucketCorsCommand({
        Bucket: bucket,
        CORSConfiguration: {
          CORSRules: [
            {
              AllowedHeaders: ['*'],
              AllowedMethods: ['GET', 'PUT', 'HEAD'],
              AllowedOrigins: [appUrl, 'http://localhost:5173', 'http://localhost:8787'],
              ExposeHeaders: ['ETag'],
              MaxAgeSeconds: 3000
            }
          ]
        }
      })
    )
    .catch((e) => console.warn(`  (CORS skipped: ${e?.name ?? e})`))

  console.log(`✔ bucket ${bucket} is private with CORS for ${appUrl}`)
}

await ensureTables()
await ensureOrgIndexes()
await ensureInboundAliasIndex()
await ensureBucket()
console.log('\n✅ Infrastructure ready.')
