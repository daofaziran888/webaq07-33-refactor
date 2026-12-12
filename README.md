# 试卷审校编辑台

编辑试卷题目，标注审校意见与修改痕迹，保存后可按版本对比审校过程。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── src/views/WorkbenchView.vue|tsx  全部模块共享工作台
│   ├── src/views/PrintProofs.vue   印制校样入口（校样口径渲染、准印/退回、签发）
│   ├── src/public/visible-text.ts  两入口共用的公开渲染清洗（bulletin/proof 两口径）
│   ├── src/bulletin/          现场简报台：简报存储、引文、更正/勘误/替换与回查
│   ├── desk.html              现场简报独立入口（挂载 src/bulletin/desk-main.ts）
│   ├── src/domain/           每个模块独立数据计算与状态逻辑
│   ├── src/api/local-service.ts   本地数据服务：列表、筛选、动作流转、导出
│   ├── src/data/             模块元数据 / 示例数据 / localStorage 持久化
│   └── vite.config.ts        dev server 配置（open: false，无 /api 代理；多页入口）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建：

```bash
cd frontend
npm run build
```

## 业务模块

| 模块 | 目录 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 题目编辑 | `question` | 题目编辑 | 题目标题、题目正文、试卷编号 |
| 选项编排 | `option` | 选项编排 | 题目编号、选项编号、选项内容 |
| 答案设置 | `answer` | 答案设置 | 题目编号、正确答案、评分规则 |
| 审校意见 | `correction` | 审校意见 | 题目编号、意见类型、意见内容 |
| 知识点标注 | `knowledge` | 知识点标注 | 题目编号、知识点名称、认知层次 |
| 难度等级 | `difficulty` | 难度等级 | 题目编号、预估难度、区分度指标 |
| 试卷组合 | `paper` | 试卷组合 | 试卷编号、组卷方案、总分值 |
| 修改痕迹 | `trace` | 修改痕迹 | 题目编号、修改前文本、修改后文本 |
| 题目来源 | `origin` | 题目来源 | 题目编号、来源年份、原始出处 |
| 复核记录 | `review` | 复核记录 | 题目编号、复核结论、复核日期 |
| 题型分类 | `type` | 题型分类 | 分类名称、答题方式、计分规则 |
| 版面排布 | `layout` | 版面排布 | 试卷编号、题目顺序、页面对应 |
| 密封信息 | `seal` | 密封信息 | 试卷编号、密级标签、启用时间 |
| 印制登记 | `print` | 印制登记 | 试卷编号、印刷数量、领用单位 |
| 回收记录 | `recall` | 回收记录 | 试卷编号、回收数量、销毁日期 |
| 审校交接 | `handover` | 审校交接 | 试卷编号、交出审校员、接手审校员 |
| 统计报表 | `report` | 统计报表 | 试卷编号、审校通过率、平均难度 |
| 质量稽核 | `audit` | 质量稽核 | 试卷编号、稽核结论、稽核日期 |

## 约定

- 所有模块共享 `frontend/src/views/WorkbenchView.vue|tsx`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标集中在 `frontend/src/data/modules.ts`；示例数据在
  `frontend/src/data/seed.ts`。
- 状态流转由 `local-service.ts` 统一落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `exam-proof-desk:entries` 这一项，或调用 `resetModule(模块)`。

## 现场简报与公开渲染口径

两个公开入口共用 `frontend/src/public/visible-text.ts` 这一套清洗渲染，只按入口切换标签口径：

| 入口 | 页面 | 允许的标签 | 同一份带选项列表的文本 |
| --- | --- | --- | --- |
| 现场简报 | `desk.html`（`src/bulletin/desk-main.ts` + `BulletinDesk.vue`） | `P` / `BR` / `EM` / `STRONG` | 保留段落与强调；`OL/UL/LI` 不保留列表结构，条目按既有行为展开为可见文句 |
| 印制校样 | 工作台「印制校样」（`src/views/PrintProofs.vue`、`src/proof/content.ts`、下载考生校样） | 简报口径 + `OL` / `UL` / `LI` | 题目选项仍以列表列出 |

两条口径都是既有行为，互不替换。渲染时只重建白名单元素与文本节点，**不复制任何属性**（`style`、`class`、`data-*`、`title` 等装饰属性不进入公开 DOM）；内部备注是校样的独立字段，只留在工作台与本地数据层，不会被任一公开渲染带出。旧的根目录 `bulletin.js` 保留为 `renderBulletin(article, text)` 兼容包装，内部同样转到共享实现。

### 简报引用、退回与更正闭环

- 校样数据仍在 `exam-proof-desk:print-proof-v1`；简报数据在 `exam-proof-desk:bulletins-v1`。首次打开简报台会把旧键 `field-bulletin` 的单条草稿迁移成一份待发布简报，并继续回写该旧键。
- 在简报台「引用已准印考生稿」选择校样（或在校样行点「引用到现场简报」跨入口带意图跳转），会留下引文记录：来源校样 id、试卷号/题号、引用当时的原始正文快照、按简报口径渲染的原引文文字、引用时间与当时状态。正文粘贴同一份文字时，系统也会按公开可见文字自动识别来源。
- 校样在「印制校样」被办理为「退回」后，简报引文按实时来源状态标记失效并持续提示；原引文与来源坐标始终保留可查。
  - **待发布简报**：发布守卫会拦截仍有未更正失效引文的文稿；编辑必须在引文卡片上「从原引文办理更正」，更正文句经文本节点区间替换实际写回正文（找不到原句时追加更正段落）。重开文稿后，失效提示与更正结果都仍在；更正完成后点「发布简报（首次发布）」按首次发布办理，不产生勘误或替换记录。
  - **已出具简报**：可二选一办理——①「给读者补指向原引文的勘误」，读者预览出现勘误区，保留原引文与来源坐标；②「重新发布经确认的替代简报」，新简报直接发布并反向链接旧版，旧版标记为「已被替换」并向读者展示替代版入口。
- 页底「原引文回查」按试卷号/题号汇总全部引文的办理结论：引用有效、草稿已更正·待首次发布、草稿更正后首次发布、已补勘误、已整份替换、失效待办理；后来者据此区分领取的是勘误还是整份替换。

## 印制校样与构建交付

在「印制校样」登记试卷号、题号、正文和用途。校样预览保留段落、强调和列表，按题准印或退回。选择签发试卷后，下载的考生校样只包含该卷用途为考生且已准印的题目，内部备注保留在本地工作台。

维护人员在 `frontend` 目录执行 `INTERNAL_DEBUG=1 npm run build`，然后执行 `npm run publish-proof -- EDITION-01` 生成一次印次交付。部署只使用 `proof-releases/EDITION-01/public`。同一印次的 `private` 保存构建调试资料和签发回执，应留在维护端。已签发印次目录不会被同名指令覆盖。维护人员可以执行 `npm run locate-proof -- proof-releases/EDITION-01 assets/<脚本名>.js <行号> <列号>`，按签发回执核对脚本和调试资料并定位源码。
