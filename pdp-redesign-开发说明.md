# PDP 改版开发说明：Quick Shop 不预选尺码 + Complete the Look + Similar Styles

> 版本：v1.4（2026-12-02）
> 状态：需求已确认，开发中。第十三节待确认项已全部关闭
> v1.4 变更（12-02 晚）：Similar Styles 到商品描述的间距按设计稿（PC 32px / 移动端 24px，4.3）；利益点（Free shipping / 30-day returns）只显示图标 + 标题、并排，去掉副文案和「+」展开（第五节）
> v1.3 变更（12-02 晚）：Complete the Look 点击商品图 / 商品名也打开 Quick Shop，不再跳转详情页（3.3、7.1、B-05）；Similar Styles PC 端增加左右箭头（4.3、C-12）
> v1.2 变更：补入后端 12-02 对联调问题清单的回复（第八节、13.3）：41001 已恢复、最多返回 6 件、全无货商品不返回、bf 周五（12-04）上午部署
> v1.1 变更：PDP 主商品不预选尺码（`dev/pdp_size`，已开发）并入本次一起上线、一起测试（新增 2.3、10.2 P15–P18、11 节 M 组）；第十二节已确认；后端 dev 环境可联调（8、10.1）；设计稿不再更新；新增待确认 13.6
> 用途：开发实现的依据；后续**测试用例**、Chrome 插件自动化测试、测试报告都以本文的「验收标准」（第十一节，AC 编号）为准
> 决策来源：Iris 与运营 / 产品在 2026-11-26 ～ 12-01 期间逐条确认（见第十四节）。**本文与原始需求文档或设计稿冲突时，以本文为准**

---

## 一、范围总览

本次是 3 个需求合并的大需求，另外**一起上线、一起测试**已开发完的「PDP 主商品不预选尺码」（A2）：

| 编号 | 需求 | 一句话说明 | 影响范围 |
|---|---|---|---|
| **A** | Quick Shop 不预选尺码 | 全站 Quick Shop 弹窗打开时**不再默认选中尺码** | **全站**所有能打开 Quick Shop 的入口（见 2.1） |
| **A2** | PDP 主商品不预选尺码 | 商品详情页主购买区进入时不选中尺码，顾客自己点选（**已在 `dev/pdp_size` 开发完成，未上线**） | 所有商品详情页主购买区、购物车商品链接（见 2.3） |
| **B** | Complete the Look（搭配购） | 替换 PDP 现有「Pairs well with」模块；数据来自后端推荐接口，卡片「+」打开 Quick Shop 加购 | 所有商品详情页 |
| **C** | Similar Styles（缺货替代款） | 主商品有断码，且运营配置了替代款时，在 Add to Cart 下方展示替代款 | 所有商品详情页 |

**原始资料**（只作参考，冲突时以本文为准）：

| 资料 | 位置 | 说明 |
|---|---|---|
| PDP 主商品不预选尺码需求（飞书） | `docx/E6TIdjbABoW5PJxY7uHclGxcnLe` | A2 的完整规则；其中「快速加购弹窗、搭配推荐卡片本次不改」已被本文需求 A、B 取代 |
| 搭配购设计稿 | Figma `OxEca5VxqgMelafMk20ywl`，页面「2026.11.18 详情页产品搭配购」（1513:296） | **设计稿不再更新**（12-02 确认），以 11-26 拉取的版本为最终版；稿上残留的 bag 一律按 cart 实现；**其中的 Quick Shop 弹窗样式（D2/D3/M2/M3，左侧缩略图列）本期不做** |
| 替代款设计稿 | 同上文件，页面「2026.11.25商品详情页尺码缺货替代款推荐模块」（1814:3912） | 卡片布局以设计稿为准；文案、显示条件以本文为准 |
| 搭配购需求文档（飞书） | `docx/UPArdQZ4eoYqrbxutUxcgam0nDb`、`docx/WhqEd2QBMoBdF0xoZxnc5spBndg` | **已过时**（含 Tab、勾选打包加购），只参考 GA4、选品逻辑 |
| 替代款需求文档（飞书） | `wiki/ZWMnwUBX4iSyz4kguf1ccOOUnqv` | 显示条件、文案已按第四节变更 |
| 后端接口 | 后端《Complete the Look 前端联调文档》2026-11-30 范围收敛版（`下载\Complete-the-Look-前端联调文档(1).md`）+ 仓库根 [Complete-the-Look-联调问题清单.md](Complete-the-Look-联调问题清单.md) | 以后端文档为准，问题清单里的待确认项除外 |

**全局文案规则**：本需求涉及「购物车」的文案一律用 **cart**，不用 bag（例如 View Cart，不是 View Bag）。

---

## 二、需求 A：Quick Shop 不预选尺码（全站）

### 2.1 影响入口

Quick Shop 弹窗是全站共用的（`snippets/quick-shop-modal.liquid` + `sections/quick-shop.liquid` + `assets/quick-shop.js`）。以下入口全部受影响：

| 入口 | 代码位置 | 出现的页面 |
|---|---|---|
| 商品卡 Quick Shop 按钮（两种卡片样式） | `snippets/product-card.liquid`（`.mt-card__qs` / `.mt-card__quick`） | 系列页、搜索结果、首页 Best Sellers、featured-collection 轮播、You May Also Like、购物车推荐等所有用 product-card 的地方 |
| Featured KOL 热区 | `sections/featured-kol.liquid` | 首页 / 活动页 |
| Blog 商品承接（轮播、文字链卡、配图热点） | `snippets/article-shop.liquid` | 博客文章页 |
| **新增** Complete the Look 卡片「+」 | 需求 B | PDP |
| **新增** Similar Styles 卡片 | 需求 C | PDP |

### 2.2 规则

| 项目 | 改版前 | 改版后 |
|---|---|---|
| 颜色 | 默认选中当前规格的颜色 | **不变** |
| 尺码（选项名为 `Size`） | 默认选中（`selected_or_first_available_variant` 的尺码） | **不选中任何尺码**，标题显示「Size:」后面为空 |
| 主按钮 | 「Add to Cart」 | 未选尺码时显示「**Select a Size**」，**不可点击**（禁用态）；选了有货尺码后变为「Add to Cart」，可点击；选了售罄尺码时为「Sold Out」禁用（现有逻辑） |
| 售罄尺码 | 划线置灰 | 不变 |
| 价格 | 当前规格价格 | 未选尺码时显示**当前颜色下第一个有货规格**的价格（含划线价）；选了尺码后显示所选规格的价格 |
| 图片 | 按颜色过滤 | 不变 |
| See Details 链接 | 进入商品页 | 不变 |
| 弹窗样式 | — | **不改版**（设计稿里的左侧缩略图列本期不做） |

