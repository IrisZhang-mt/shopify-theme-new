# JC 联名专题页 开发说明

- 页面：`/pages/juicy-couture-kids-x-moodytiger`（后台已建，模板后缀 `moodytiger-juicy-couture`）
- 设计稿：Figma `OxEca5VxqgMelafMk20ywl`，画布「2026.12.10 JC联名专题页」
  - PC 1440：`2635:6508`；手机 375：`2543:1163`；四件图切图：`2680:92`
- 分支：`dev/jc`；本期无后端开发

## 1. 页面结构与实现方式

| # | 模块 | 实现 | 是否开发 |
|---|---|---|---|
| 01 | Hero | `full-image`（运营上传 PC/手机图） | 否 |
| — | 联名滚动条 | `full-image` | 否 |
| 02 | Story | `full-image` | 否 |
| 03 | Four key pieces | **新组件 `lookbook-strip`** | 是 |
| 04 | The Pieces | **扩展 `multicolumn`**：标题图片 + 「专题卖点」样式 | 是 |
| 05 | About Juicy Couture | `full-image` | 否 |
| 06 | Shop the Collection | **扩展 `featured-collection`**：标题图片 + 「边框卡片」样式 | 是 |

页头、页脚用全站现有的 header / footer。

## 2. 改动文件

| 文件 | 类型 | 说明 |
|---|---|---|
| `sections/lookbook-strip.liquid` | 新建 | 四件图条组件 |
| `assets/lookbook-strip.css` | 新建 | 同上样式 |
| `assets/lookbook-strip.js` | 新建 | GA4 曝光（view_item_list） |
| `sections/multicolumn.liquid` | 修改 | 新增标题图片 4 项设置 + 「样式」选项 |
| `assets/multicolumn.css` | 修改 | 标题图片样式 + `mt-cols--feature` 样式 |
| `sections/featured-collection.liquid` | 修改 | 新增标题图片 4 项设置 + 「卡片样式」选项；边框卡片下的 Shop More 按钮 |
| `assets/featured-collection.css` | 修改 | 标题图片样式 + `mt-fc--framed` 样式 |
| `assets/featured-collection.js` | 修改 | Shop More 按钮 GA4（select_content） |
| `templates/page.moodytiger-juicy-couture.json` | 新建 | 页面模板，已配好全部图片、商品、系列（图片已上传到 Files，文件名 `jc-*`） |

`snippets/product-card.liquid` **未改动**：边框卡片的外观只写在 `featured-collection.css`，并且只对开启了「边框卡片」的 section 生效。

## 3. 组件说明

### 3.1 lookbook-strip（03 Four key pieces）

- 每个 block = 一个商品：PC 图、手机图、商品、SKU（指定颜色）、名称（留空用商品标题）。
- SKU：填该颜色任一尺码的 SKU（同一商品可在多个 block 里配不同颜色）。Quick Shop 打开时选中这个颜色、**不选尺码**；GA4 的 item_id/item_variant 取该颜色第一个有货变体。留空或匹配不到 → 用默认颜色（同产品卡片规则）。
- 图片之间**无缝拼接**（0 间距），人物可以跨到相邻图片里。图片规格：671×1120 透明 PNG（设计稿 `2680:92` 已切好，PC 4 张 + 手机 4 张 `-mb`）。
- 图片下方：细线 + 名称 + →；**点击名称或箭头打开 Quick Shop**。图片本身不可点。
- 布局：PC 一行 4 个，左右边距 49px，文字列 313 宽、间距 30（与图片条错开，按设计稿对齐）；手机 2 列，左右边距 16（按 375 设计稿等比缩放）。
- 设置：模块名称（不显示，用作 GA4 列表名）、PC/手机上下边距（默认值按设计稿）。

### 3.2 multicolumn「专题卖点」样式（04 The Pieces）

