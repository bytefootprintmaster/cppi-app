import { DescribeTableCommand, DynamoDBClient } from '@aws-sdk/client-dynamodb'
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  ScanCommand,
  UpdateCommand
} from '@aws-sdk/lib-dynamodb'
import { env } from './env'

const base = new DynamoDBClient({ region: env.AWS_REGION })

export const ddb = DynamoDBDocumentClient.from(base, {
  marshallOptions: { removeUndefinedValues: true }
})

/** Table names (single prefix, several purpose-built tables). */
export const T = {
  /** Workspaces. One row per tenant; the boundary every other table is scoped by. */
  orgs: `${env.TABLE_PREFIX}orgs`,
  users: `${env.TABLE_PREFIX}users`,
  credentials: `${env.TABLE_PREFIX}credentials`,
  invites: `${env.TABLE_PREFIX}invites`,
  /** Connected Google accounts (Gmail read + Drive import). One row per user. */
  googleConnections: `${env.TABLE_PREFIX}google_connections`,
  /** Append-only audit trail: one row per mutating action, keyed by scope. */
  auditLog: `${env.TABLE_PREFIX}audit_log`,
  /** Privacy incident / breach register, keyed by scope. */
  incidents: `${env.TABLE_PREFIX}incidents`,
  /** Role definitions: the three built-ins plus any custom roles an admin adds. */
  roles: `${env.TABLE_PREFIX}roles`,
  sites: `${env.TABLE_PREFIX}sites`,
  /** One row per project: the knowledge-base facts municipal forms ask for. */
  projectFacts: `${env.TABLE_PREFIX}project_facts`,
  /** Contractor portal: scopes of work and white-label invoices, one set per project. */
  scopes: `${env.TABLE_PREFIX}scopes`,
  invoices: `${env.TABLE_PREFIX}invoices`,
  /** Inbound project email: one row per message routed to a project's alias. */
  inboundEmails: `${env.TABLE_PREFIX}inbound_emails`,
  stages: `${env.TABLE_PREFIX}stages`,
  milestones: `${env.TABLE_PREFIX}milestones`,
  folders: `${env.TABLE_PREFIX}folders`,
  assets: `${env.TABLE_PREFIX}assets`,
  remarks: `${env.TABLE_PREFIX}remarks`,
  budget: `${env.TABLE_PREFIX}budget`,
  budgetCategories: `${env.TABLE_PREFIX}budget_categories`,
  /** File search index. Written by the agent, read here for portal search. */
  fileIndex: `${env.TABLE_PREFIX}file_index`,
  fileTerms: `${env.TABLE_PREFIX}file_terms`,
  /** Intelligence layer, written by the agent and read here for the dashboard. */
  documentIntelligence: `${env.TABLE_PREFIX}document_intelligence`,
  findings: `${env.TABLE_PREFIX}findings`,
  relationships: `${env.TABLE_PREFIX}relationships`,
  kpis: `${env.TABLE_PREFIX}kpis`,
  /** Field visits: the automatic check-in and the manual site-session timer. */
  siteSessions: `${env.TABLE_PREFIX}site_sessions`,
  /** Assistant chat: saved conversation threads and their messages. */
  chatThreads: `${env.TABLE_PREFIX}chat_threads`,
  chatMessages: `${env.TABLE_PREFIX}chat_messages`,
  /**
   * Municipal regulations corpus: bylaws, forms, fee schedules and standards
   * scraped from a city/town website. Keyed by `place` (a town/city slug), not by
   * project, because a bylaw belongs to a jurisdiction rather than a site.
   */
  regulations: `${env.TABLE_PREFIX}regulations`,
  regulationTerms: `${env.TABLE_PREFIX}regulation_terms`,
  regulationChunks: `${env.TABLE_PREFIX}regulation_chunks`,
  regulationsMeta: `${env.TABLE_PREFIX}regulations_meta`
} as const

export async function getItem<Item>(
  table: string,
  key: Record<string, unknown>,
  consistentRead = false
): Promise<Item | undefined> {
  const res = await ddb.send(new GetCommand({ TableName: table, Key: key, ConsistentRead: consistentRead }))
  return res.Item as Item | undefined
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function putItem(table: string, item: Record<string, any>): Promise<void> {
  await ddb.send(new PutCommand({ TableName: table, Item: item }))
}

export async function deleteItem(table: string, key: Record<string, unknown>): Promise<void> {
  await ddb.send(new DeleteCommand({ TableName: table, Key: key }))
}

export async function updateFields(
  table: string,
  key: Record<string, unknown>,
  fields: Record<string, unknown>
): Promise<void> {
  const entries = Object.entries(fields).filter(([, v]) => v !== undefined)
  if (entries.length === 0) return
  const names: Record<string, string> = {}
  const values: Record<string, unknown> = {}
  const sets: string[] = []
  entries.forEach(([k, v], i) => {
    names[`#f${i}`] = k
    values[`:v${i}`] = v
    sets.push(`#f${i} = :v${i}`)
  })
  await ddb.send(
    new UpdateCommand({
      TableName: table,
      Key: key,
      UpdateExpression: `SET ${sets.join(', ')}`,
      ExpressionAttributeNames: names,
      ExpressionAttributeValues: values
    })
  )
}

interface QueryOpts {
  KeyConditionExpression: string
  ExpressionAttributeValues: Record<string, unknown>
  ExpressionAttributeNames?: Record<string, string>
  /** Return only these attributes, so a list view isn't shipped a document's text. */
  ProjectionExpression?: string
  /** Drop rows the key condition matched. Applied after the read, so keep it cheap. */
  FilterExpression?: string
  IndexName?: string
  ConsistentRead?: boolean
  /** Newest-first when false. Defaults to oldest-first. */
  ScanIndexForward?: boolean
  /** Read at most one page of this many rows, instead of paging through everything. */
  Limit?: number
}

export async function queryAll<Item>(table: string, opts: QueryOpts): Promise<Item[]> {
  const items: Item[] = []
  let ExclusiveStartKey: Record<string, unknown> | undefined
  do {
    const res = await ddb.send(
      new QueryCommand({ TableName: table, ...opts, ExclusiveStartKey })
    )
    for (const item of res.Items ?? []) items.push(item as Item)
    // A limit asks for a single, bounded page (e.g. the newest N audit rows).
    if (opts.Limit) break
    ExclusiveStartKey = res.LastEvaluatedKey as Record<string, unknown> | undefined
  } while (ExclusiveStartKey)
  return items
}

export async function scanAll<Item>(table: string): Promise<Item[]> {
  const items: Item[] = []
  let ExclusiveStartKey: Record<string, unknown> | undefined
  do {
    const res = await ddb.send(new ScanCommand({ TableName: table, ExclusiveStartKey }))
    for (const item of res.Items ?? []) items.push(item as Item)
    ExclusiveStartKey = res.LastEvaluatedKey as Record<string, unknown> | undefined
  } while (ExclusiveStartKey)
  return items
}

/** Return whether a table and all of its GSIs are ready to serve requests. */
export async function tableIsActive(table: string): Promise<boolean> {
  try {
    const result = await base.send(new DescribeTableCommand({ TableName: table }))
    return (
      result.Table?.TableStatus === 'ACTIVE' &&
      (result.Table.GlobalSecondaryIndexes ?? []).every((index) => index.IndexStatus === 'ACTIVE')
    )
  } catch (err) {
    if (err instanceof Error && err.name === 'ResourceNotFoundException') return false
    throw err
  }
}