**切换颜色时：**
- 未选尺码 → 切换颜色后仍然不选尺码。
- 已选尺码，且新颜色下这个尺码**有货** → 保留这个尺码。
- 已选尺码，但新颜色下这个尺码**售罄** → **保留尺码**，按钮「Sold Out」禁用（与 PDP 主商品 A2 一致）。
- 已选尺码，但新颜色下**没有这个尺码**（后台不存在这个规格） → 保留尺码，按钮「Unavailable」禁用（与 PDP 主商品现有逻辑一致）。
- 改版前的逻辑是自动跳到第一个有货尺码，**改版后不再自动跳**。

**不受影响的商品：**
- 没有 `Size` 选项的商品，比如礼品卡（选项是 Amount）、单规格商品：保持改版前的逻辑，规格默认选中。
- 只有 1 个尺码值的商品（如 One Size）：见 12.1，**也不选中，必须手动点选**（与 PDP 主商品 A2 一致）。

### 2.3 需求 A2：PDP 主商品不预选尺码（已开发，一起上线）

- 需求文档：飞书 `docx/E6TIdjbABoW5PJxY7uHclGxcnLe`（2026-10-13）。代码在分支 `dev/pdp_size`（提交 `248f576`，已合并过一次 main：`d210eca`），**未上线**，和本需求一起上线、一起测试。
- 本节只摘录测试需要的规则，细节以飞书文档为准；飞书文档第 5 节「快速加购弹窗、搭配推荐卡片本次不改」**已作废**（Quick Shop 由需求 A 改，搭配推荐由需求 B 替换）。

**进入 PDP 时的选中规则：**

| 从哪里进入 | 颜色 | 尺码 |
|---|---|---|
| 直接打开商品链接、导航菜单 | 默认颜色（设置了「默认颜色」用设置值，否则第一个有货颜色） | **不选中** |
| 商品卡图片 / 名称、推荐区 | 同上 | **不选中** |
| 商品卡小色块 | 点的那个颜色 | **不选中** |
| 站内搜索、搜索联想、站外广告 / 邮件 / 短信（带 `?variant=`） | 链接对应的颜色 | **不选中**（`?variant=` 只决定颜色） |
| 购物车（侧边 / 购物车页）点已加购商品 | 加购时的颜色 | **选中加购时的尺码**（链接带 `&size=selected`） |
| 在 PDP 选好颜色 + 尺码后刷新 / 分享链接 | 选过的颜色 | **选中选过的尺码**（地址栏回写 `?variant=…&size=selected`） |

**页面表现：**

| 场景 | 表现 |
|---|---|
| 未选尺码 | 标题「Size:」后面为空；所有尺码按钮未选中；价格为当前颜色的价格；**SKU 行隐藏**；Add to cart 按钮可点击 |
| 未选尺码点**主按钮** | 尺码区域高亮 + 尺码标题上方整行提示条「Select a size to continue.」；**不加购** |
| 未选尺码点**底部悬浮按钮** | 先滚动到尺码区域（屏幕放不下时回退到提示条），再出现同样的高亮和提示；**不加购** |
| 选好尺码 | 高亮和提示立即消失；SKU 行出现；地址栏回写 `?variant=…&size=selected` |
| 只有 1 个尺码的商品 | **也必须手动点选**（和其他商品规则一致） |
| 未选尺码切换颜色 | 只换颜色，不自动选尺码 |
| 已选尺码切到这个尺码售罄的颜色 | **保留尺码**，按钮显示「Sold out」 |
| 已选尺码 | 该尺码售罄的颜色色块加斜划线（保持原色，白线 + 深色细描边）；斜划线的色块 / 尺码可以点，点后按钮「Sold out」 |
| 某颜色所有尺码都售罄 | 该颜色色块**隐藏**；但整个商品全部售罄时**显示全部颜色**，按钮「Sold out」 |
| 没有 Color 选项、按图片分组的选项（礼品卡面额 Amount） | 像颜色一样默认选中，不显示提示条 |
| GA4 | `view_item` 维持现状；修正：设置了默认颜色时 `view_item` 的颜色与页面一致；`add_to_cart` 记录实际加购规格 |

**和需求 A（Quick Shop）的关系**：12-02 确认 Quick Shop 与 A2 规则统一——单尺码也要手动选、已选尺码切到售罄颜色保留尺码并显示 Sold Out（见 12.1、12.3）。

---

## 三、需求 B：Complete the Look（搭配购）

### 3.1 位置与开关

- **位置**：替换现有的「Pairs well with」（`.mt-pdp__pairs`），位置不变：右栏下半部分，在 Product Details 折叠面板之后（`sections/main-product.liquid` 的 `.mt-pdp__lower` 末尾）。
- **模块标题**：「**Complete the Look**」（L 大写）。
- **整体开关**：主题编辑器 → 商品页 section 设置「Show Pairs well with」，**保留这个开关**（标签改为 Show Complete the Look）。
- **单品隐藏**：商品元字段 `custom.hide_pairs = true` 时**不展示** Complete the Look，**也不发请求**。这个元字段沿用，原来控制「Pairs well with」，现在改为控制 Complete the Look。
- `templates/product.json` 里 `pairs_heading` 现在的值是「Pairs well with」，要改成「Complete the Look」。

### 3.2 数据获取

页面加载后（不阻塞首屏），前端**只请求一次**，后续不再重新请求。**主商品切换颜色或尺码都不会重新请求。**

接口契约以后端《Complete the Look 前端联调文档》（2026-11-30 范围收敛版，`下载\Complete-the-Look-前端联调文档(1).md`）为准：**接口只决定「推荐哪些商品」，卡片的图片、价格、可售状态全部由前端从 Shopify 读取**（按当前市场币种），不用接口里的价格。

```
1. 并行请求：
   a. 后端推荐接口  GET /apps/{proxy_subpath}/recs/complete-the-look?product_id={{ product.id }}
      （只传 product_id；shop 等由 App Proxy 自动追加；不传 country/currency/locale）
      （proxy_subpath 做成主题设置：开发联调 = station-dev，上线 = bf，不写死）
   b. /cart.js：拿购物车里已有商品的 product_id 列表

2. 后端接口成功的条件：1.5 秒内返回、HTTP 200、body.code === 0、data.styled_with 不为空
   → 去掉购物车里已有的商品（按 product_id 比较，同一商品的任意规格在车里都算）
   → 对剩下的商品，并行请求 Shopify 渲染卡片：
        /products/{handle}?variant={default_variant.id}&section_id=<卡片 section>
      （Shopify 按当前市场渲染图片、价格、划线价、可售；default_variant 为 null 时不带 variant）
   → 去掉在当前市场不可售 / 已下架 / 请求失败的商品
   → 按接口返回顺序取前 3 件

3. 后端接口失败（超时 1.5s / 非 200 / code ≠ 0 / styled_with 为空 / JSON 解析失败），
   或者第 2 步过滤后 0 件
   → 前端改为调用 Shopify 推荐：
     {{ routes.product_recommendations_url }}?product_id=…&intent=complementary&section_id=…
     （intent 只用 complementary，即运营在 Search & Discovery 里手动配置的搭配商品；
       不用 related，也不再用现在的「同系列商品」兜底）
   → 同样去掉购物车里已有的商品，再取前 3 件

4. 最终得到 0 件 → 整个模块不展示，页面不留空白
```

