/**
 * 本地运行时入口（Node 24）：加载 server/index.ts，挂到 node:http。
 *
 * 相比 NovelAgent，本实验室无需 D1/KV/Queue，只需把 Worker fetch handler 挂到 HTTP，
 * 使网关能直接 fetch 本地 Python 引擎（8000）。
 *
 * 用法：node --import tsx server/local/server.cjs（配合 dev.sh 三进程启动）
 */
const path = require('path');
const http = require('node:http');

const PORT = parseInt(process.env.PORT || '8790', 10);
const HOST = '127.0.0.1';

async function main() {
  // 加载 Worker 入口（tsx 即时编译 TS）
  const workerPath = path.resolve(__dirname, '..', 'index.ts');
  const worker = (await import(`file://${workerPath}?t=${Date.now()}`)).default;

  if (!worker?.fetch) throw new Error('server/index.ts 未导出 fetch handler');

  // 运行时环境注入
  const env = {
    ENGINE_URL: process.env.ENGINE_URL || 'http://127.0.0.1:8000',
    APP_ENV: 'local',
  };

  // ExecutionContext 适配
  const ctx = {
    waitUntil(promise) {
      Promise.resolve(promise).catch((err) => console.error('[Local] waitUntil 异常:', err));
    },
    passThroughOnException() {},
    props: {},
  };

  // HTTP 服务：Request/Response 与 node:http 互转
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, `http://${req.headers.host || `${HOST}:${PORT}`}`);
      const headers = new Headers();
      for (const [key, value] of Object.entries(req.headers)) {
        if (Array.isArray(value)) value.forEach((v) => headers.append(key, v));
        else if (value != null) headers.set(key, value);
      }
      const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await readBody(req);
      const request = new Request(url, { method: req.method, headers, body });

      const response = await worker.fetch(request, env, ctx);

      res.writeHead(response.status, [...response.headers.entries()]);
      if (response.body) {
        const reader = response.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          res.write(Buffer.from(value));
        }
      }
      res.end();
    } catch (err) {
      console.error('[Local] 请求处理异常:', err);
      if (!res.headersSent) res.writeHead(500, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ success: false, code: 500, message: '本地服务内部错误' }));
    }
  });

  server.listen(PORT, HOST, () => {
    console.log(`[Local] 网关已启动: http://${HOST}:${PORT}`);
    console.log(`[Local]   - 引擎地址: ${env.ENGINE_URL}`);
    console.log('[Local]   - /api/v1/engine/* 转发到 Python 引擎');
  });
}

/** 读取请求体（支持流式）。 */
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

main().catch((err) => {
  console.error('[Local] 启动失败:', err);
  process.exit(1);
});
