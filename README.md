# Three.js Playground

A Three.js starter project built with Vite and TypeScript, configured for automated deployment to GitHub Pages.

## Live Demo

- https://hyeonseopjeon.github.io/threejs-playground/

## Local Development

```bash
npm install
npm run dev
```

## Production Build

```bash
npm run build
npm run preview
```

## Automated Deployment (GitHub Pages)

Pushing to the `main` branch automatically runs `.github/workflows/deploy.yml` to build the Vite bundle and deploy `dist/` to GitHub Pages.
