import express from 'express';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_SCRIPT_HOSTS = new Set([
  'script.google.com',
  'script.googleusercontent.com',
]);

function validateAppsScriptUrl(rawUrl: unknown): URL {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw new Error('Apps Script Web App URL is required.');
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Invalid Apps Script URL format.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Apps Script URL must use HTTPS.');
  }
  if (!ALLOWED_SCRIPT_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error(
      'URL host must be script.google.com or script.googleusercontent.com.'
    );
  }
  if (!parsed.pathname.startsWith('/macros/')) {
    throw new Error('URL must point to a deployed Apps Script /macros/ endpoint.');
  }
  return parsed;
}

async function verifyGoogleBearerToken(authHeader: string | undefined): Promise<boolean> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return false;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return false;

  try {
    const res = await fetch(
      `https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=${encodeURIComponent(token)}`,
      {signal: AbortSignal.timeout(5000)}
    );
    return res.ok;
  } catch {
    return false;
  }
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({limit: '1mb'}));

  app.get('/api/health', (_req, res) => {
    res.json({ok: true});
  });

  app.post('/api/apps-script/execute', async (req, res) => {
    const authHeader = req.headers.authorization;
    const isValidUser = await verifyGoogleBearerToken(authHeader);
    if (!isValidUser) {
      res.status(401).json({
        error: 'Authentication required. Please sign in with Google again.',
      });
      return;
    }

    const {scriptUrl, method = 'POST', payload} = req.body ?? {};

    let targetUrl: URL;
    try {
      targetUrl = validateAppsScriptUrl(scriptUrl);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Invalid script URL';
      res.status(400).json({error: message});
      return;
    }

    const normalizedMethod = String(method).toUpperCase();
    if (normalizedMethod !== 'GET' && normalizedMethod !== 'POST') {
      res.status(400).json({error: 'Method must be GET or POST.'});
      return;
    }

    const startedAt = Date.now();

    try {
      if (normalizedMethod === 'GET' && payload && typeof payload === 'object') {
        for (const [k, v] of Object.entries(payload as Record<string, unknown>)) {
          if (v !== undefined && v !== null) {
            targetUrl.searchParams.set(
              k,
              typeof v === 'object' ? JSON.stringify(v) : String(v)
            );
          }
        }
      }

      const fetchOptions: RequestInit = {
        method: normalizedMethod,
        redirect: 'follow',
        signal: AbortSignal.timeout(15000),
        headers:
          normalizedMethod === 'POST'
            ? {'Content-Type': 'application/json'}
            : undefined,
        body:
          normalizedMethod === 'POST'
            ? JSON.stringify(payload ?? {})
            : undefined,
      };

      const upstream = await fetch(targetUrl.toString(), fetchOptions);
      if (upstream.url) {
        const finalHost = new URL(upstream.url).hostname.toLowerCase();
        if (!ALLOWED_SCRIPT_HOSTS.has(finalHost)) {
          res.status(502).json({
            ok: false,
            status: 502,
            durationMs: Date.now() - startedAt,
            error: 'Unexpected redirect outside Google Apps Script domains.',
          });
          return;
        }
      }
      const durationMs = Date.now() - startedAt;
      const contentType = upstream.headers.get('content-type') || 'text/plain';
      const text = await upstream.text();

      let parsedJson: unknown = null;
      try {
        parsedJson = JSON.parse(text);
      } catch {
        parsedJson = null;
      }

      res.json({
        ok: upstream.ok,
        status: upstream.status,
        durationMs,
        contentType,
        body: text.slice(0, 20000),
        parsedJson,
      });
    } catch (err: unknown) {
      const durationMs = Date.now() - startedAt;
      const message =
        err instanceof Error ? err.message : 'Failed to reach Apps Script endpoint.';
      res.status(502).json({
        ok: false,
        status: 502,
        durationMs,
        error: message,
      });
    }
  });

  app.post('/api/steadfast/proxy', async (req, res) => {
    const authHeader = req.headers.authorization;
    const isValidUser = await verifyGoogleBearerToken(authHeader);
    if (!isValidUser) {
      res.status(401).json({
        ok: false,
        status: 401,
        error: 'Authentication required. Please sign in with Google again.',
      });
      return;
    }

    const apiKey = process.env.STEADFAST_API_KEY?.trim();
    const secretKey = process.env.STEADFAST_SECRET_KEY?.trim();
    if (!apiKey || !secretKey) {
      res.status(503).json({
        ok: false,
        status: 503,
        error:
          'Steadfast API credentials (STEADFAST_API_KEY, STEADFAST_SECRET_KEY) are not configured in server secrets.',
      });
      return;
    }

    const {method = 'GET', path: rawPath, payload} = req.body ?? {};
    const normalizedMethod = String(method).toUpperCase();
    if (normalizedMethod !== 'GET' && normalizedMethod !== 'POST') {
      res.status(400).json({ok: false, status: 400, error: 'Method must be GET or POST.'});
      return;
    }

    if (typeof rawPath !== 'string' || !rawPath.startsWith('/')) {
      res.status(400).json({ok: false, status: 400, error: 'Invalid Steadfast API path.'});
      return;
    }

    const safeSegment = /^[a-zA-Z0-9_-]{1,80}$/;
    let allowed = false;
    try {
      if (normalizedMethod === 'POST') {
        allowed = rawPath === '/create_order' || rawPath === '/create_order/bulk-order';
      } else {
        if (rawPath === '/get_balance' || rawPath === '/payments') {
          allowed = true;
        } else if (rawPath.startsWith('/payments?page=')) {
          const page = decodeURIComponent(rawPath.slice('/payments?page='.length));
          allowed = /^\d{1,5}$/.test(page);
        } else if (rawPath.startsWith('/payments/')) {
          allowed = safeSegment.test(decodeURIComponent(rawPath.slice('/payments/'.length)));
        } else if (rawPath.startsWith('/status_by_cid/')) {
          allowed = safeSegment.test(decodeURIComponent(rawPath.slice('/status_by_cid/'.length)));
        } else if (rawPath.startsWith('/status_by_invoice/')) {
          allowed = safeSegment.test(decodeURIComponent(rawPath.slice('/status_by_invoice/'.length)));
        } else if (rawPath.startsWith('/status_by_trackingcode/')) {
          allowed = safeSegment.test(
            decodeURIComponent(rawPath.slice('/status_by_trackingcode/'.length))
          );
        } else if (rawPath.startsWith('/fraud_check?phone=')) {
          const phone = decodeURIComponent(rawPath.slice('/fraud_check?phone='.length));
          allowed = /^01\d{9}$/.test(phone);
        }
      }
    } catch {
      allowed = false;
    }

    if (!allowed) {
      res.status(400).json({
        ok: false,
        status: 400,
        error: 'Unsupported Steadfast API path or method.',
      });
      return;
    }

    const targetUrl = `https://portal.packzy.com/api/v1${rawPath}`;
    try {
      const upstream = await fetch(targetUrl, {
        method: normalizedMethod,
        signal: AbortSignal.timeout(15000),
        headers: {
          'Api-Key': apiKey,
          'Secret-Key': secretKey,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body:
          normalizedMethod === 'POST' && payload !== undefined
            ? JSON.stringify(payload)
            : undefined,
      });

      const rawText = await upstream.text();
      let parsed: unknown = null;
      try {
        parsed = rawText ? JSON.parse(rawText) : null;
      } catch {
        parsed = null;
      }

      if (!upstream.ok || !parsed) {
        const errMsg =
          (parsed &&
            typeof parsed === 'object' &&
            (('message' in parsed && String((parsed as {message?: unknown}).message)) ||
              ('error' in parsed && String((parsed as {error?: unknown}).error)))) ||
          `Steadfast API error (${upstream.status})`;
        res.status(upstream.status >= 400 ? upstream.status : 502).json({
          ok: false,
          status: upstream.status,
          data: parsed,
          error: errMsg,
        });
        return;
      }

      res.json({
        ok: true,
        status: upstream.status,
        data: parsed,
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Failed to reach Steadfast Courier API.';
      res.status(502).json({
        ok: false,
        status: 502,
        error: message,
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*all', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Application build not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
