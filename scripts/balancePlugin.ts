import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { BALANCE_ENDPOINT, RUNE_POWER_ENDPOINT } from '../src/types/balance';
import { appendBalanceMatches, isBalanceMatch, loadBalanceFile, loadRunePowerReports } from './balanceStore';

function acceptsLocalRequest(request: IncomingMessage) {
  const host = request.headers.host;
  const address = request.socket.remoteAddress;
  const origin = request.headers.origin;
  return Boolean(host && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)
    && address && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(address)
    && (!origin || origin === `http://${host}` || origin === `https://${host}`)
    && (!request.headers['sec-fetch-site'] || ['same-origin', 'none'].includes(request.headers['sec-fetch-site'])));
}

async function readRecord(request: IncomingMessage) {
  if (request.headers['content-type'] !== 'application/json') return null;
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const part of request) {
    const chunk = Buffer.isBuffer(part) ? part : Buffer.from(part);
    size += chunk.length;
    if (size > 64 * 1024) return null;
    chunks.push(chunk);
  }
  try {
    const record: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    return isBalanceMatch(record) && record.source === 'adventure' ? record : null;
  } catch {
    return null;
  }
}

async function handleBalanceRequest(request: IncomingMessage, response: ServerResponse, root: string) {
  response.setHeader('Cache-Control', 'no-store');
  if (!acceptsLocalRequest(request)) {
    response.writeHead(403).end();
  } else if (request.url === RUNE_POWER_ENDPOINT) {
    if (request.method !== 'GET') {
      response.writeHead(405, { Allow: 'GET' }).end();
      return;
    }
    const reports = await loadRunePowerReports(root);
    response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(reports));
  } else if (request.method === 'GET') {
    const matches = await loadBalanceFile(root);
    response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(matches));
  } else if (request.method === 'POST') {
    const match = await readRecord(request);
    if (!match) {
      response.writeHead(400).end();
      return;
    }
    await appendBalanceMatches(root, [match]);
    response.writeHead(204).end();
  } else {
    response.writeHead(405, { Allow: 'GET, POST' }).end();
  }
}

export function balancePlugin(): Plugin {
  return {
    name: 'massive-spell-balance',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (request.url !== BALANCE_ENDPOINT && request.url !== RUNE_POWER_ENDPOINT) return next();
        void handleBalanceRequest(request, response, server.config.root).catch((error: unknown) => {
          server.config.logger.error(`Unable to access balance records: ${String(error)}`);
          response.writeHead(500).end();
        });
      });
    },
  };
}