**和现在「Pairs well with」的不同点：**
- 现在最多展示 2 件，改版后最多 3 件。
- 现在没有推荐数据时用「同系列商品」兜底，改版后取消这层兜底。
- 现在不过滤购物车里的商品，改版后要过滤。

### 3.3 卡片

| 项目 | 规则 |
|---|---|
| 数量 | 最多 3 件；1–2 件时按实际数量显示，**不补空位** |
| PC 布局 | 一行 3 列；只有 1–2 件时，**每张卡片仍然占 1/3 宽**，靠左排，不拉伸 |
| 移动端布局 | 横向滑动，一屏约 2.2 张；图片上有左右箭头（见设计稿 M1） |
| 卡片内容 | 商品图、商品名、价格（有原价时显示划线价）、图片右下角「+」按钮。**不显示颜色、尺码** |
| 图片 / 价格 | 都由 Shopify 渲染：走后端时用接口 `default_variant.id` 对应规格（后端规则：第一个可售规格）的图片和当前市场价格；`default_variant` 为 null 或走 Shopify 兜底时，用该商品 `selected_or_first_available_variant`。**不使用接口返回的 price / title / image** |
| 点击商品图 / 商品名 | **打开 Quick Shop 弹窗**，和「+」一样，不跳转详情页（12-02 变更） |
| 点击「+」 | 打开 Quick Shop 弹窗（遵循需求 A：颜色默认为卡片展示的颜色，**尺码不预选**） |
| 「+」尺寸 | PC 32px、移动端 28px（以 Figma 组件「快速加购按钮 Quick Add」1710:1632 为准） |
| 「+」状态 | Default / Hover / Added（黑底 ✓），3 种状态以 Figma 组件为准 |

**Quick Shop 默认颜色**：打开 Quick Shop 时，URL 带上卡片规格的 `?variant=`，弹窗的颜色就和卡片一致。由于需求 A，这个规格里的尺码不会被预选。

### 3.4 加购与成功反馈

1. 用户在 Quick Shop 里选好尺码，点 Add to Cart，按现有流程加购（数量 1）。
2. 成功后：Quick Shop 关闭 → **先弹出侧边购物车**（现有逻辑，不改）。
3. 用户**关闭侧边购物车之后**：
   - 该卡片的「+」变成**黑底 ✓**（Quick Add 组件 Added 状态）；
   - 模块下方出现**提示条**（见 3.5）。
4. 加购失败：沿用 Quick Shop 现有的失败表现，卡片不变 ✓，也不出提示条。

**✓ 卡片的行为：**
- ✓ 卡片**可以再次点击**，重新打开 Quick Shop，可以换尺码再加购。
- 用户在购物车里**删掉了这件商品**（这个商品的所有规格都不在购物车里了）→ ✓ **变回「+」**。
  - 判断时机：购物车每次刷新后（侧边购物车里改数量、删除、关闭），重新读取 `/cart.js` 比对。
- 刷新页面后，已经在购物车里的商品会被过滤掉，不再出现在模块里，所以不会出现「刷新后仍是 ✓」的情况。

### 3.5 提示条

| 项目 | 规则 |
|---|---|
| 出现时机 | 第一次有卡片变成 ✓ 时出现（也就是关闭侧边购物车之后） |
| 消失时机 | **一直显示**，不会自动消失；只有当本模块**没有任何 ✓ 卡片**时（都被删除变回「+」）才隐藏 |
| 位置 | 模块卡片下方（见设计稿 D4 / M4） |
| 「View Cart」 | 点击打开侧边购物车（和站内现有的打开购物车方式一致） |

**文案**（按当前 ✓ 卡片的数量决定，数量会实时更新）：

| 当前 ✓ 卡片数 | PC 文案 | 移动端文案 |
|---|---|---|
| 1 | `Added to your cart · {商品名} · {颜色} / {尺码}` + `View Cart` | `Added · {颜色} / {尺码}` + `View Cart` |
| ≥ 2 | `Selected items added to your cart` + `View Cart` | `Selected items added to your cart` + `View Cart` |

- `{颜色} / {尺码}` 取**这张卡片最近一次加购**的规格。比如同一张卡片先加 6 (120)、再加 8 (130)，显示 8 (130)。
- 「✓ 卡片数」按**卡片**计，不按加购次数计：同一张卡片加了两次，仍然算 1。
- 商品没有颜色选项或尺码选项时，省略对应部分及分隔符。

### 3.6 示例流程（测试参考）

1. 进入 PDP → 模块显示 3 张卡片，都是「+」，没有提示条。
2. 点卡片 1 的「+」→ Quick Shop 打开，颜色为卡片颜色，尺码未选，按钮「Select a Size」禁用。
3. 选 6 (120) → 按钮变成「Add to Cart」→ 点击 → Quick Shop 关闭，侧边购物车打开。
4. 关闭侧边购物车 → 卡片 1 变 ✓，提示条显示「Added to your cart · 商品1 · 颜色 / 6 (120)」。
5. 对卡片 2 重复 2–4 → 卡片 2 变 ✓，提示条变成「Selected items added to your cart」。
6. 打开购物车删掉商品 2 → 卡片 2 变回「+」，提示条回到单件文案（显示商品 1）。
7. 再删掉商品 1 → 卡片 1 变回「+」，提示条隐藏。

---

## 四、需求 C：Similar Styles（缺货替代款）

### 4.1 显示条件（**两个条件都满足**才显示）

1. **主商品有断码**：主商品**任意一个颜色**下存在**不可售**的规格（`variant.available == false`）。
   - 判断范围是**整个商品**，不是当前选中的颜色。页面加载时判断一次，**切换颜色、尺码时模块不会跟着显示或隐藏**。
   - 某个颜色本来就不生产的尺码（后台根本没有这个规格），不算断码。
   - 「不可售」以 Shopify 的 `available` 为准：开启了「缺货时继续销售」的超卖、预售规格，以及不跟踪库存的规格，都算**有货**。
   - 库存数量低（比如只剩 1 件）**不算**断码，只看是否可售。
2. **运营配置了替代款**：主商品的元字段 `custom.similar_styles` 不为空。
   - **没有配置就不展示**，**不兜底**（不调用 Shopify 推荐）。

### 4.2 替代款过滤

元字段里配置的商品，按配置顺序逐个检查，以下情况**剔除**：

| 剔除条件 | 说明 |
|---|---|
| 断码率 **> 50%** | 断码率 = 该商品**所有颜色**里不可售的规格数 ÷ 规格总数。例：3 色 × 10 码 = 30 个规格，16 个不可售 → 53% → 剔除。**正好 50% 仍然展示** |
| 商品整体不可售 | 所有规格都不可售（断码率 100%），或者在当前市场不可售、未发布，被上一条覆盖 |
| 和主商品是同一个 | 运营误把本品配进去时剔除 |