- 新设置：标题图片（PC/手机）、标题图片宽度（PC/手机，占屏幕宽度 %）、样式（默认 / 专题卖点）。
- 专题卖点：标题居中；2:3 竖图；编号 #be709d 大字；标题、正文字号和行宽按设计稿（PC 标题行宽 200、正文 292，决定换行位置）。
- 其他页面（首页、swarovski、black_friday）使用的 multicolumn 默认是「默认」样式，**不受影响**。

### 3.3 featured-collection「边框卡片」样式（06 Shop the Collection）

- 新设置：标题图片（PC/手机）+ 宽度、卡片样式（默认 / 边框卡片）。边框卡片只在 Grid 布局生效。
- 展示数量用原有的「Products shown」：
  - 6 个：「Grid columns on desktop」设 3 → PC 3 列 × 2 行，手机 2 列 × 3 行
  - 8 个：设 4 → PC 4 列 × 2 行，手机 2 列 × 4 行
- 卡片：#f8f4ee 底、1px #9b455f 边框、不显示价格、标题后加 →、色卡不显示选中圈。
- 交互（沿用 product-card 现有能力）：
  - PC 鼠标悬停：图片底部出现半透明 QUICK SHOP，点击打开 Quick Shop
  - 点击图片 / 标题：进入 PDP
  - 点击色卡：带上该颜色进入 PDP（`?variant=`）
- 按钮：原有的 Button label / Button link，在边框卡片下移到商品下方居中；**系列商品数 ≤ 展示数量时不显示**。

## 4. 运营配置步骤

> 开发主题 169860890870 上的模板已配置完成（见下方清单），上线时需要在线上主题的同名模板里同样配置一遍（push 脚本不推 templates）。**JC 商品和系列上线前要发布到 Online Store 渠道**，否则 03 的商品名和 06 的商品卡不显示。

1. 页面已存在：handle `juicy-couture-kids-x-moodytiger`，模板后缀 `moodytiger-juicy-couture`（线上主题当前该模板只有 1 个 full-image）。
2. 编辑器中：
   - Hero / 联名滚动条 / Story / About：上传 PC、手机图片（Hero 已勾选首屏加载）。
   - 03 Four key pieces：4 个 block 依次上传 `jc-look-01~04.png`（PC）和 `jc-look-01~04-mb.png`（手机），选择商品。
   - 04 The Pieces：上传标题图片和 4 张卖点图；文案已预填。
   - 06 Shop the Collection：选择 JC 系列，上传标题图片，确认展示数量与列数。
3. 标题图片宽度默认值按设计稿：The Pieces PC 26% / 手机 47%；Shop the Collection PC 43% / 手机 62%。

## 5. GA4

| 模块 | 事件 | 说明 |
|---|---|---|
| 03 Four key pieces | `view_item_list` | 进入视口 ≥50% 时批量上报；list id/name = 模块名称 |
| 03 Four key pieces | `select_item`(button_name `QUICK SHOP`) / `view_item` / `add_to_cart` | 由 quick-shop.js 上报（与 Featured KOL 相同） |
| 06 Shop the Collection | `view_item_list` / `select_item` / Quick Shop 相关 | featured-collection 原有埋点，list id = 系列 handle，name = Heading |
| 06 Shop More 按钮 | `select_content` | `module_name` = Heading，`button_name` = 按钮文字；新增，参照 Featured Blog 按钮类比 |

飞书 GA4 表待补行。

## 6. 已知事项 / 风险

- 手机端设计稿两个标题字号不一致（The Pieces 约 48px，Shop the Collection 约 38px）；标题是图片，以设计导出图片 + 宽度设置为准。
- 标题图片与下方内容的间距按设计稿文字框计算（PC 64 / 手机 24）；如果导出的标题图片裁切比文字框紧，实际间距会略大。
- 模块之间的上下间距：03 与 04 之间按设计稿合计 PC 96 / 手机 48 拆分；与 full-image 相邻的间距取决于运营上传的图片。
- 边框卡片在手机端不显示「QUICK SHOP」按钮（设计稿没有），手机端点卡片进 PDP。
