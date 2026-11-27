import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://shenzhou.win',
  output: 'static',
  build: { inlineStylesheets: 'auto' },
  vite: {
    build: {
      assetsInlineLimit: 0,
      // keep the licence comments three.js and GSAP ship in their code (@license, /*! … */); Vite drops them when it
      // minifies unless comments.legal is set. Full licence texts: /THIRD-PARTY-NOTICES.txt
      rolldownOptions: { output: { comments: { legal: true } } },
    },
  },
});
