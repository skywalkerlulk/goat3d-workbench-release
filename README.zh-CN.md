<div align="center">

# Goat3D Workbench

### 在三维里，看清每一只羊。

面向羊只点云的中英文三维查看与个体分析工作台。

论文接收后将公开数据集和研究代码。

[English](README.md) · [快速启动](#快速启动) · [API](docs/api.md) · [模型接入](docs/models.md)

<a href="docs/assets/overview.png"><img src="docs/assets/overview.png" alt="Goat3D 空间工作台" width="100%"></a>

</div>

## 从场景，走向个体

旋转场景，分离羊只，进入独立视图。导入、几何分割、逐羊检查和导出在同一个工作台中完成，补全与部位模型通过独立接口接入。

- **三维空间查看**：鼠标与方向键操作、透视／正交投影、标准视角和清晰的个体视图。
- **逐羊工作流**：去除地面、CPU几何分割、搜索候选、独立显隐和导出。
- **展示工具**：深浅背景、辅助图层、高度着色、普通／透明PNG、全屏和专注模式。
- **模型连接**：补全与身体部位分割接口、联动对比、结果导入。
- **测量工作区**：预留体尺、胸围／腹围切片与体重预测，提供轮廓拟合参考图库。
- **中英文切换**：页面、操作和功能状态统一切换。

## 快速启动

准备 Python 3.12及以上版本和当前 Node.js LTS。

```bash
./scripts/start.sh
```

启动器安装声明的依赖，并打开[工作台](http://127.0.0.1:5173)和[API文档](http://127.0.0.1:8000/docs)。macOS也可双击 `scripts/start.command`。在启动终端按 **Ctrl+C** 停止前后端。

<details>
<summary>手动启动与环境配置</summary>

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.lock
npm --prefix frontend ci

# 终端1，位于仓库根目录
.venv/bin/python -m uvicorn backend.app:app --host 127.0.0.1 --port 8000

# 终端2
npm --prefix frontend run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

可配置 `GOAT3D_PYTHON`、`GOAT3D_API_PORT`、`GOAT3D_UI_PORT` 和 `GOAT3D_DATA_DIR`，见 [.env.example](.env.example)。旧 `SHEEP3D_` 配置继续兼容，显式设置的 `GOAT3D_` 配置优先；语言偏好和依赖安装标记会自动迁移。

</details>

## 使用流程

1. **导入** PLY、PCD、TXT或XYZ，或选择已安装的真实扫描样例。
2. **确认坐标**，设置单位和向上轴；处理坐标统一为米制、Z轴向上。
3. **分离个体**，去除地面并检查羊只候选列表。
4. **独立查看**，选择单羊，查看几何、对比已有结果或调用已配置模型。
5. **导出结果**，保留原始点ID和处理记录。

<a href="docs/assets/workbench.png"><img src="docs/assets/workbench.png" alt="多羊场景工作台" width="100%"></a>

<a href="docs/assets/individual.png"><img src="docs/assets/individual.png" alt="单羊独立查看" width="100%"></a>

左侧菜单选择工具，右侧面板跟随当前场景或羊只。视窗获得焦点后，可用方向键移动视角。“显示”集中管理投影、颜色、辅助图层和截图。

默认显示4万点，可切换8万／16万点。操作视角时暂时降至1.2万点，结束后恢复；静止时按需重绘。处理与导出使用保存的完整点云。

## 功能状态

| 模块 | 状态 |
| --- | --- |
| 点云查看、上传与导出 | 可直接使用 |
| 地面去除与个体分离 | CPU几何基线 |
| 单羊补全 | 模型接口已备，需配置checkpoint |
| 身体部位分割 | 模型接口与结果显示 |
| 体尺 | 预留BH、BL、CG、AG、CW、RW |
| 胸围／腹围切片 | 拟合参考图库，实时提取预留 |
| 体重预测 | 接口预留 |

<a href="docs/assets/sections.png"><img src="docs/assets/sections.png" alt="胸围与腹围轮廓图库" width="100%"></a>

几何基线适合空间分散的羊只；接触和碎片化观测需要进一步检查。服务容量由 `GOAT3D_MAX_INSTANCES` 配置，默认256，范围1–1024。更多说明见[文件格式](docs/formats.md)、[模型接入](docs/models.md)与[参考图库](docs/reference-gallery.md)。

## 数据与模型

上传和结果默认保存在忽略的 `data/runtime/`。可选真实扫描样例放在 `data/local_samples/`；未安装样例时，从上传点云开始。图中的多羊样例由既有单羊扫描刚体摆放并加入解析地面构成，展示截图降低了显示密度。

扫描、checkpoint和本地结果与软件源码分开发行。后续权重会提供兼容配置和校验值。

## 开发与检查

```bash
.venv/bin/python -m pip install -r backend/requirements-dev.txt
./scripts/check.sh
```

前后端启动后，可运行浏览器检查：

```bash
PLAYWRIGHT_CHANNEL=chrome npm --prefix frontend run test:browser
PLAYWRIGHT_CHANNEL=chrome npm --prefix frontend run test:tools
PLAYWRIGHT_CHANNEL=chrome npm --prefix frontend run test:reserved
npm --prefix frontend run test:performance
```

使用已安装的Chrome或[Playwright Chromium](https://playwright.dev/docs/browsers)。涉及真实扫描的检查需要安装本地样例。目录与贡献方式见[贡献说明](docs/contributing.md)。

## 后续计划

- [x] 中英文点云查看与逐羊工作流
- [x] 几何分割、导出和模型接口
- [x] 显示设置与截图工具
- [ ] 兼容补全与部位分割checkpoint
- [ ] 接触场景细化
- [ ] 实时体尺、截面与体重估计

## 许可

原创代码采用[MIT许可](LICENSE)。依赖、模型、权重和数据保留各自条款，见[第三方说明](THIRD_PARTY_NOTICES.md)。

项目展示参考了 [FoundationPose](https://nvlabs.github.io/FoundationPose/)、[Concerto](https://pointcept.github.io/Concerto/) 和 [SAM 3D Objects](https://github.com/facebookresearch/sam-3d-objects) 等开源研究项目。
