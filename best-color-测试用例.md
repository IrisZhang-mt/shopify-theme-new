# 商品默认展示近 30 天畅销色 — 测试用例

环境：US 店开发主题 169855647990（本地 9292）；开关关闭的用例在 dev-tmp 主题 170164060406（本地 9393）上测　|　分支 `dev/best-color`
「本地已验证」= 2026-12-22 用 curl / 无头 Chrome 实测通过；「待测」= 还需要人工操作确认。

测试商品（2026-12-22 的数据）：
- `girls-t-shirt-lightweight-sports`：主图颜色 Cactus Flower，**畅销色 Cosmic Sky**（主要测试用）
- `kids-beanie`：畅销色 Sky Blue 已全部售罄，主图颜色 Barbados Cherry
- `waverider-hooded-surf-ponchos-4111`：30 天没有销量（元字段为空）
- `kids-long-sleeve-summer-shirt-fairy`：主图颜色 = 畅销色 = Gomera Spectrum（对照：不应该有变化）
- `sports-brief-2027-70235902-0`：线上唯一配了 Similar Styles 的商品

## A. 商品卡片（开关开启）

| # | 步骤 | 预期 | 状态 |
|---|---|---|---|
| A1 | 搜索页找到 Lightweight Sports Tee 的卡片 | 主图是 `CosmicSky3.jpg`；Cosmic Sky 色卡被选中；色卡顺序不变 | 本地已验证（PC、手机） |
| A2 | 看 A1 卡片的价格 | 价格、划线价、折扣是 Cosmic Sky 的 | 本地已验证（$27） |
| A3 | 看 A1 卡片的 GA4 数据 | `item_variant` 为 `Cosmic Sky_6 (120)`，SKU 222101010619120 | 本地已验证（与 `.js` 原始数据一致） |
| A4 | Fairy 的卡片 | 和改动前一样，Gomera Spectrum | 本地已验证 |
| A5 | 首页、`/collections/all`（第 1、2 页）、`/collections/best-sellers`、搜索页、两个 PDP 的推荐区，所有卡片 | 畅销色有货的商品，卡片默认颜色都是畅销色 | 本地已验证（自动核对 124 张卡片，0 个不一致） |
| A6 | `kids-beanie`（畅销色全部售罄） | 按原有规则：Barbados Cherry（主图颜色） | 本地已验证（PDP、Quick Shop） |
| A7 | 30 天没有销量的商品 | 和改动前一样，主图颜色 | 本地已验证（PDP、Quick Shop） |

## B. PDP

| # | 步骤 | 预期 | 状态 |
|---|---|---|---|
| B1 | 打开 `/products/girls-t-shirt-lightweight-sports`（不带参数，和从卡片点击进入的 URL 一样） | 默认选中 Cosmic Sky；尺码不预选 | 本地已验证 |
| B2 | 带 `?variant=<其他颜色的变体>` 打开 | 显示指定的颜色 | 本地已验证 |
| B3 | 点卡片上的其他色卡进入 PDP | 显示点击的那个颜色 | 待测（原有行为，跳转带 `?variant=`） |

## C. Quick Shop

| # | 步骤 | 预期 | 状态 |
|---|---|---|---|
| C1 | PC：卡片直接点 Quick Shop | 打开 Cosmic Sky；尺码不预选；「See details」带 Cosmic Sky 的 `?variant=` | 本地已验证 |
| C2 | C1 的 dataLayer | `select_item` 在点击时上报，`view_item` 在打开后上报，都是 222101010619120 / 27 / 折扣 7 | 本地已验证 |
| C3 | PC：先悬停 Cactus Flower 色卡，再点 Quick Shop | 打开 Cactus Flower | 本地已验证 |
| C4 | C3 的 dataLayer | `select_item` 和 `view_item` 都在打开后上报，都是 Cactus Flower：222101010120120 / 27 / 折扣 7 | 本地已验证（与 `.js` 原始数据一致） |
| C5 | Quick Shop 里切换颜色 | 「See details」链接跟着变 | 本地已验证 |
| C6 | 从 C3 点「See details」进 PDP | PDP 显示 Cactus Flower，尺码不预选 | 本地已验证 |
| C7 | PDP 的 Complete the Look 卡片打开 Quick Shop | 和卡片颜色一致；上报方式和改动前一样 | 本地已验证（Lightweight Sports Tee 页面，Midnight） |
| C8 | PDP 的 Similar Styles 卡片打开 Quick Shop | 和卡片颜色一致 | 本地已验证（`sports-brief-2027-70235902-0`，Ice Water） |
| C9 | 手机：点 Quick Shop | 打开卡片默认颜色（Cosmic Sky），dataLayer 同 C2 | 本地已验证（390px 宽度、触摸模拟） |

## D. 开关（主题设置 → Product → 默认展示近 30 天热销色）

| # | 步骤 | 预期 | 状态 |
|---|---|---|---|
| D1 | 开关开启（默认） | 卡片、PDP、Quick Shop 都显示 Cosmic Sky | 本地已验证 |
| D2 | 开关关闭 | 卡片、PDP、Quick Shop 都显示 Cactus Flower（主图颜色），GA4 是 Cactus Flower 的 SKU | 本地已验证（临时把默认值改成 false 测的，已改回） |
| D3 | 在主题编辑器里关闭开关并保存 | 同 D2 | 待测 |

## E. 数据脚本（`D:\work\default-color-sync\sync.mjs`）

| # | 步骤 | 预期 | 状态 |
|---|---|---|---|
| E1 | 空跑 | 只输出结果表，不写数据 | 已验证 |
| E2 | `--write` | 只写有变化的商品，0 个错误 | 已验证（361 个写入） |
| E3 | 写入后再空跑 | 全部"不变" | 已验证（400 个不变） |
| E4 | 抽查结果表里的几个商品 | 畅销色和各颜色件数符合预期 | 待运营抽查 |
