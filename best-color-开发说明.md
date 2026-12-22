# 商品默认展示近 30 天畅销色 — 开发说明

分支：`dev/best-color`　|　日期：2026-12-22　|　状态：开发完成，本地 9292（开发主题 169855647990）已用真实元字段验证；未提交

## 1. 需求

商品卡片、PDP、Quick Shop 默认展示该商品**近 30 天线上销量最高的颜色**：主图、选中的色卡、价格、折扣、GA4 都指向这个颜色。

| # | 需求 | 结论 |
|---|---|---|
| 1 | 数据来源 | 商品元字段 `custom.default_color`（PDP 原本就在读），只用这一个字段，不另加"人工指定"字段 |
| 2 | 谁来计算 | 后端排期紧张，由我们自己写脚本计算并写入（见第 4 节） |
| 3 | 口径 | 近 30 天销量最高，不分市场。渠道：Online Store + Shop App + Facebook & Instagram + Meta AI（不含 POS、草稿单、换货单、抽奖奖品单）。排除已取消、测试、总金额为 0 的订单；0 元订单行（含赠品、折扣后 0 元）不算；件数扣除退款 |
| 4 | 商品范围 | 上架 + 发布到 Online Store + 有多个颜色（2026-12-22 为 400 个；只给门店 POS 用的商品不处理） |
| 5 | 30 天内没有销量 | 清空元字段，按现有逻辑展示 |
| 6 | 畅销色全部售罄 | 按现有逻辑：主图颜色 → 第一个有货的颜色 |
| 7 | PDP | URL 带 `?variant=` 时显示指定变体；不带时和卡片规则一致 |
| 8 | Quick Shop | 从卡片打开：显示卡片**当前选中的色卡**颜色（默认就是畅销色；用户悬停换过颜色就是换过的那个）。其他入口没带变体时和卡片规则一致。都不预选尺码 |
| 9 | GA4 | 上报的数据必须和展示一致；颜色变了导致口径变化可以接受 |
| 10 | A/B 开关 | 主题设置「Product → 默认展示近 30 天热销色」，默认开启，用于 A/B 测试 |

## 2. 实现方案

**规则只写在一处：`snippets/card-variant.liquid`**。卡片、PDP、Quick Shop 都调用它，不会各写一份、出现不一致。

默认颜色的优先级：
1. 开关开启，且 `custom.default_color` 对应的颜色有货 → 这个颜色（第一个有货的尺码）；卡片换成这个颜色的变体图
2. 商品主图对应的颜色（有货）
3. 第一个有货的变体（及其颜色的图）
4. 都没货：主图对应的变体，再不行就第一个变体

原有调用方（featured-kol、kol-video、lookbook-strip、article-shop、pdp-similar-styles、pdp-complete-look-card）不用改，自动生效。

**Quick Shop 打开哪个颜色**：卡片的 `data-quick-url` 改成默认颜色变体的链接；`quick-shop.js` 打开时，如果卡片上有选中的色卡（`.mt-card__swatch.is-active[data-swatch-href]`），就改用这个色卡的链接。

**GA4（quick-shop.js）**：
- 卡片颜色没变（没悬停、或悬停后又回到默认颜色）：和原来完全一样，点击时立刻上报 `select_item`，面板打开后上报 `view_item`，数据都取卡片上的 `data-item-*`
- 悬停换了颜色：卡片上的 `data-item-*` 描述的是默认颜色，已经不准确，所以**等面板加载完**再上报 `select_item` 和 `view_item`，数据取面板实际显示的变体（`qsCurrentItem()`：该颜色第一个有货的尺码）
- 卡片曝光 `view_item_list` 仍然是默认颜色（悬停不改变曝光数据，和原来一样）
- 已在飞书 GA4 表 sheet3 的 No.38/39（集合页 Quick Shop）、No.55/56（搜索页 Quick Shop）的 O 列备注里写明以上变化（2026-12-22）

**「See details」链接**：带上 Quick Shop 当前显示的颜色（`?variant=`）。在 Quick Shop 里切换颜色时链接跟着变，避免进 PDP 后又跳回畅销色。PDP 收到 `?variant=` 但没有 `size=selected` 时不会预选尺码（原有规则）。

## 3. 后台配置（US 店已建好，2026-12-22）

