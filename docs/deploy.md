# Deploy to GitHub Pages

> This demo publishes the built SPA to GitHub Pages at
> `https://hbgangcn1.github.io/wind-ops-demo/`.
>
> The repo name is `wind-ops-demo` and the Pages URL uses the project subpath,
> so `vite.config.ts` sets `base: "/wind-ops-demo/"` when the environment
> variable `GITHUB_PAGES=true`. Local dev keeps `base: "/"`.

## Prerequisites

- A public GitHub repository `hbgangcn1/wind-ops-demo` already exists.
- GitHub Actions are enabled for the repository.
- You have `push` access to `main`.

## Build locally

```bash
bun install
bun run data:generate          # generates raw SCADA + derived artifacts
bun run typecheck
bun test
GITHUB_PAGES=true bun run build
```

After `bun run build`:

- `dist/` contains the production build.
- `dist/404.html` is a copy of `dist/index.html`, required for SPA deep links
  (client-side routes like `/diagnosis/wt-03` would otherwise return a 404).

## Enable GitHub Pages

1. Open the repository on GitHub: <https://github.com/hbgangcn1/wind-ops-demo>.
2. Go to **Settings → Pages**.
3. Under **Build and deployment → Source**, choose **GitHub Actions**.
4. The workflow `.github/workflows/deploy-pages.yml` will build the site and
   deploy it automatically on every push to `main`.

## Deep links

GitHub Pages serves a real 404 when a path does not exist on disk. Because the
app is a client-side SPA, the postbuild script copies `dist/index.html` to
`dist/404.html`. Pages then serves the SPA shell for any unknown path, and the
router picks up `/fleet`, `/diagnosis/wt-03`, `/work-order/wo-03`,
`/data-model`, etc.

Verify after deployment:

- <https://hbgangcn1.github.io/wind-ops-demo/>
- <https://hbgangcn1.github.io/wind-ops-demo/fleet>
- <https://hbgangcn1.github.io/wind-ops-demo/diagnosis/wt-03>
- <https://hbgangcn1.github.io/wind-ops-demo/work-order/wo-03>
- <https://hbgangcn1.github.io/wind-ops-demo/data-model>

## Troubleshooting

- **Blank page on deep link:** confirm `dist/404.html` exists in the deploy
  artifact and that `GITHUB_PAGES=true` was set during `bun run build` (so the
  `base` matches `/wind-ops-demo/`).
- **Assets 404:** the `base` in `vite.config.ts` must equal the repo subpath.
- **Workflow fails:** check the Actions tab for the `deploy-pages` run.
