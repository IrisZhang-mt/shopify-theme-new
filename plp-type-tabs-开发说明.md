# 集合页 Product type 分类 Tab — 开发说明

分支：`dev/plp-type-tabs`　|　日期：2026-12-11　|　状态：开发完成，默认模式已本地验证，元字段配置模式待运营配置测试数据后验证

## 1. 需求

集合页标题下方、「Hide Filters / 商品数量」那一栏上方，增加一排分类 tab，按商品的 **Product type** 筛选。样式和 product-carousel 的「直角线框」tab 一致，交互和 carousel 一样：单选，再点一次取消。

| # | 需求 | 结论 |
|---|---|---|
| 1 | tab 内容来源 | 默认与侧栏「Product type」筛选项一致，所有系列通用；运营可在**集合元字段**里单独配置：自定义 Label、对应的 Product type（一个 Label 可以对应多个 type）、自由排序 |
| 2 | 与侧栏联动 | 默认模式：点 tab 时侧栏对应项勾上；侧栏只勾一个 type 时对应 tab 高亮，勾多个时所有 tab 都不高亮。元字段配置模式：侧栏照常显示勾选（方案 B）；侧栏勾选的 type 正好等于某个 tab 的 type 时，那个 tab 高亮 |
| 3 | 与其他筛选的关系 | 同时生效（取交集）；「Clear all」也会清掉 tab |
| 4 | 折扣区间模式 | 本期不做 |
| 5 | 位置 | 标题（及分类图块）下方、`.mt-plp__bar` 上方 |
| 6 | 无商品的 tab | 置灰、不可点击（与侧栏数量为 0 的选项一致） |
| 7 | 图片 | 默认 tab 无图；元字段配置的 tab 可选配图片 |
| 8 | 排列方式（12-11 追加） | PC 和移动端都是一行横滑，放不下时下方显示进度条（参考 product-carousel）。PC 另有左右箭头（每次翻约 80% 可见宽度，到头隐藏对应箭头）；移动端没有箭头 |
| 9 | 防重复点击（12-11 追加） | 同一个 tab 1 秒内只响应一次（双击也只算一次）；其他 tab 不受影响 |
| 10 | 总开关（12-11 追加） | 集合 section（main-collection）设置「展示商品分类 tab」，放在 Show points on collections 下面，默认开。集合页有 `collection` 和 `collection.banner-collection` 两个模板，要全部关闭需在两个模板里分别关 |

## 2. 实现方案

tab 本质上是侧栏原生筛选参数 `filter.p.product_type` 的快捷入口，**不另外请求数据**：

- 点击 tab：读取侧栏表单的当前状态，把所有 `filter.p.product_type` 换成这个 tab 的 type，其他筛选保留，然后调用 `plp.js` 现有的 `refresh()`。分页、View more、商品数量、URL（`pushState`）、前进/后退、从商品页返回恢复位置都直接复用
- 再点已选中的 tab：清掉所有 `filter.p.product_type`
- tab 渲染在 `.mt-plp` 里面，每次筛选后由服务端（Liquid）重新渲染，所以**高亮和置灰状态都由 URL 决定**，刷新、后退都不会丢失。JS 里只在点击时先切换一下高亮，给即时反馈；请求失败时恢复原状态
- 一个 Label 对应多个 type：同一参数传多个值 `filter.p.product_type=A&filter.p.product_type=B`，在原生筛选里表示「A 或 B」

**高亮规则（两种模式通用）**：当前选中的 product type 集合**正好等于**某个 tab 的 type 集合时，这个 tab 高亮。

**置灰规则**：tab 所有 type 在当前筛选条件下的商品数加起来为 0（且这个 tab 没有被选中）时，置灰。

**元字段 type 的匹配**：配置的 type 和侧栏筛选值比较时**不区分大小写**；在当前集合里找不到的 type 会被忽略。如果一个 tab 的所有 type 都找不到，这个 tab 会一直置灰，运营可以借此发现填错了。

## 3. 后台配置（US 店已建好，2026-12-11）

| 对象 | 标识 | 说明 |
|---|---|---|
| 元对象定义 | `plp_type_tab`（集合分类 Tab）<br>`gid://shopify/MetaobjectDefinition/40104984822` | 字段：`label` Tab 文字（必填，可翻译）、`product_types` Product type 列表（必填，**不要翻译**）、`image` 图片（可选）。店面可读，开启了翻译 |
| 集合元字段 | `custom.type_tabs`（分类 Tab）<br>`gid://shopify/MetafieldDefinition/554357326070` | 类型为 `plp_type_tab` 元对象的引用列表，按列表顺序展示；留空时用默认模式 |

