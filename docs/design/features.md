# 3D-VisualPanel 功能设计

## 1. 系统定位与目标

3D-VisualPanel 是 3D-PDSE 的可视化前端，面向人体姿态检测、三维骨骼估计和医学相关研究原型的操作与观察场景。

前端应同步展示相机画面与对应的关键点识别结果，提供二维叠加、三维骨架、姿态指标和运动轨迹的查看能力，并支持实时分析与离线回放。本文定义功能与交互行为，不限定前端框架、渲染技术和通信协议的具体实现。

### 当前实现范围

当前围绕已验证的 Femto Bolt RGBD 录像和 K4ABT 关键点结果，提供完整的本地操作流程：

- 设置 PDSE 服务地址与默认资源目录；默认读取 PDSE 仓库的 `outputs`，JSON 与视频分别存于 `json/`、`videos/`。
- Keypoints display 枚举已有骨骼 JSON，支持添加后端可访问路径的 JSON 引用，也可直接打开本地文件。
- 播放、定位和逐帧查看关键点，显示三维骨架、关节坐标、置信度与有效性，并支持多结果切换。
- 通过后端录制 RGB、深度、IR 和标定信息组成的 MKV，支持定时录制与停止后保存。
- 上传或选择已有 RGBD MKV，调用 CPU/CUDA 离线推理，查看已处理帧数、完成/失败状态并取消任务。
- 管理 JSON 和视频：下载、从列表移出、恢复显示以及确认后删除实际文件。
- 隐藏条目和外部 JSON 引用仅保存在浏览器本地；后端不存储这类列表记录，实际文件删除由后端执行。

原始 RGB/深度画面预览、标定后的二维叠加、单张 RGB/RGBD 提交、实时分析同步和指标曲线继续作为后续能力规划。相机与 SDK 的实际执行需在已配置的容器中验收。

## Implemented camera calibration

Navigation places **Calibration** before **RGBD recording**. The page starts/stops one backend camera session and shows current acceleration, angular velocity, source timestamps and camera default-down (+Y) tilt relative to gravity. A 3D depth cloud supports orbit, pan, zoom and presets. A ten-second static calibration request yields backend quality/rejection feedback and, when accepted, `n`, `p` in mm, `d` in mm, calibrated tilt and a JSON download.

Calibration cannot overlap recording, photography or inference. Leaving the page requests camera closure. Stream loss clears live readings and points, and a changed orientation hides the accepted floor grid. Accepted files are saved by PDSE, independent of browser preferences. The frontend does not generate plane coefficients or automatically transform skeleton data. Container compilation, physical-camera acceptance and independent accuracy measurement remain separate validation stages.

## Implemented Analysis source selection

An **Analysis** navigation entry follows **Keypoints display**. The `/analysis` page selects an existing RGBD video or complete RGBD photo folder through the shared resource list, initially Photo. It respects browser-local hiding and references, excludes invalid resources, and remembers each input type's selection while switching. Disabled gray select boxes show matched masks and keypoint JSON names, without full paths. Matching selects the newest masks group and its paired JSON, or the newest source-matching JSON when no masks exist. Missing paired resources remain explicitly unmatched. Refresh, loading, empty and connection-error states use the existing resource API and event subscription. Selecting a source performs no upload, inference or analysis request.

**Analysis workflow** uses the same action-row placement for Photo and Video. **Analyze photo** starts four independent stages: Masks, Calibrated back point cloud, Surface contours, and Estimated spinal surface line. **Cancel analysis** stops the job; **Analyze video** remains disabled. Panels start collapsed, open on stage entry and retain manual folds within a stage. Completed results remain accessible after later rejection/cancellation. Masks displays compact, centred original-RGB and depth-aligned mask previews. The cloud offers a saved floor visible by default, back-only display, coefficients and download. Contours shows height/depth polylines, a selectable horizontal depth profile and torso-coordinate depth curves. The spinal stage shows a depth/curvature-supported path, optional candidate points, observed/interpolated counts, supported span and download. Rejected evidence is labelled explicitly and never replaced by a centre line. The frontend only draws backend results. New manifests use four-stage v2; old two-stage records are intentionally unsupported. Video selection/fusion and asymmetry analysis remain planned. Anatomical accuracy requires independent validation beyond synthetic and mocked tests.

