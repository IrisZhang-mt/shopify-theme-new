# JC 联名专题页 测试用例

页面：`/pages/juicy-couture-kids-x-moodytiger`（模板 `moodytiger-juicy-couture`；前提：JC 商品和系列已发布到 Online Store）
设备：PC（1440、1920、1024）、手机（375、390、430）

## A. 03 Four key pieces（lookbook-strip）

| # | 步骤 | 预期 |
|---|---|---|
| A1 | PC 打开页面 | 4 张图一行无缝拼接，人物跨图处画面连续，没有白缝 / 色差线；左右边距 49 |
| A2 | 手机打开页面 | 2 行 × 2 张，用的是 `-mb` 图片；每行两张无缝拼接；左右边距 16 |
| A3 | 看图片下方 | 细线紧贴图片底部，名称左对齐、→ 右对齐；PC 名称不换行，手机长名称可换两行 |
| A4 | 点击名称或 → | 打开对应商品的 Quick Shop 弹窗，可选尺码加购 |
| A4.1 | 4 个名称依次点开 | 颜色分别选中 Shimmer White / Shimmer Wine Red / Begonia Pink / Shimmer Deep Grey；尺码都未选中，加购按钮显示「选择尺码」不可点 |
| A4.2 | 某个 block 清空 SKU | Quick Shop 回到商品默认颜色 |
| A5 | 点击图片 | 无反应（图片不可点） |
| A6 | PC 鼠标悬停名称 | 名称和箭头变浅 |
| A7 | 某个 block 没选商品 | 名称不可点击，不报错 |
| A8 | 宽屏 1920 | 内容最大宽 1440 居中 |

## B. 04 The Pieces（multicolumn · 专题卖点）

| # | 步骤 | 预期 |
|---|---|---|
| B1 | PC 打开 | 标题图片居中；4 列，2:3 竖图；编号 01–04 粉色大字；标题两行换行与设计稿一致（如 "Soft from the / First Wear"） |
| B2 | 手机打开 | 2 列 × 2 行；字号、间距与 375 设计稿一致，屏宽变大时等比放大 |
| B3 | 只上传 PC 标题图 | 手机也显示 PC 标题图（反之亦然） |
| B4 | 回归：首页 / swarovski / black_friday 页的 multicolumn | 样式与改动前完全一致 |

## C. 06 Shop the Collection（featured-collection · 边框卡片）

| # | 步骤 | 预期 |
|---|---|---|
| C1 | PC 展示 8 个、4 列 | 4 列 × 2 行；卡片 #f8f4ee 底 + 酒红 1px 边框；无价格；标题后有 → |
| C2 | PC 展示 6 个、3 列 | 3 列 × 2 行 |
| C3 | 手机 | 2 列；同一行卡片等高；单行标题那张的色卡紧跟标题，多出的高度在卡片底部（同设计稿） |
| C4 | PC 悬停卡片 | 图片底部滑出半透明 QUICK SHOP；其他卡片轻微变淡 |
| C5 | 点击 QUICK SHOP | 打开 Quick Shop 弹窗，不跳转 |
| C6 | 点击图片 / 标题 | 进入 PDP，默认颜色 |
| C7 | 悬停色卡 | 卡片图片切换为该颜色 |
| C8 | 点击色卡 | 进入 PDP，URL 带 `?variant=`，PDP 选中该颜色 |
| C9 | 系列商品数 > 展示数 | 底部显示 Shop More，点击进入系列页 |
| C10 | 系列商品数 ≤ 展示数（如系列 8 个、展示 8 个） | 不显示 Shop More |
| C11 | 手机 | 卡片上没有黑色 QUICK SHOP 按钮 |
| C12 | 回归：其他页面的 featured-collection（如 swarovski、文章页底部） | 样式与改动前完全一致 |

## D. GA4（浏览器控制台查看 `dataLayer`）

| # | 操作 | 预期事件 |
|---|---|---|
| D1 | 滚动到 03 模块 | `view_item_list`，item_list_name = 模块名称，items 为 4 个商品，只报一次 |
| D2 | 03 点击名称 | `select_item`（button_name `QUICK SHOP`）→ 弹窗打开后 `view_item` |
| D3 | 03 弹窗内加购 | `add_to_cart`，item_list 与 D1 一致 |
| D4 | 滚动到 06 模块 | `view_item_list`，item_list_id = 系列 handle，item_list_name = Heading |
| D5 | 06 点击卡片图片 / 标题 | `select_item`（button_name `Product Card`） |
| D6 | 06 点击 QUICK SHOP | `select_item`（button_name `QUICK SHOP`），不额外触发 Product Card |
| D7 | 06 点击 Shop More | `select_content`，module_name = Heading，button_name = `Shop More`，然后跳转 |
| D8 | 所有事件 | 每个事件前都有一条 `{ event_parameters: null }` |