- 过滤之后按配置顺序取**前 6 个**。
- 过滤之后**一个都不剩** → 整个模块不展示。

### 4.3 位置与布局

- **位置**：主商品 Add to Cart 按钮（`.mt-pdp__ctas`）下方，商品描述（`.mt-pdp__statement`）上方。外层是一个带细边框的盒子（见设计稿）。
- **间距**（12-02 确认以设计稿为准）：按钮 → 盒子、盒子 → 商品描述，PC 都是 32px，移动端都是 24px。没有 Similar Styles 的商品，描述区上方间距保持原样。
- **服务端渲染**（Liquid），不发异步请求，页面加载完就是最终状态。
- **PC**：一屏 2 张卡片；超过 2 张时可以横向滑动，下方有进度条（设计稿「替代款 3 款 · 电脑」1861:8945）。另有**左右箭头**（12-02 新增，设计稿没有）：放在标题行右侧，样式同 Complete the Look 的箭头；每次滑动 1 张，到头时置灰不可点；卡片放得下（≤2 张）时不显示。移动端不显示箭头。
- **移动端**：横向滑动 + 进度条（设计稿 1861:8054、1861:9092、1861:9212）。
- **1 款时**：PC 只显示 1 张卡片，不出进度条（设计稿 1861:8829）。

### 4.4 文案（固定，不区分任何状态）

| 位置 | 文案 | 样式 |
|---|---|---|
| 主标题 | `Similar Styles` | 黑色 |
| 副标题 | `Missing your size? Explore similar styles in stock.` | 灰色 |

设计稿里「Explore similar styles」「Your size sold out?」以及「Some sizes in … are sold out」等文案**全部作废**。

### 4.5 卡片

| 项目 | 规则 |
|---|---|
| 内容 | 左侧商品图；右侧依次是商品名、颜色名、价格（有原价时显示划线价）、`QUICK SHOP →` |
| **删除** | 设计稿 S2 里 QUICK SHOP 上方的「10 (140) IN STOCK」**不做** |
| 展示规格 | 用该商品的默认规格（`selected_or_first_available_variant`，和 Quick Shop 打开时的默认一致）：图片用该规格的图（没有就用商品主图），颜色名、价格也取这个规格 |
| 点击图片 / 商品名 / QUICK SHOP | **都打开 Quick Shop 弹窗**，不跳转到商品详情页（遵循需求 A：尺码不预选；颜色是默认颜色，不做额外处理） |
| 不去重 | 和 Complete the Look **不去重**，同一个商品可以同时出现在两个模块里 |

### 4.6 和主商品购买区的关系

主商品选中一个售罄尺码时，主按钮变灰、显示「Sold Out」，这是**现有逻辑，不改**。设计稿 S2 里显示的就是这个效果。设计稿 S1 主商品「Size: Select a size」的未选中状态由 A2 实现（以 A2 的「Size:」后为空为准）。

---

## 五、PDP 右栏顺序（改版后）

```
商品名 / 价格
颜色
尺码
多件折扣促销图（.mt-pdp__promo，运营配置图片，现有，和本需求无关）
Free shipping / 30-day returns（12-02 改版：只显示图标 + 标题，PC 两项各占一半并排、移动端并排；副文案和「+」展开不再显示，主题设置里的配置项保留）
[App blocks]（现有）
数量 + Add to Cart（现有）
【新】Similar Styles（满足条件才显示）
商品描述 statement（现有）
Product Details 等折叠面板（现有）
【改】Complete the Look（替换 Pairs well with）
```

---

## 六、文案清单（locales/en.default.json）

主题文案目前所有语言都显示英文。以下是新增或修改的文案，key 名开发时确定，测试时以文案内容为准：

| 用途 | 文案 |
|---|---|
| Quick Shop 未选尺码按钮 | `Select a Size` |
| Complete the Look 标题（section 设置，默认值） | `Complete the Look` |
| 提示条：1 件（PC） | `Added to your cart · {title} · {variant}` |
| 提示条：1 件（移动端） | `Added · {variant}` |
| 提示条：≥2 件 | `Selected items added to your cart` |
| 提示条按钮 | `View Cart`（复用现有 key） |
| Similar Styles 主标题 | `Similar Styles` |
| Similar Styles 副标题 | `Missing your size? Explore similar styles in stock.` |
| Similar Styles 卡片按钮 | `QUICK SHOP` |
| 「+」按钮无障碍标签（屏幕阅读器用） | `Quick add: {title}` / 已加购：`Added: {title}` |

**禁止出现 bag / Bag 字样**（可以全文搜索验证）。

---

## 七、GA4 埋点

沿用站内现有的写法：每次 push 之前先 push `{ event_parameters: null }`；`items[]` 的结构、`item_id` 用 SKU、`item_category` = product type 等规则不变。上线前要把新增的行补进飞书 GA4 表的 sheet3。

### 7.1 Complete the Look（`item_list_id = pdp_complete_look`，`item_list_name = Complete the Look`）

每个 item 额外带 **`source`**：后端返回的值是 `manual` / `co_purchase` / `co_cart` / `co_view` / `fallback`；走 Shopify 兜底时为 `shopify_complementary`。item 的 `item_id`（SKU）、`item_brand`、价格等都取前端从 Shopify 渲染出的卡片数据，和站内其他列表口径一致。

| 事件 | 触发时机 | 说明 |
|---|---|---|
| `view_item_list` | 卡片进入可视区域（50%，300ms 合批，每张卡片只报一次） | 现有曝光机制 |
| `select_item` / `view_item` | 点击卡片的「+」、商品图或商品名（包括 ✓ 状态再次点击）打开 Quick Shop 时 | Quick Shop 现有逻辑自动触发（`button_name: 'QUICK SHOP'`），`item_list_id = pdp_complete_look`，item 带 `source`。**不新增自定义事件**（12-02 确认） |
| `add_to_cart` | Quick Shop 内加购成功 | Quick Shop 现有逻辑，用加购接口返回的价格；item 带 `source` |

### 7.2 Similar Styles（`item_list_id = pdp_similar_styles`，`item_list_name = Similar Styles`）

| 事件 | 触发时机 |
|---|---|
| `view_item_list` | 卡片进入可视区域（同上） |
| `select_item`（`button_name: 'QUICK SHOP'`）+ `view_item` | 点击图片、商品名或 QUICK SHOP 打开 Quick Shop 时（Quick Shop 现有逻辑） |
| `add_to_cart` | Quick Shop 内加购成功（Quick Shop 现有逻辑） |

### 7.4 Quick Shop 打开时的 `item_variant`（12-02 确认，保持现状）

弹窗打开时尺码虽然未选，`select_item`（QUICK SHOP）/ `view_item` 的 `item_variant` 仍按卡片展示规格上报「颜色_尺码」（如 `Blue Wing Teal_4 (110)`），和改版前一致，不改。依据：A2 需求文档（飞书 `docx/E6TIdjbABoW5PJxY7uHclGxcnLe`）第 6 节「数据统计（GA4）」——浏览类统计记录的一直是系统默认尺码、不代表顾客选择，保持不变以便历史数据可对比；「加入购物车」记录顾客实际加购的颜色和尺码。Quick Shop 与 PDP 主商品同一口径。