**运营配置步骤**：
1. 后台 → 内容 → 元对象 → 集合分类 Tab → 新增条目，填 Tab 文字和 Product type（可填多个，要和商品的 Product type 一致）
2. 集合详情页 → 元字段「分类 Tab」→ 选择条目，拖动调整顺序

**注意**：元对象开启了翻译，Translate & Adapt 里 `product_types` 字段**不要翻译**（留空就会回退到原文），否则其他语言下的 tab 会匹配不上。

## 4. 改动文件

| 文件 | 改动 |
|---|---|
| `sections/main-collection.liquid` | 在 `.mt-plp__bar` 前输出 `.mt-plp__tabs-stage`（tab 行 + 左右箭头 + `row-progress` 进度条），包含两种模式的渲染和高亮/置灰计算；受 section 设置 `show_type_tabs` 控制 |
| `assets/plp.js` | 新增 `pressTab()`、tab 点击和箭头点击处理、边缘状态（`data-at-start/end`）、`keepTabStage()`；`refresh()` 在请求失败时返回 `false`（原来没有返回值），被新请求打断时不变 |
| `assets/plp.css` | `.mt-plp__tabs-stage` / `.mt-plp__tabs` / `.mt-plp__tab` 样式：一行横滑 + 进度条（移动端距 tab 12.6px、PC 14px，12-11 按要求在 carousel 间距基础上缩小 30%），PC 显示箭头；尺寸照 product-carousel 的直角线框样式 |

没有新建文件，没有改 locale：tab 组的 aria-label 复用 `collection.filter_tabs`，箭头复用 `general.previous` / `general.next`。箭头样式用全站 `index.css` 的 `.mt-row-nav`，进度条复用 `snippets/row-progress`。

## 5. 技术细节 / 踩坑

- 筛选值 `filter_value.value` 是 Shopify **已经 HTML 转义过**的字符串（例如 `Tees &amp; Tops`）。所以 `data-types` 直接输出原值，多个 type 之间用 `&#10;`（换行）分隔，JS 里按 `\n` 拆开；元字段里的 type 先 `escape` 再和筛选值比较。不能用 `| json`，否则会变成 `&amp;`，筛选参数就错了
- 集合里没有任何 Product type 筛选值时（例如空集合），整个 tab 栏不输出
- **刷新时保留 tab 栏**：`refresh()` 会替换整个 `.mt-plp`，tab 行会回到最左边，PC 上刚点的 tab 可能被滚出视野，进度条的绑定也会丢失（row-progress.js 只在页面加载和 section:load 时绑定）。所以 `keepTabStage()` 把旧的 stage 放回原位，只换里面的按钮，并恢复 scrollLeft 和键盘焦点
- **防重复点击按 tab 识别，而不是按按钮元素**：刷新会换掉按钮元素，只用元素判断的话，刷新完成后（实测约 0.9 秒）再点同一个 tab 会被当作「取消」。现在按「Label + types」识别同一个 tab
- 箭头不走 motion.js 的 `data-row-arrow`：motion.js 每次翻一个子元素的宽度，tab 宽度差别很大，每次只翻一个 tab 太慢。这里用 `scrollBy` 每次翻约 80% 可见宽度
- 直接打开带筛选参数的 URL 时，如果选中的 tab 不在可见范围，会把它滚到 tab 行中间（只滚 tab 行，不滚页面）

## 6. GA4

点 tab 选中时（取消时不上报）推送：

```js
{ event: 'ga4Event', event_name: 'select_filter',
  event_parameters: { filter_type: 'Product type', filter_content: '<tab 的 Label>' } }
```

`filter_type` 取筛选组的 label，与侧栏复选框上报的值一致。已补到飞书 GA4 表 sheet3 第 117 行（No.109，2026-12-11），O 列注明「参照 No.35 / No.83 类比，待确认」。

## 7. 上线

- 需要推送：`sections/main-collection.liquid`、`assets/plp.js`、`assets/plp.css`（模板 JSON 里没有 `show_type_tabs` 时用默认值「开」，不需要改模板）
- 后台：生产店（US 店）的元对象定义和元字段已建好；不配元字段的集合会自动用默认模式，**上线后所有集合页都会出现 tab**
- 风险：默认模式的 tab 顺序由 Search & Discovery 里 Product type 筛选的排序设置决定，主题代码改不了
