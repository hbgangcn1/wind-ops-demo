# 风巡 WindOps

风电报警收敛、证据链诊断和工单建议的夜间值班驾驶舱。

**本 demo 使用合成数据，不宣称准确率。**

所有 SCADA 数据、报警、事件和工单均来自确定性生成器，固定种子 20261213。无真实风机数据，无准确率声明，无生产部署声明。

## 在线演示

- GitHub Pages: https://hbgangcn1.github.io/wind-ops-demo/
- 源码仓库: https://github.com/hbgangcn1/wind-ops-demo

## 界面截图

### 全场总览

![全场总览](docs/screenshots/fleet-desktop.png)

### 单机诊断

![单机诊断 WT-03](docs/screenshots/diagnosis-wt-03.png)

### 工单建议

![工单建议](docs/screenshots/work-order-wo-03.png)

### 数据与模型说明

![数据与模型](docs/screenshots/data-model.png)

## 前置要求

- Bun 1.4.4 或更高版本。用 `bun --version` 检查；低于 1.4.4 先运行 `bun upgrade`，否则全新克隆下可能找不到 `vite` 命令。
- Git。
- 不需要单独安装 Node.js，构建、测试和开发服务器都由 Bun 驱动。

如果 `bun run dev` 提示 `command not found: vite`，说明当前环境的 `bun install` 没有生成 `node_modules/.bin`。先运行 `bun install --force`；仍不行时用 `bun pm bin` 检查 bin 目录，或在默认 hoisted linker 的干净环境重新安装。

## 快速开始

### 1. 克隆仓库

```bash
git clone https://github.com/hbgangcn1/wind-ops-demo.git
cd wind-ops-demo
```

### 2. 安装依赖

```bash
bun install
```

### 3. 生成数据

```bash
bun run data:generate
```

这会运行确定性生成器，产出 10 台风机、30 天、10 分钟粒度的合成 SCADA 数据，以及报警、事件、工单等派生数据。数据文件已经在 `public/data/` 中，这一步可以跳过。

### 4. 启动开发服务器

```bash
bun run dev
```

打开浏览器访问 http://localhost:5173

## 5 分钟演示路径

1. 打开 `/` 看全场总览。先看 218 条原始报警收敛到 14 个事件、4 个确认异常的漏斗，再看 WT-03、WT-07、WT-09 的优先队列，以及“今天不按设备故障处理”的排除项。
2. 点 WT-03 进入单机诊断。依次看诊断结论、证据时间线、规则评估、鉴别诊断（每个候选都有支持证据和反驳与缺口）、解释草稿、什么情况下会改判、相似案例。解释草稿标注“AI 草稿，需人工确认”，页面运行时不调用真实模型。
3. 点“生成工单建议”进入工单页。可以修改优先级和负责人，然后接受或驳回。驳回必须填写原因，空原因时确认按钮禁用；工单状态只保存在当前页面，刷新会重置，不派发、不落库。
4. 打开 `/data-model` 看数据与模型说明：合成数据来源、固定种子、注入故障表、规则清单、健康度公式、局限性和真实试点清单。页面明确写出不报告准确率、精确率、召回率或 F1。

可选：

- 打开 `/?demo=1` 会显示三步演示引导，不自动前进，也不遮挡主按钮。
- 直接打开深链：`/diagnosis/wt-03`、`/work-order/wo-03`、`/data-model`。
- 移动端可以用 390 宽度查看，页面没有横向溢出。

## 测试

运行全部测试：

```bash
bun test
```

测试覆盖数据不变量、规则引擎、报警收敛和分类直方图。

## 构建

```bash
bun run build
```

构建产物在 `dist/` 目录，同时生成 `dist/404.html` 供 SPA 深链使用。

构建后本地预览：

```bash
bun run preview
```

打开 http://localhost:4173

## 部署

本仓库当前使用 `gh-pages` 分支的 legacy Pages 部署，线上地址是 https://hbgangcn1.github.io/wind-ops-demo/。`.github/workflows/deploy-pages.yml` 文件保留着，但当前账号的 GitHub Actions 被 billing 锁挡住，实际部署走分支，不走 Actions。

完整步骤见 [docs/deploy.md](docs/deploy.md)，包括 `GITHUB_PAGES=true bun run build`、`dist/404.html`、Pages source 设置、分支部署和 Actions 备选路径。

## 架构概述

**技术栈:**

- React 19 + TypeScript
- Vite 构建
- Tailwind CSS v4 + shadcn/ui 组件
- ECharts 图表
- Bun 运行时和测试

**数据流:**

1. `scripts/generate-raw.ts` 用固定种子生成原始 SCADA 数据
2. `scripts/build-derived.ts` 运行规则引擎，产出报警、事件、工单
3. 所有数据以静态 JSON 形式存储在 `public/data/`
4. 前端通过类型化仓库读取数据，无运行时 API 调用

**规则引擎:**

- 原始报警层 A1-A8，阈值见 `docs/rule-spec.md`
- 收敛规则 R1-R4 识别确认异常，DQ1-DQ2 识别数据质量，XC1 识别外部约束，MN1 识别计划维护，BEN1 识别良性事件
- 218 条原始报警 → 14 个事件 → 4 个确认异常
- 分类直方图：4 确认异常 / 2 数据质量 / 1 外部约束 / 1 计划维护 / 6 良性

**页面结构:**

- `/` 和 `/fleet`：全场总览，优先级队列，收敛漏斗
- `/diagnosis/:turbineId`：单机诊断，证据链，替代解释，改判条件
- `/work-order/:workOrderId`：工单建议，可编辑，可接受/驳回
- `/data-model`：数据与模型说明，合成数据来源，规则清单，局限

## 数据来源

所有数据为合成数据，固定种子 20261213。

- 10 台风机 WT-01 至 WT-10
- 30 天数据，10 分钟粒度
- 43,200 个时间戳
- 注入故障：WT-03 齿轮箱过热、WT-07 变桨卡滞、WT-09 偏航偏差、WT-05 功率曲线偏离
- 数据质量问题：WT-02 风向传感器冻结、WT-06 通信中断
- 外部约束：WT-08 电网限功率
- 计划维护：WT-01 维护窗口

基线拟合仅使用 WT-04、WT-10 和注入前窗口数据，避免基线泄漏。

详细数据卡见 `docs/data-card.md`。

## 局限

- 10 分钟平均掩盖快速动态
- 无振动频谱分析
- 无叶片检查数据
- 无控制动作记录
- 无真实故障标签
- 不宣称准确率、精确率、召回率或 F1 分数

本 demo 展示可解释报警收敛和证据链诊断的概念，不是生产系统。真实部署需要每台风机的历史数据校准、故障标签和验证。

## 大模型角色

大模型仅解释证据、检索手册、起草工单文本，不单独定故障。故障假设由规则与证据给出，大模型只解释与起草。所有生成的文本标注“AI 草稿，需人工确认”。

## 许可证

MIT License - 见 [LICENSE](LICENSE)