### 7.3 废弃

`item_list_id = pdp_pairs`（Pairs well with）下线。GA4-verification-checklist.md 里 No.45/46 的验证项要相应更新。

---

## 八、后台配置与外部依赖

| 项目 | 负责人 | 状态 | 说明 |
|---|---|---|---|
| 商品元字段 `custom.similar_styles` | Iris | **已创建（12-02，US 店，`MetafieldDefinition/547192865014`，已固定显示在商品编辑页）**，待运营给商品配置 | 设置 → 自定义数据 → 产品；名称 `Similar styles`；类型「产品列表」（`list.product_reference`）；不用开店面访问权限 |
| 商品元字段 `custom.hide_pairs` | — | 已有 | 沿用，含义改为隐藏 Complete the Look |
| Search & Discovery 搭配商品（complementary） | 运营 | 已有 | 用于 Shopify 兜底 |
| 后端推荐接口 | 后端 | **12-02 dev 联调可用**：US 店 `/apps/station-dev` 已正常返回 `code 0`（12-02 下午 41001 是后端在跑数据，已恢复）；**bf 正式服务周五（12-04）上午部署** | 后端 12-02 回复（见 13.3）：最多返回 6 件、全无货商品不返回、已加缓存；开发联调：开发联调：**US 店域名 + 草稿主题 + `/apps/station-dev`**（dev 服务，读 US 店数据），不影响正式服务 bf 上的新客转盘；上线时后端部署到 bf，主题设置改为 `bf` |
| App Proxy 子路径 | 主题设置 | 待开发 | 开发联调 = `station-dev`，上线 = `bf`（两者都在 US 店）；做成主题设置，不写死（**12-03 已改为全局主题设置 → Backend →「所连接的后端环境」下拉：测试环境 = station-dev / 生产环境 = bf（默认），同时控制 CTL、新客转盘、黑五转盘、活动中转页**）。US 店上的 dev 应用**测试完由后端卸载**（12-02 后端确认）；上线清单要核对正式主题的入口是 `bf` |
| 市场白名单 | 后端 | 待确认（13.4） | 后端配置的 country / currency / locale 组合要覆盖店铺开放的全部市场 |

---

## 九、代码改动规划（初稿，开发时可能微调）

遵循仓库的命名对称约定：新组件对应一对同名的 CSS / JS 文件。

**分支**：A2 和本需求改的是同一批文件（`main-product.liquid`、`pdp.js`、`pdp.css`、`en.default.json`），所以本需求**在 `dev/pdp_size` 之上开发**，一起测试、一起合并到 main。开发前先把 main 的最新提交（如 HK 弹窗、买赠文案等）合并进来，避免上线时再冲突。

| 文件 | 改动 |
|---|---|
| `sections/quick-shop.liquid` | Size 选项不预选（不输出 `aria-pressed="true"`）；未选尺码时按钮显示「Select a Size」并禁用；价格取当前颜色下第一个有货规格 |
| `assets/quick-shop.js` | 选择状态允许尺码为空；单尺码也不预选；切换颜色时不再自动跳尺码，保留已选尺码（售罄 → Sold Out，不存在 → Unavailable）；按钮状态同步；`select_item` 带上来源列表的 `item_list_id` 和 `source`；加购成功后把结果回传给打开它的卡片 |
| `sections/main-product.liquid` | 替换 `.mt-pdp__pairs` 区块；在 `.mt-pdp__ctas` 后面插入 Similar Styles；schema 的 `show_pairs` 标签、`pairs_heading` 默认值改为 Complete the Look；新增 App Proxy 子路径设置 |
| 新增 `assets/pdp-complete-look.css` / `.js`，模块外壳写在 `main-product.liquid`（`.mt-ctl`） | Complete the Look 模块：请求、过滤、渲染、✓、提示条、GA4（**已开发，12-02**） |
| 新增 `snippets/pdp-complete-look-card.liquid` + `sections/pdp-complete-look.liquid` | 卡片 snippet；section 是 Section Rendering 入口，两条路径共用：后端路径 `/products/{handle}?variant=…&section_id=pdp-complete-look`，兜底路径 `recommendations?intent=complementary&section_id=pdp-complete-look`。原 `sections/product-pairs.liquid` 删除 |
| 新增 `snippets/pdp-similar-styles.liquid` + `assets/pdp-similar-styles.css` / `.js` | Similar Styles 模块：Liquid 过滤与渲染、横滑和进度条（复用 `row-progress`）、GA4 曝光（**已开发，12-02**） |
| `assets/cart.js` | 新增购物车事件：侧边购物车**关闭**时（`mt:cart-closed`）、购物车**刷新完成**时（`mt:cart-updated`，带上最新的 cart 数据）各发一个，供 ✓ 和提示条使用；Quick Shop 加购成功后在打开它的卡片上发 `mt:qs-added` |
| `snippets/pdp-pair.liquid`、`assets/pdp.js` 里的 pairs 逻辑、`assets/pdp.css` 里的 pairs 样式 | 下线删除 |
| `templates/product.json` | `pairs_heading` 改为「Complete the Look」 |
| `locales/en.default.json` | 见第六节 |

---

## 十、测试环境与测试数据要求

### 10.1 环境

- **Complete the Look 不能在 `127.0.0.1:9292`（shopify theme dev）上完整测试**：App Proxy 在本地会返回 404，前端会走 Shopify 兜底。测后端接口相关的用例，必须用**真实域名 + `?preview_theme_id=<草稿主题 ID>`** 预览。
- **两套接口环境**：
  - 主题统一在 **US 店**预览：`https://moodytiger.com/...?preview_theme_id=<草稿主题 ID>`，商品 ID 用 US 店的。
  - 接口：开发联调用 US 店的 `/apps/station-dev`（dev 应用，12-02 已安装到 US 店），前端、接口、商品都在 US 店，页面流程可以完整走通；上线前切到 `/apps/bf`，接口相关用例在 bf 上再抽查一遍。
- 生产接口就绪前，在生产预览主题上 Complete the Look 只能测 **Shopify 兜底路径**。
- 需求 A、A2、C 可以在本地 dev 或预览主题上测；A2 的「从购物车点回商品」要在购物车里实际加购后测。
- 每个用例都要测 **PC（≥1440 宽）和移动端（375 宽）**。

### 10.2 需要准备的测试商品（测试前由 Iris 确认具体的商品链接）

