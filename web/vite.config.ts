import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// /api 代理到 TS 网关，端口由 dev.sh 通过环境变量 GATEWAY_PORT 注入。
const gatewayPort = process.env.GATEWAY_PORT || '8790';

export default defineConfig({
  plugins: [react()],
  server: {
    // 明确监听 IPv4 的 127.0.0.1，与 dev.sh 打印的地址保持一致（macOS 上 localhost 默认走 IPv6 会访问不到）
    host: '127.0.0.1',
    port: Number(process.env.WEB_PORT) || 5179,
    proxy: {
      '/api': {
        target: `http://127.0.0.1:${gatewayPort}`,
        changeOrigin: true,
      },
    },
  },
});
