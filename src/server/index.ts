import path from 'node:path'
import express, { type NextFunction, type Request, type Response } from 'express'
import { env } from './env'
import { authenticate } from './auth'
import { backfillMissingFrameworks } from './framework'
import { ensureBuiltinRoles } from './roles'
import { ensureSuperAdmins } from './orgs'
import { HttpError } from './lib/http'
import { authRouter } from './routes/auth'
import { adminRouter } from './routes/admin'
import { inviteRouter } from './routes/invites'
import { inspectionRouter } from './routes/inspections'
import { siteRouter } from './routes/sites'
import { searchRouter } from './routes/search'
import { dashboardRouter } from './routes/dashboard'
import { chatRouter } from './routes/chat'
import { regulationsRouter } from './routes/regulations'
import { formsRouter } from './routes/forms'
import { contractorRouter } from './routes/contractor'
import { inboundRouter, inboundWebhook } from './routes/inbound'
import { integrationsRouter } from './routes/integrations'
import { privacyRouter } from './routes/privacy'

const app = express()
app.disable('x-powered-by')
app.set('trust proxy', 1)
// The inbound email webhook carries base64 attachments, so it gets its own, larger
// body limit and is parsed ahead of the shared JSON middleware. It authenticates
// with a provider secret rather than a session, so it also sits ahead of
// `authenticate` — everything below it is parsed at the normal limit.
app.post('/api/inbound/webhook', express.json({ limit: '30mb' }), inboundWebhook)
app.use(express.json({ limit: '1mb' }))
app.use(authenticate)

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'cppi-app', region: env.AWS_REGION })
})

app.use('/api', authRouter)
app.use('/api/admin', adminRouter)
app.use('/api/invites', inviteRouter)
app.use('/api/inspections', inspectionRouter)
app.use('/api/sites', siteRouter)
app.use('/api/search', searchRouter)
app.use('/api/dashboard', dashboardRouter)
app.use('/api/regulations', regulationsRouter)
app.use('/api/forms', formsRouter)
app.use('/api/contractor', contractorRouter)
app.use('/api/inbound', inboundRouter)
app.use('/api/chat', chatRouter)
app.use('/api/integrations', integrationsRouter)
app.use('/api/privacy', privacyRouter)

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Not found' })
})

// Serve the built SPA. In production this bundle lives in dist/ next to index.html.
const staticDir = typeof __dirname !== 'undefined' ? __dirname : path.resolve(process.cwd(), 'dist')
app.use(
  express.static(staticDir, {
    setHeaders(res, filePath) {
      // The service worker and manifest must not be cached, otherwise a deploy
      // can leave clients stuck on an old shell.
      if (filePath.endsWith('sw.js') || filePath.endsWith('.webmanifest')) {
        res.setHeader('Cache-Control', 'no-cache')
      }
    }
  })
)

app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api')) return next()
  res.sendFile(path.join(staticDir, 'index.html'), (err) => {
    if (err) next(err)
  })
})

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const status = err instanceof HttpError ? err.status : 500
  const message = err instanceof Error ? err.message : 'Internal server error'
  if (status >= 500) console.error('[cppi] error:', err)
  res.status(status).json({ error: message })
})

app.listen(env.PORT, () => {
  console.log(`[cppi] API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`)
  console.log(`[cppi] region=${env.AWS_REGION} bucket=${env.S3_BUCKET}`)
  // Existing projects created before the framework existed get seeded here.
  void backfillMissingFrameworks()
  // Seed the built-in role rows (admin/manager/viewer) if the table is fresh.
  void ensureBuiltinRoles().catch((err) => console.warn('[cppi] could not seed roles:', err))
  // Make sure the default workspace exists and the platform super admins own it.
  void ensureSuperAdmins().catch((err) => console.warn('[cppi] could not initialise workspaces:', err))
})