## Implemented masks resource management

Resources includes a separate **Masks** view with folder upload, whole-group ZIP download, browser-local hiding/restoring and external folder references, and confirmed group deletion. Upload validates the complete index/frame layout and backend checksums before publishing a unique group. Deletion preserves the source video/photo and keypoint JSON. Masks remain separate from keypoint files and reuse the existing resource API and refresh lifecycle.

## 2. 使用流程

当前流程：设置服务与资源目录 → 录制/上传 RGBD MKV，或打开已有 JSON → 离线推理 → 三维关键点播放与质量查看 → 资源管理和导出。以下保留完整功能规划。

1. 连接 3D-PDSE 服务，查看可用设备、输入类型和分析能力。
2. 选择 RGB 或 RGBD 路径，打开实时相机，或提交离线图像、视频及 RGBD 记录。
3. 检查画面、设备状态和必要的数据条件，选择分析功能后启动任务或会话。
4. 同步查看原始画面、二维关键点、三维骨架、姿态状态和相关指标。
5. 结束采集或分析，回放指定帧及时间区间，查看和导出结果。

初始范围以单人、单相机或单组 RGBD 数据为主，界面预留多人结果和扩展骨架的展示能力。

## 3. 输入与会话管理

- 展示后端连接状态、可用功能和不支持的能力，避免显示无法执行的操作。
- 选择 RGB、RGBD 输入方式，区分实时采集、离线图像和离线视频或记录。
- 展示可用相机及连接状态，提供打开、开始分析、停止分析和结束会话等操作。
- 对 RGBD 输入展示彩色与深度数据是否可用、是否匹配，以及标定信息是否满足分析要求。
- 提交离线任务后，展示进度、完成情况、取消操作和失败原因。
- 明确正在预览、正在采集、正在分析和正在回放等状态，防止混淆。

## 4. 同步画面与识别结果

### 4.1 画面展示

- 展示实时或离线彩色画面，并可叠加人体范围、关键点名称、关键点位置和骨架连线。
- 支持控制关键点、连线、标签和质量标记的显示。
- RGBD 场景可查看深度预览；深度预览与实际深度测量数据应有明确区分。
- 显示输入来源、画面时间及必要的帧信息，便于定位观察结果。

### 4.2 同步规则

- 根据后端提供的会话、帧标识与采集时间，将画面和对应关键点、骨架及指标关联展示。
- 叠加结果必须与当前画面对应；结果尚未到达时显示等待或无结果状态。
- 三维视图、指标面板和轨迹游标跟随当前选中的帧或时间位置更新。
- 当分析速度低于采集速度时，明确展示分析延迟或丢帧状态；历史结果不可冒充当前画面的结果。
- 暂停观察或离线定位时，应能冻结对应画面及分析结果；是否继续采集需有明确状态提示。
- 断线、停止或数据中断后，不应将遗留骨架显示为仍在实时更新。

## 5. 二维与三维骨架可视化

- 二维视图展示关键点和骨架与原图的对应关系，支持放大查看局部位置。
- 三维视图展示头颈、躯干、骨盆和四肢构成的人体骨架，支持旋转、缩放、平移及视角复位。
- 提供正面、侧面和背面等常用观察方向，显示坐标轴和空间方向。
- 标明三维结果的坐标系、单位和尺度状态，区分人体相对位置与相机或场景中的位置。
- 展示关键点名称、坐标及质量信息，可选择单个关键点或身体节段查看详情。
- 对缺失、低置信度、补全和模型推断的点或结构提供可辨认的显示样式与图例。
- 支持展示后端输出的扩展关节、骨盆方向、躯干轴线及脊柱参考线等结构，并可切换显示。
- 骨架定义、左右侧语义及连接关系以系统输出约定为准，不由界面自行猜测。

