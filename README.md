# Shader Lab

在网页内用 **Godot 4.5.1 的原生 WebAssembly 引擎**运行 `.gdshader`。Shader 源码不经过 GLSL 转译。

## 本地运行

需要 Linux x86_64、Python 3、Node.js 22+，首次安装需要网络。

```sh
npm ci
npm run setup:godot
npm run build
npm run dev
```

打开 http://localhost:4173 。构建完成后，`dist/` 是可独立托管的静态网站，不需要后端或 API key。运行时为单线程，无需 COOP/COEP 响应头。不要用 `file://` 打开页面。

固定版本的官方 Godot 编辑器与 Web 导出模板下载到 `.tools/`。脚本通过 HTTP Range 只下载单线程 Web 模板，而不是整个多平台模板包。更换 Godot 版本时，编辑器和模板必须一起更换。

## 功能

- CodeMirror 编辑器、语法高亮、行号、撤销、查找；650ms 防抖自动编译。
- 原生 `canvas_item` 和 `spatial` 编译。2D 画布；3D 球体、平面、立方体及轨道相机。
- 从 Godot 编译器读取 uniform schema。数值、hint_range、颜色/透明度、布尔、向量、sampler2D 图片。
- 编译错误输出与失败回退；动画暂停、3D 自动旋转与全屏。
- 六个可编辑示例、本机按示例保存代码、导入/导出 `.gdshader`。
- 贴图在浏览器转换为 PNG，最大尺寸 2048 像素；只保存在当前会话。
- 通过同一文件选择框导入根目录 `.gdshaderinc`，供 `#include "file.gdshaderinc"` / `#include "res://file.gdshaderinc"` 使用。包含文件不持久保存。

快捷键：`Ctrl/Cmd+Enter` 运行，`Ctrl/Cmd+S` 导出。

## 兼容性范围

语法解析由 Godot 4.5.1 完成，渲染器为 Compatibility / WebGL 2。**不是所有 Godot 渲染器和场景的完整替代品**。

- 当前预览场景仅支持 `canvas_item` / `spatial`；不提供 particles、sky、fog、compute 预览。
- Forward+ / Mobile 专用功能不可用。灯光、网格、环境、纹理与用户项目不同，效果可能不同。
- 暂不提供全局 uniform、instance uniform 的配置、uniform 数组/矩阵控件、完整项目和目录树导入。
- 当前支持常用二维贴图；立方体/3D/数组纹理没有上传 UI。
- 浏览器需要 WebAssembly、WebGL 2、DecompressionStream；启用硬件加速。
- 首次需下载约 10–15 MB 引擎；代码编译失败会保留上一份有效材质。极高负载或死循环 Shader 仍可能触发浏览器 GPU watchdog。
- 代码仅在当前浏览器的 localStorage 保存；导出文件可永久保留。纹理与 include 需要下次重新导入。

## 结构

- `web/`：中文工作台、编辑器、示例与 JavaScript ↔ Godot 桥接。
- `godot/`：轻量预览场景与运行时 GDScript；可用匹配版本的 Godot 编辑器打开。
- `scripts/build.mjs`：导出 Godot、打包前端、gzip 引擎资产。
- `scripts/setup-godot.py`：下载固定版本官方工具与模板。

为了适配静态托管的单文件大小上限，构建将 WASM 压缩为 `godot.wasm.gz`，并仅在生成的 Godot asset loader 中替换 fetch 调用。前端用浏览器原生解压生成 `application/wasm` Response。Shader 源码和 Godot 编译器没有被修改。

## 许可

Godot Engine 使用 MIT 许可，第三方声明见 `godot/LICENSE.txt` 与 `godot/COPYRIGHT.txt`。网页依赖的许可随对应 npm 包提供。
