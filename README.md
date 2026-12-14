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

## 快速开始

### 安装依赖

```bash
bun install
```

### 生成数据

```bash
bun run data:generate
```

这会运行确定性生成器，产出 10 台风机、30 天、10 分钟粒度的合成 SCADA 数据，以及报警、事件、工单等派生数据。

### 启动开发服务器

```bash
bun run dev
```

打开浏览器访问 http://localhost:5173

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

构建产物在 `dist/` 目录。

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

大模型仅解释证据、检索手册、起草工单文本，不单独定故障。故障假设由规则与证据给出，大模型只解释与起草。所有生成的文本标注"AI 草稿，需人工确认"。

## 许可证

MIT License - 见 [LICENSE](LICENSE)
