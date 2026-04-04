const http = require('node:http');

const DEFAULT_PORT = 5791;
const parsedPort = Number(process.env.MOCK_INJECTOR_PORT || DEFAULT_PORT);
const port = Number.isFinite(parsedPort) && parsedPort > 0 ? Math.floor(parsedPort) : DEFAULT_PORT;

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Injector-Token',
  });
  response.end(JSON.stringify(payload));
}

function readRequestBody(request) {
  return new Promise((resolve, reject) => {
    let raw = '';

    request.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1024 * 1024) {
        reject(new Error('Payload too large.'));
        request.destroy();
      }
    });

    request.on('end', () => resolve(raw));
    request.on('error', reject);
  });
}

const server = http.createServer(async (request, response) => {
  if (request.method === 'OPTIONS') {
    sendJson(response, 204, {});
    return;
  }

  if (request.method !== 'POST') {
    sendJson(response, 405, { ok: false, message: 'Use POST requests only.' });
    return;
  }

  try {
    const rawBody = await readRequestBody(request);
    const body = rawBody ? JSON.parse(rawBody) : {};
    const action = typeof body.action === 'string' ? body.action : '';
    const payload = body && typeof body.payload === 'object' ? body.payload : {};

    if (action === 'attach') {
      sendJson(response, 200, {
        ok: true,
        message: 'Mock backend attached successfully.',
      });
      return;
    }

    if (action === 'execute') {
      const script = typeof payload.script === 'string' ? payload.script : '';
      const trimmed = script.trim();

      if (!trimmed) {
        sendJson(response, 200, {
          ok: false,
          message: 'Mock backend rejected empty script.',
        });
        return;
      }

      if (trimmed.toLowerCase().includes('fail-mock')) {
        sendJson(response, 200, {
          ok: false,
          message: 'Mock backend forced failure because script contains fail-mock.',
        });
        return;
      }

      sendJson(response, 200, {
        ok: true,
        message: 'Mock execute accepted (' + trimmed.length + ' chars).',
      });
      return;
    }

    sendJson(response, 400, {
      ok: false,
      message: 'Unknown action. Expected attach or execute.',
    });
  } catch (error) {
    sendJson(response, 400, {
      ok: false,
      message: 'Invalid request: ' + error.message,
    });
  }
});

server.listen(port, () => {
  console.log('Mock injector backend listening on http://127.0.0.1:' + port);
});