| 编号 | 商品条件 | 用于 |
|---|---|---|
| P1 | 有颜色 + 尺码，所有规格都有货 | C 不显示 |
| P2 | 某个颜色有 1 个尺码不可售，配置了 `similar_styles`（≥3 个合格替代款） | C 显示、横滑 |
| P3 | 有断码，但**没有**配置 `similar_styles` | C 不显示（不兜底） |
| P4 | 有断码，配置的替代款里有断码率 > 50%、= 50%、< 50% 的各 1 个 | C 过滤边界 |
| P5 | 有断码，配置的替代款全部断码率 > 50% | C 整体不显示 |
| P6 | 配置了 > 6 个合格替代款 | C 最多 6 个 |
| P7 | 配置了 1 个合格替代款 | C 单张卡片布局 |
| P8 | 只有超卖或预售规格「缺货」（库存 ≤ 0 但可售） | C 不显示 |
| P9 | `custom.hide_pairs = true` | B 不显示、不发请求 |
| P10 | 在 Search & Discovery 配置了 complementary 商品 | B 兜底路径 |
| P11 | 没有 complementary 配置，后端也无数据 | B 不显示 |
| P12 | 礼品卡（没有 Size 选项） | A 不受影响 |
| P13 | 单尺码商品（One Size） | A / A2 单尺码也要手动选 |
| P14 | 某颜色下部分尺码售罄的商品 | A / A2 切换颜色保留尺码 + Sold Out |
| P15 | 运营设置了「默认颜色」的商品 | A2 默认颜色、`view_item` 颜色一致 |
| P16 | 有一个颜色**所有尺码都售罄**的商品 | A2 该色块隐藏 |
| P17 | **整个商品全部售罄**的商品 | A2 显示全部颜色 + Sold out |
| P18 | 礼品卡（面额选项按图片分组） | A2 面额默认选中、无提示条 |

---

## 十一、验收标准（测试用例以此为准）

### A. Quick Shop 不预选尺码

| AC | 场景 | 预期结果 |
|---|---|---|
| A-01 | 在系列页商品卡上打开 Quick Shop | 颜色已选中（与改版前一致）；**尺码未选中**；按钮「Select a Size」，**不可点击** |
| A-02 | 第 2.1 节列出的每个入口（商品卡两种样式、KOL、Blog 三处、Complete the Look、Similar Styles）分别打开 Quick Shop | 都符合 A-01 |
| A-03 | 选择一个有货尺码 | 尺码高亮；按钮变成「Add to Cart」且可点击；价格为所选规格的价格 |
| A-04 | 选择一个售罄尺码 | 售罄尺码不可选，或选了以后按钮为「Sold Out」禁用（以现有表现为准） |
| A-05 | 未选尺码时切换颜色 | 尺码仍然未选；图片切换到新颜色；价格为新颜色下第一个有货规格的价格 |
| A-06 | 已选尺码切换颜色，新颜色下这个尺码有货 | 尺码保留 |
| A-07 | 已选尺码切换颜色，新颜色下这个尺码售罄（P14） | 尺码保留，按钮「Sold Out」禁用，**不会自动跳到其他尺码**；新颜色下没有这个尺码时按钮「Unavailable」禁用 |
| A-08 | 礼品卡（P12）打开 Quick Shop | 表现与改版前一致（规格默认选中） |
| A-09 | 单尺码商品（P13） | 按 12.1：尺码**未选**，按钮「Select a Size」，手动点选后才能加购 |
| A-10 | 选好尺码后加购 | 加购成功，侧边购物车打开，商品和规格正确；GA4 `add_to_cart` 正常 |
| A-11 | PDP 主商品购买区 | 按 A2 规则（见下方 M 组），不受 Quick Shop 改动影响 |

### M. PDP 主商品不预选尺码（A2，`dev/pdp_size`）

| AC | 场景 | 预期结果 |
|---|---|---|
| M-01 | 直接打开商品链接（不带参数） | 颜色 = 默认颜色；尺码未选，「Size:」后为空；SKU 行隐藏；价格为当前颜色价格 |
| M-02 | 设置了默认颜色的商品（P15） | 选中设置的颜色；GA4 `view_item` 的颜色与页面一致 |
| M-03 | 点商品卡小色块进入 | 选中点的颜色；尺码未选 |
| M-04 | 带 `?variant=<id>`（模拟搜索 / 广告 / 邮件链接） | 选中该规格的颜色；**尺码未选** |
| M-05 | 未选尺码点主按钮 Add to cart | 尺码区域高亮 + 尺码标题上方提示条「Select a size to continue.」；购物车数量不变 |
| M-06 | 未选尺码点底部悬浮加购按钮（移动端 / PC 滚动后出现） | 页面滚到尺码区域，出现同样的高亮和提示；不加购 |
| M-07 | 出现提示后选一个尺码 | 高亮和提示立即消失；SKU 行出现；地址栏变为 `?variant=…&size=selected` |
| M-08 | M-07 之后刷新页面 | 颜色和尺码都保持刷新前的选择 |
| M-09 | 单尺码商品（P13） | 尺码**未选**，必须手动点选 |
| M-10 | 未选尺码切换颜色 | 不自动选尺码 |
| M-11 | 已选尺码切到这个尺码售罄的颜色（P14） | 尺码保留，按钮「Sold out」 |
| M-12 | 已选尺码 | 这个尺码售罄的颜色色块显示斜划线（保持原色）；点斜划线色块后按钮「Sold out」 |
| M-13 | 有整色售罄颜色的商品（P16） | 该颜色色块不显示 |
| M-14 | 整个商品全部售罄（P17） | 显示全部颜色，按钮「Sold out」 |
| M-15 | 礼品卡（P18） | 面额默认选中；不出现「Select a size」提示 |
| M-16 | 加购后在侧边购物车 / 购物车页点该商品 | 进入 PDP，颜色和**尺码**都是加购时的规格（链接带 `&size=selected`） |
| M-17 | 选好尺码后加购 | 加购成功；GA4 `add_to_cart` 是实际选的颜色和尺码 |
| M-18 | 和需求 B、C 同页 | 主商品选 / 不选尺码都不影响 Complete the Look（不重新请求）、Similar Styles（不显示 / 隐藏切换） |

### B. Complete the Look