## 6. 姿态与运动分析展示

- 展示姿态或动作状态、关节角度、身体对齐指标和可用的弯曲程度指标。
- 每项指标展示名称、数值、单位和有效状态，并可查看定义、参考平面及适用条件。
- 对不可计算的指标显示具体原因，例如关键点缺失、姿势不满足要求或深度无效。
- 将相关身体节段与指标联动高亮，帮助理解测量对象。
- 支持查看关键点运动轨迹和指标随时间变化的曲线，并选择分析时间区间。
- 展示选定区间的有效数据比例、最大活动幅度等后端已提供的统计结果。
- 体表姿态、模型估计骨骼和经过验证的医学指标需有清晰名称与来源说明；界面不自行生成诊断或将研究指标改名为临床指标。

## 7. 回放、记录与导出

- 打开已完成任务或已保存会话，恢复画面、骨架、指标和时间轴之间的对应关系。
- 视频与 RGBD 记录支持播放、暂停、定位、逐帧查看和播放速度调整。
- 选择某帧或某段时间后，同步更新画面、三维视图、指标详情和曲线位置。
- 支持保存观察截图、导出后端提供的关键点、轨迹与指标结果，并保留任务和时间信息。
- 允许查看运行配置、模型版本、骨架定义和数据质量信息，便于比较与复现。
- 原始图像或深度记录的保存由会话设置和后端能力决定，前端明确展示是否正在记录、保存位置或可下载状态。

## 8. 状态反馈与异常处理

- 展示服务与设备连接、采集状态、任务进度及会话状态。
- 展示可用的采集帧率、分析帧率、结果延迟和有效检测情况，区分采集与推理性能。
- 明确提示无人、人体超出视野、遮挡、低质量结果和 RGBD 数据缺失等问题。
- 对服务不可达、相机断连、输入不支持和任务失败提供可理解的原因及可执行的恢复入口。
- 连接恢复或切换输入后，清理或隔离旧会话结果，避免不同会话混用。
- 对耗时操作提供进行中状态，并在后端支持时允许取消。

## 9. 与 3D-PDSE 的职责边界

| 功能 | 负责系统 |
| --- | --- |
| 设备采集、输入校验与标定信息处理 | 3D-PDSE |
| 关键点识别、姿态识别和骨骼估计 | 3D-PDSE |
| 轨迹、角度、弯曲指标及分析质量计算 | 3D-PDSE |
| 任务与会话分析结果、原始记录管理 | 3D-PDSE |
| 输入选择、任务操作和运行状态展示 | 3D-VisualPanel |
| 画面叠加、三维骨架、曲线和回放交互 | 3D-VisualPanel |

前端通过 3D-PDSE 提供的服务调用分析能力，可对接其 FastAPI 包装。双方约定任务、会话、帧、时间戳、坐标系、单位、骨架版本和错误状态；前端依据这些信息完成同步展示。

前端与识别系统在独立仓库维护，可分别运行和迭代。关键点推断、骨骼拟合和医学相关指标计算不在前端重复实现。

## 10. 功能验收要点

当前以资源目录读取、JSON 播放、RGBD 录制、上传与离线推理、文件管理和设置持久化验收。隐藏与路径引用必须仅影响当前浏览器，实际删除必须在确认后由后端完成；SDK、服务不可达、输入无深度、录制失败和推理失败需有明确反馈。其余完整规划按后续阶段验收。

- 可通过界面启动 RGB 与 RGBD 两类分析，并明确显示输入与运行状态。
- 实时或离线画面与关键点叠加对应同一帧，三维骨架和指标同步更新。
- 可查看关键点、骨架、扩展结构及其质量信息，并区分缺失与推断结果。
- 可回放记录、定位指定帧或时间区间，并查看对应轨迹与指标。
- 分析延迟、无检测结果和设备或服务中断均有明确反馈，旧结果不会被误认为当前结果。
- 可导出系统提供的分析结果，并保留必要的来源和时间信息。
