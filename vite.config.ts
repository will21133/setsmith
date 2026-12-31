import { defineConfig, mergeConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { onlineConfig } from './online/vite.online.ts';

const online = onlineConfig({
  id: 'setsmith',
  title: 'Setsmith online: fsQCA and NCA, free',
  text: 'Fuzzy-set qualitative comparative analysis (fsQCA) in the browser: calibration, necessity, NCA, truth table, configuration table with core and peripheral conditions, robustness. Opens Excel, CSV and SPSS files. 在线定性比较分析，免费，数据不上传。',
});

export default defineConfig(({ mode }) =>
  mergeConfig(
    {
      root: 'web',
      plugins: [react()],
      build: { outDir: '../dist', emptyOutDir: true, chunkSizeWarningLimit: 1200 },
      server: { port: 5173, proxy: { '/api': 'http://127.0.0.1:5688' } },
    },
    mode === 'online' ? online : {},
  ),
);