| AC | 场景 | 预期结果 |
|---|---|---|
| B-01 | 进入 PDP（后端正常） | 原来「Pairs well with」的位置显示「Complete the Look」，最多 3 张卡片；页面上不再有「Pairs well with」 |
| B-02 | 卡片内容 | 只有图片、商品名、价格（有原价时显示划线价）、右下角「+」；没有颜色、尺码选项 |
| B-03 | PC 布局：3 件 / 2 件 / 1 件 | 一行 3 列；2 件和 1 件时每张卡片仍占 1/3 宽，靠左 |
| B-04 | 移动端布局 | 横向滑动，一屏约 2.2 张，有左右箭头 |
| B-05 | 点击商品图 / 商品名 | 打开 Quick Shop（**不跳转**详情页），表现同 B-06 |
| B-06 | 点击「+」 | Quick Shop 打开，颜色 = 卡片展示的颜色，尺码未选；GA4 `select_item`（`button_name: QUICK SHOP`，`item_list_id = pdp_complete_look`，带 `source`）+ `view_item`；**没有** `ctl_quick_add_open` |
| B-07 | 在 Quick Shop 加购成功 | Quick Shop 关闭 → 侧边购物车打开；**这时卡片还没变 ✓** |
| B-08 | 关闭侧边购物车 | 该卡片「+」变成黑底 ✓；模块下方出现提示条（1 件文案） |
| B-09 | 提示条文案：1 件，PC | `Added to your cart · {商品名} · {颜色} / {尺码}` + `View Cart` |
| B-10 | 提示条文案：1 件，移动端 | `Added · {颜色} / {尺码}` + `View Cart` |
| B-11 | 再加购另一张卡片的商品 | 两张卡片都是 ✓，提示条变成 `Selected items added to your cart` |
| B-12 | 点击提示条上的 View Cart | 打开侧边购物车 |
| B-13 | 提示条停留 | 一直显示，等待 30 秒以上也不消失 |
| B-14 | 点击 ✓ 卡片 | 重新打开 Quick Shop，可以换尺码再加购；加购成功后提示条的规格更新为最新加购的规格 |
| B-15 | 在侧边购物车删除某个 ✓ 卡片的商品（这个商品的所有规格都删掉） | 该卡片变回「+」；提示条按剩余 ✓ 卡片数更新文案；剩 0 张时提示条隐藏 |
| B-16 | 购物车里已有推荐商品 X 时进入 PDP | 模块里不出现 X，仍然尽量补满 3 件 |
| B-17 | `custom.hide_pairs = true`（P9） | 模块不显示；Network 面板里**没有**推荐接口请求 |
| B-18 | 主题编辑器关闭「Show Complete the Look」 | 所有 PDP 都不显示模块 |
| B-19 | 后端接口超时（> 1.5s）或报错 | 自动改用 Shopify complementary 推荐；页面没有报错，也没有空白占位 |
| B-20 | 后端返回空，且 Shopify complementary 也为空（P11） | 模块不显示，页面没有空白 |
| B-21 | 切换市场（如 /en-sg） | 价格、币种与该市场一致；请求参数 country / currency / locale 正确 |
| B-22 | 切换主商品的颜色 / 尺码 | 不会重新请求推荐接口，卡片不变 |
| B-23 | UI 还原 | 与 Figma D1 / D4 / M1 / M4 以及「+」的 3 种状态一致（Quick Shop 弹窗样式除外） |
| B-24 | 全页文案 | 本需求涉及的地方不出现 bag / Bag |
| B-25 | GA4 曝光 | 模块滚动进可视区域后，触发一次 `view_item_list`，`item_list_id = pdp_complete_look`，每个 item 带 `source` |

### C. Similar Styles

| AC | 场景 | 预期结果 |
|---|---|---|
| C-01 | 所有规格都有货的商品（P1） | 不显示模块 |
| C-02 | 有断码且配置了替代款（P2） | 在 Add to Cart 下方、商品描述上方显示模块 |
| C-03 | 文案 | 主标题 `Similar Styles`（黑色），副标题 `Missing your size? Explore similar styles in stock.`（灰色）；任何状态下都不变 |
| C-04 | 切换主商品的颜色（包括切到全部有货的颜色）、尺码（包括选中售罄尺码） | 模块**一直显示**，内容不变，不会闪烁或隐藏 |
| C-05 | 有断码但没有配置替代款（P3） | 不显示模块（不兜底） |
| C-06 | 替代款断码率边界（P4） | > 50% 的不显示；= 50% 和 < 50% 的显示 |
| C-07 | 替代款全部被过滤（P5） | 不显示模块 |
| C-08 | 配置了超过 6 个合格替代款（P6） | 只显示前 6 个，顺序与元字段配置顺序一致 |
| C-09 | 只是超卖或预售「缺货」（P8） | 不显示模块 |
| C-10 | 卡片内容 | 图片、商品名、颜色名、价格（含划线价）、`QUICK SHOP →`；**没有**「xx IN STOCK」 |
| C-11 | 点击卡片的图片 / 商品名 / QUICK SHOP | 都打开 Quick Shop（**不跳转**）；尺码未选；颜色 = 卡片展示的颜色 |
| C-12 | PC：≥3 个替代款 | 一屏 2 张，可以横滑，进度条跟着滚动位置变化；标题行右侧有左右箭头，每次滑 1 张，到头置灰；≤2 个时不显示箭头 |
| C-13 | PC：1 个替代款（P7） | 单张卡片，布局与设计稿 1861:8829 一致 |
| C-14 | 移动端 | 横滑 + 进度条，与设计稿一致 |
| C-15 | 同一个商品同时出现在 Similar Styles 和 Complete the Look | 允许（不去重） |
| C-16 | 运营把主商品自己配进了替代款 | 不显示自己 |
| C-17 | GA4 | 曝光 `view_item_list`（`item_list_id = pdp_similar_styles`）；打开 Quick Shop 触发 `select_item`（`QUICK SHOP`）和 `view_item`；加购触发 `add_to_cart` |
| C-18 | 切换市场 | 价格、币种与市场一致 |

---

## 十二、开发默认规则（需求没有明确写，按以下实现；**12-02 已全部确认**，其中 12.1、12.3 按 13.6 的决定改为与 A2 一致）

| 编号 | 场景 | 默认处理 |
|---|---|---|
| 12.1 | Quick Shop：商品只有 1 个尺码值（One Size） | **不选中**，必须手动点选（与 A2 一致；12-02 由「自动选中」改为此规则） |
| 12.2 | Quick Shop：未选尺码时显示的价格 | 当前颜色下第一个有货规格的价格 |
| 12.3 | Quick Shop：已选尺码，切换到这个尺码售罄或不存在的颜色 | **保留尺码**，售罄 → 「Sold Out」、规格不存在 → 「Unavailable」，按钮禁用（与 A2 一致；12-02 由「清空尺码」改为此规则；改版前是自动跳到第一个有货尺码） |
| 12.4 | Complete the Look 提示条：✓ 卡片的计数方式 | 按卡片计，同一张卡片多次加购算 1；删除商品后实时减少 |
| 12.5 | Complete the Look：✓ 状态的判断 | 「本页通过这张卡片加购过」并且「这个商品还在购物车里」 |
| 12.6 | Complete the Look：走 Shopify 兜底时 GA4 的 `source` | `shopify_complementary` |
| 12.7 | Similar Styles：替代款在当前市场不可售或未发布 | 剔除，按断码率 100% 处理 |
| 12.8 | Similar Styles：判断主商品断码时，主商品没有 Size 选项（比如礼品卡） | 同样按「任意规格不可售」判断。礼品卡一般不会配置替代款，实际不会显示 |

---

## 十三、待确认

