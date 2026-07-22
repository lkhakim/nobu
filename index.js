require('dotenv').config();
const express   = require('express');
const cors      = require('cors');
const path      = require('path');
const fs        = require('fs');
const YAML      = require('yaml');
const swaggerUi = require('swagger-ui-express');

const { getTimestamp } = require('./src/security');

const app  = express();
const PORT = process.env.PORT || 3000;

// ─── Middleware ───────────────────────────────────────────────────────────────
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Request logger
app.use((req, res, next) => {
  console.log(`[${getTimestamp()}] ${req.method} ${req.path}`);
  next();
});

// ─── Swagger UI ───────────────────────────────────────────────────────────────
const swaggerPath = path.join(__dirname, 'swagger.yaml');
if (fs.existsSync(swaggerPath)) {
  const swaggerDoc = YAML.parse(fs.readFileSync(swaggerPath, 'utf8'));
  if (swaggerDoc.servers) {
    swaggerDoc.servers[0].url = `http://localhost:${PORT}`;
    swaggerDoc.servers[0].description = `Local Mock Server (default)`;
  }
  app.get('/swagger-custom.js', (req, res) => {
    res.sendFile(path.join(__dirname, 'swagger-custom.js'));
  });
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDoc, {
    customCss: '.swagger-ui .topbar { display: none }',
    customSiteTitle: 'Nobu Bank SNAP - QRIS MPM API Docs',
    customJs: ['/swagger-custom.js'],
  }));
  console.log(`📖 Swagger UI: http://localhost:${PORT}/api-docs`);
}

// ─── Mount Route Modules with explicit full path prefixes ────────────────────
// Express 5 fix: pass the router directly with the prefix, using router.use('/', ...)
const tokenRouter = require('./src/routes/token');
const qrisRouter  = require('./src/routes/qris');

// Mount so that router.post('/access-token/b2b') matches app path /v1.0/access-token/b2b
app.use('/v1.0', tokenRouter);
app.use('/v2.0', tokenRouter);  // swagger.yaml uses /v2.0/access-token/b2b
app.use('/v1.0/qr', qrisRouter);

// ─── Health Check ─────────────────────────────────────────────────────────────
app.get('/health', (req, res) => {
  res.json({
    status: 'OK',
    service: 'Nobu Bank SNAP QRIS MPM Mock Server',
    version: '1.4.5',
    timestamp: getTimestamp(),
    environment: 'sandbox',
  });
});

// ─── Root ─────────────────────────────────────────────────────────────────────
app.get('/', (req, res) => {
  res.json({
    name: 'Nobu Bank Open Banking SNAP - QRIS MPM Mock Server',
    version: '1.4.5',
    docs: `http://localhost:${PORT}/api-docs`,
    health: `http://localhost:${PORT}/health`,
    endpoints: {
      token:    `POST http://localhost:${PORT}/v1.0/access-token/b2b`,
      generate: `POST http://localhost:${PORT}/v1.0/qr/dynamic-qris/generate`,
      query:    `POST http://localhost:${PORT}/v1.0/qr/dynamic-qris/query`,
      cancel:   `POST http://localhost:${PORT}/v1.0/qr/dynamic-qris/cancel`,
      notify:   `POST http://localhost:${PORT}/v1.0/qr/dynamic-qris/notify`,
    },
  });
});

// ─── 404 handler ─────────────────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({
    responseCode: '4040000',
    responseMessage: `Endpoint not found: ${req.method} ${req.path}`,
  });
});

// ─── Error handler ────────────────────────────────────────────────────────────
app.use((err, req, res, next) => {
  console.error('[ERROR]', err);
  res.status(500).json({
    responseCode: '5000000',
    responseMessage: 'Internal Server Error',
  });
});

// ─── Start Server ─────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log('');
  console.log('╔════════════════════════════════════════════════════╗');
  console.log('║   🏦 Nobu Bank SNAP QRIS MPM Mock Server           ║');
  console.log('║   Version: 1.4.5  |  Environment: Sandbox/UAT      ║');
  console.log(`║   Running on: http://localhost:${PORT}               ║`);
  console.log(`║   Swagger UI:  http://localhost:${PORT}/api-docs      ║`);
  console.log('╚════════════════════════════════════════════════════╝');
  console.log('');
});

module.exports = app;