| 对象 | 标识 | 说明 |
|---|---|---|
| 商品元字段定义 | `custom.default_color`「默认颜色（畅销色）」<br>`gid://shopify/MetafieldDefinition/575430983926` | 单行文本，已固定显示在商品编辑页。值必须和商品的颜色选项**完全一致**（区分大小写） |
| 主题设置 | `settings.card_best_color`「默认展示近 30 天热销色」 | 在 Product 分组，默认开启。关闭后卡片、PDP、Quick Shop 都忽略元字段，回到原有规则 |
| 应用权限 | claude-metaobjects 新增 `read_orders` | 2026-12-22 在 Dev Dashboard 发布新版本、US 店已批准。受保护客户数据是"默认包含"，不需要申请 |

**A/B 测试**：两个主题一个开、一个关。开关保存在各主题自己的 `settings_data.json` 里，`push-theme.ps1` 不推这个文件，所以要在**每个主题的编辑器里**分别设置。

## 4. 数据同步脚本

位置：`D:\work\default-color-sync\`（在仓库外，还没纳入 git）

```
node sync.mjs            # 空跑：只算，输出结果表到 logs/
node sync.mjs --write    # 计算后写入：只写有变化的商品；30 天没有销量的商品删除元字段
```

- 环境变量：`SHOPIFY_ADMIN_STORE=moody-tiger-athletics.myshopify.com`、`SHOPIFY_CLIENT_ID`、`SHOPIFY_CLIENT_SECRET`（claude-metaobjects）
- 并列第一时：保留当前值；没有当前值就取后台颜色顺序靠前的
- 渠道按 `order.app.name` 判断；0 元订单行判断：行原价 − 分摊到这一行的折扣 ≤ 0；件数用 `currentQuantity`（已扣退款）
- 每次运行都在 `logs/` 留一份结果表（各颜色件数、畅销色、动作），方便追查
- 订单量（30 天约 2500 单）用普通分页就够了，没有用批量查询

**首次写入（2026-12-22 16:01）**：400 个商品，361 个写入，39 个 30 天没有销量（留空），0 个错误。写完后再空跑一次，400 个全部"不变"，确认已写入。

**运行频率**：本期需求只抓取一次（2026-12-22），不定时运行。数据会随时间过时，以后需要刷新时手动运行 `node sync.mjs --write`；如果要改成每天自动跑，可以把脚本挂到 GitHub Actions（新建私有仓库，应用凭证存在 Secrets 里）。

## 5. 改动文件

| 文件 | 改动 |
|---|---|
| `snippets/card-variant.liquid` | 新增第一优先级：开关开启 + `default_color` 有货；命中时换成该颜色的变体图 |
| `sections/main-product.liquid` | 原来那段"只读元字段"的逻辑换成：没有 `?variant=` 时调用 card-variant |
| `sections/quick-shop.liquid` | 没有 `?variant=` 时调用 card-variant；颜色名、色卡选中状态、非尺码选项的选中状态改用算出的 `current`（原来用 Shopify 的 `selected_value`，它只认 URL 里的变体）；「See details」链接带上颜色 |
| `snippets/product-card.liquid` | `data-quick-url` 改成默认颜色变体的链接 |
| `assets/quick-shop.js` | 打开时用当前选中色卡的颜色；换了颜色时等面板加载完再上报 GA4；「See details」链接跟着当前颜色变 |
| `config/settings_schema.json` | Product 分组新增开关 `card_best_color`（默认开） |

没有新建主题文件，没有改 locale。

## 6. 上线注意

- **线上 PDP 已经生效**：线上主题的 PDP 原本就在读 `default_color`，所以 16:01 写入数据后，线上约 100 个商品的 PDP 默认颜色已经变成畅销色；线上卡片和 Quick Shop 要等这次代码上线才会变。上线前这段时间卡片和 PDP 的默认颜色会不一致
- 线上旧版 PDP 在畅销色全部售罄时会选中售罄的颜色；新代码会回退到原有规则
- 新代码上线后，即使没有元字段，PDP 的默认颜色也从"第一个有货的变体"改成"主图颜色"（和卡片一致）。大多数商品这两者相同
- 上线后两个 A/B 主题要分别在编辑器里确认开关状态

## 7. 风险 / 已知限制

- 悬停换颜色后点 Quick Shop，如果面板请求失败，会直接跳转到 PDP，这一次不上报 `select_item`（很少见）
- 颜色改名后，旧的元字段值匹配不上任何颜色，会按原有规则展示；下次同步脚本运行时会改成新名字
- 手机没有悬停，Quick Shop 总是打开默认颜色；点色卡会直接跳转 PDP（原有行为）