| 编号 | 问题 | 背景 | 确认人 |
|---|---|---|---|
| ~~13.1~~ | ~~PDP 主商品是否也不预选尺码~~ | **已解决（12-02）**：由 A2（`dev/pdp_size`）实现，一起上线 | — |
| ~~13.2~~ | ~~点「+」时 GA4 报几个事件~~ | **已解决（12-02）**：只报 Quick Shop 现有的 `select_item`，不新增 `ctl_quick_add_open` | — |
| ~~13.3~~ | ~~后端联调问题~~（[Complete-the-Look-联调问题清单.md](Complete-the-Look-联调问题清单.md)，12-02 下午发出） | **已解决（12-02 后端回复）**：<br>① `41001`：后端当时在跑数据，已恢复（12-02 16:00 复测 US 店 `/apps/station-dev`，`9229879410934`、`10322576376054` 均返回 `code 0`）<br>② 可以：`styled_with` 最多返回 6 件<br>③ 可以：所有规格都不可售的商品不返回（前端仍保留可售过滤）<br>④–⑩ 无意见：前端只传 `product_id`；`code 0` 但列表为空走 Shopify 兜底；`41004` 不重试直接兜底；前端只依赖 `code`、`product_id`、`handle`、`source`、`default_variant.id` 这 5 个字段；成功返回格式和「HTTP 200 + `code`」的失败约定固定不变<br>⑪ 已加缓存；后端说明剩余耗时主要在 Shopify App Proxy 转发<br>⑫ bf 正式服务**周五（12-04）上午**部署<br>**遗留风险（前端跟进）**：12-02 16:00 复测同一商品连续 3 次耗时 1.24–1.44 秒（已命中缓存），仍贴近 1.5 秒超时，线上可能有相当比例走 Shopify 兜底。开发完成后在预览主题上统计实际命中率，必要时再与后端 / 产品商量超时阈值 | — |
| ~~13.4~~ | **12-02 后端回复：暂未配置国家市场，测试时验证** → 测试阶段按 B-21 用多个市场（至少 US、HK、SG、GB、AU，含非英语语言）请求接口，记录返回状态和价格币种，有问题再反馈后端。原问题：后端是否支持我们开放的所有市场 | 后端会检查请求里的「国家 + 币种 + 语言」组合，只认它配置过的组合，其他直接返回 400，前端只能走 Shopify 兜底。需要后端确认：已配置哪些组合；是否覆盖店铺开放的市场（参考订单量前 22 种币种：USD、HKD、SGD、AUD、MYR、GBP、CAD、EUR、AED、QAR、SAR、PHP、THB、CHF、KRW、JPY、IDR、RON、NZD、SEK、PLN、CZK）和店铺开放的语言 | 后端 / Iris |
| ~~13.5~~ | ~~设计稿是否还有更新~~ | **已解决（12-02）**：不再更新，以 11-26 版本为准 | — |
| ~~13.6~~ | ~~Quick Shop 与 PDP 主商品规则不一致~~ | **已解决（12-02）**：Quick Shop 改成和 PDP 一致（单尺码也手动选；切色保留尺码，售罄显示 Sold Out） | — |

---

## 十四、决策记录（已确认）

| 日期 | 决策 |
|---|---|
| 11-26 | Quick Shop 弹窗本期不改版，忽略设计稿的弹窗样式；但要改成不默认选中尺码 |
| 11-26 | 搭配购以设计稿为准：没有 Tab、没有勾选一键打包加购；飞书搭配购需求文档已过时 |
| 11-26 | 加购成功先弹侧边购物车，关闭后卡片「+」变黑底 ✓ |
| 11-30 | 不预选尺码对**全站** Quick Shop 生效；未选尺码时按钮「Select a Size」，不可点击；默认颜色逻辑不变 |
| 11-30 | 提示条本期要做：1 件按设计稿文案；≥2 件（不同卡片先后加购）显示「Selected items added to your cart」 |
| 11-30 | ✓ 卡片可以再次打开 Quick Shop 换尺码；购物车删除该商品后 ✓ 变回「+」 |
| 11-30 | 所有表示购物车的文案用 cart，不用 bag |
| 11-30 | PC 端 1–2 件时卡片保持 1/3 宽；标题「Complete the Look」 |
| 11-30 | 后端返回最多 6 件，前端过滤购物车商品后取 3 件；只在页面加载时请求一次，不随尺码变化重新请求；推荐商品的尺码由用户自己在 Quick Shop 里选 |
| 11-30 | 接口失败、超时、返回空 → 前端调 Shopify 推荐 `intent=complementary`，结果为空就隐藏模块 |
| 11-30 | 联调在生产环境进行（bf = 生产，station-dev = 测试）——12-02 更新：先在 dev 环境联调 |
| 11-30 | 替代款用商品元字段配置（`custom.similar_styles`，Iris 创建）；不做色系匹配；卡片颜色按商品默认 |
| 11-30 | 断码判断以「是否可售」为准：超卖、预售算有货，库存低不触发 |
| 11-30 | 替代款上限 6 个；图片、商品名、QUICK SHOP 都打开 Quick Shop；不自动选中尺码 |
| 11-30 | 设计稿里的「BUY 4+ 20% OFF EACH」横幅是现有的运营配置图片（`.mt-pdp__promo`），和本需求无关 |
| 12-01 | Complete the Look 和 Similar Styles **不去重** |
| 12-01 | `custom.hide_pairs` 沿用，改为控制隐藏 Complete the Look |
| 12-01 | 替代款显示条件改为：主商品**任意颜色**有不可售规格 + 运营配置了元字段（没配置不兜底）；页面加载时判断一次，切换颜色不变 |
| 12-01 | 替代款断码率 > 50% 剔除（所有颜色里不可售规格数 ÷ 规格总数，= 50% 保留）；全部剔除时整个模块不展示 |
| 12-01 | 替代款文案固定：主标题「Similar Styles」，副标题「Missing your size? Explore similar styles in stock.」；删除「xx IN STOCK」 |
| 12-01 | 提示条一直显示，不自动消失 |
| 12-02 | 第十二节 12.1–12.8 默认规则全部确认 |
| 12-02 | PDP 主商品不预选尺码（`dev/pdp_size`，飞书 `E6TIdjbABoW5PJxY7uHclGxcnLe`）和本需求一起上线、一起验证；本需求在 `dev/pdp_size` 上开发 |
| 12-02 | 设计稿不再更新，以 11-26 版本为准 |
| 12-02 | 后端 dev 环境已部署，数据指向线上 US 店，先在 dev 环境联调接口 |
| 12-02 | Complete the Look「+」只报 Quick Shop 现有的 `select_item`，不新增 `ctl_quick_add_open` |
| 12-02 | Quick Shop 规则与 PDP 主商品（A2）统一：单尺码也手动选；已选尺码切到售罄颜色保留尺码，按钮 Sold Out |
| 12-02 | Complete the Look 和 Similar Styles 都只打开 Quick Shop：点「+」、商品图、商品名都弹 Quick Shop，不允许跳转详情页 |
| 12-02 | Similar Styles PC 端增加左右箭头 |
| 12-02 | 后端回复联调问题清单：41001 已恢复；最多返回 6 件；全无货商品不返回；前端最小参数 / 兜底 / 不重试 / 依赖字段 / 返回格式均无意见；已加缓存；bf 周五（12-04）上午部署 |
