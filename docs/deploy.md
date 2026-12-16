# Deploy to GitHub Pages

本文说明把 wind-ops-demo 发布到 GitHub Pages 的两种方式。当前仓库使用 **gh-pages 分支** 的 legacy 部署，GitHub Actions 工作流保留但未作为实际发布路径。

- 线上地址: https://hbgangcn1.github.io/wind-ops-demo/
- 仓库: https://github.com/hbgangcn1/wind-ops-demo

## 为什么用 gh-pages 分支

仓库名是 `wind-ops-demo`，Pages 地址带项目子路径 `/wind-ops-demo/`。`vite.config.ts` 在 `GITHUB_PAGES=true` 时把 `base` 设为 `/wind-ops-demo/`，本地开发保持 `/`。

当前账号的 GitHub Actions 被 billing 锁挡住，`.github/workflows/deploy-pages.yml` 的 push 运行会失败。为了保持线上可访问，实际发布走 `gh-pages` 分支。等工作流可用时，可以切回 Actions，见下文。

## 前置要求

- Bun 1.4 或更高版本，已在 1.4.2 和 1.4.4 上验证
- 对仓库有 `push` 权限
- 已在 GitHub 仓库 Settings 中启用 Pages

## 本地构建 Pages 产物

```bash
bun install
bun run data:generate
bun run typecheck
bun test
GITHUB_PAGES=true bun run build
```

`bun run build` 会执行 `vite build && bun scripts/postbuild.ts`，产出：

- `dist/`：生产构建
- `dist/404.html`：`dist/index.html` 的副本，GitHub Pages 用它把未知路径交给 SPA 路由
- `dist/data/`：静态 JSON 数据
- `dist/data/scada/`：10 台风机数据
- `dist/manual/wind-ops-user-manual.pdf`：PDF 使用手册

`GITHUB_PAGES=true` 必须设置，否则资源路径会是 `/assets/...`，在项目子路径下 404。

## 方式一：gh-pages 分支部署

### 1. 准备分支

如果本地还没有 `gh-pages` 分支：

```bash
git fetch origin gh-pages
git worktree add ../wind-ops-demo-pages gh-pages
```

如果分支不存在，创建一个 orphan 分支：

```bash
git worktree add --orphan -b gh-pages ../wind-ops-demo-pages
```

### 2. 替换构建产物

在 `wind-ops-demo-pages` 工作树中清空旧产物，把主工作树的 `dist/` 内容复制进去：

```bash
cd ../wind-ops-demo-pages
rm -rf assets data manual index.html 404.html .nojekyll
cp -r ../wind-ops-demo/dist/. .
touch .nojekyll
```

`gh-pages` 分支根目录应包含：

```text
index.html
404.html
.nojekyll
assets/
data/
manual/
```

### 3. 提交并推送

```bash
git add -A
git commit -m "chore: publish wind-ops-demo"
git push origin gh-pages
```

如果 `git push` 因网络失败，可以用 GitHub API 或网页上传更新 `gh-pages` 分支。推送后 Pages 会自动重新构建。

### 4. 配置 Pages

1. 打开仓库 Settings → Pages。
2. Build and deployment → Source 选择 **Deploy from a branch**。
3. Branch 选择 **gh-pages**，目录选择 **/ (root)**。
4. 保存，等待 Pages 构建完成。

### 5. 验证

- https://hbgangcn1.github.io/wind-ops-demo/
- https://hbgangcn1.github.io/wind-ops-demo/diagnosis/wt-03
- https://hbgangcn1.github.io/wind-ops-demo/work-order/wo-03
- https://hbgangcn1.github.io/wind-ops-demo/data-model
- https://hbgangcn1.github.io/wind-ops-demo/scenario-lab

深链在 HTTP 层可能返回 404，但响应体是 `404.html` 的 SPA shell，浏览器加载 JS 后应渲染对应页面标题。

## 方式二：GitHub Actions 部署

仓库已包含 `.github/workflows/deploy-pages.yml`。在 Actions 可用时：

1. 打开仓库 Settings → Pages。
2. Build and deployment → Source 选择 **GitHub Actions**。
3. 推送到 `main`，工作流会构建并部署。
4. 在 Actions 页面确认 `Deploy to GitHub Pages` 成功。

当前账号的 Actions 被 billing 锁挡住，运行会失败。失败信息是 “The job was not started because your account is locked due to a billing issue.”。这不是站点代码的问题；在账单恢复前请使用 gh-pages 分支方式。

## 深链为什么需要 404.html

GitHub Pages 对磁盘上不存在的路径返回真实 404。SPA 的 `/diagnosis/wt-03` 在 Pages 上没有对应文件，所以 `postbuild.ts` 把 `index.html` 复制成 `404.html`。Pages 返回 `404.html` 后，React Router 用 basename `/wind-ops-demo` 匹配 `/diagnosis/wt-03` 并渲染页面。

## 故障排查

- **深链空白**：确认 `dist/404.html` 存在，并且构建时设置了 `GITHUB_PAGES=true`。
- **资源 404**：确认 `vite.config.ts` 的 base 是 `/wind-ops-demo/`，与仓库名一致。
- **页面标题错误**：确认 `src/app/router.tsx` 的 basename 来自 `import.meta.env.BASE_URL`。
- **`bun run build` 报 `command not found: vite`**：通常是本机 Bun 包缓存损坏，`bun pm ls` 显示 vite 已安装，但 `node_modules/vite` 是空目录。运行 `bun pm cache rm`，删除 `node_modules`，再 `bun install`。
- **Actions 失败**：查看是否是 billing 锁；如果是，改用 gh-pages 分支。
- **gh-pages 更新后没变化**：确认 Pages 的 Source 指向 `gh-pages` 分支，并查看 Pages 构建记录。
