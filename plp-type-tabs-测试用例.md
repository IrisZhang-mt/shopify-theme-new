本地已验证（临时模板配 3 个图块：tab 在图块下方，PC 间距 50px、移动端 25px）
环境：US 店开发主题 161580155126（本地 9292）　|　分支 `dev/plp-type-tabs`
「本地已验证」= 2026-12-11 用无头 Chrome / curl 在 `/collections/all` 实测通过；「待测」= 需要先配置元字段测试数据。

## A. 默认模式（集合未配置元字段）

| # | 步骤 | 预期 | 状态 |
|---|---|---|---|
| A1 | 打开 `/collections/all` | 标题下方出现 tab，内容和顺序与侧栏「Product type」一致，都不高亮 | 本地已验证（13 个） |
| A2 | 点 tab「Leggings」 | tab 高亮；URL 变成 `?filter.p.product_type=Leggings`；侧栏 Leggings 勾上；商品数量和列表刷新 | 本地已验证（412 → 52） |
| A3 | 再点「Leggings」 | 取消高亮，URL 去掉参数，回到全部商品 | 本地已验证 |
| A4 | A3 后浏览器后退 | 回到 Leggings 状态，tab 高亮，侧栏勾上 | 本地已验证 |
| A5 | 选中「Leggings」后点「Shorts」 | 只有 Shorts 高亮，URL 只剩 Shorts | 本地已验证（Leggings → Shorts，只剩 Shorts，12 个） |
| A6 | 侧栏只勾「Tees & Tops」 | tab「Tees & Tops」高亮 | 本地已验证（URL 直达） |
| A7 | 侧栏勾「Tees & Tops」+「Shorts」 | 所有 tab 都不高亮，商品是两者合计 | 本地已验证（112 个） |
| A8 | 带 `&` 的 type（Tees & Tops、Jackets & Coats） | 点击后筛选正确，URL 参数是 `Tees+%26+Tops` | 本地已验证（URL 为 `Tees+%26+Tops`，100 个） |
| A9 | 先选颜色 Wistaria | 当前颜色下没有商品的 tab 置灰、不可点 | 本地已验证（13 个中 7 个置灰） |
| A10 | 选中 tab 后再勾尺码 / 颜色 | 两者同时生效（交集），tab 保持高亮 | 本地已验证（Tees & Tops + 颜色 Anise Flower → 2 个，tab 保持高亮） |
| A11 | 选中 tab 后点「Clear all」 | tab 取消高亮，所有筛选清空 | 本地已验证 |
| A12 | 选中 tab 后点 View more 加载下一页 | 下一页也是筛选后的商品 | 本地已验证（24 → 48，全部是 Tees & Tops） |
| A13 | 选中 tab → 进商品页 → 返回 | 回到筛选后的列表和原来的滚动位置，tab 高亮 | 本地已验证（返回后 URL、高亮、48 张卡都在；滚动位置 1800 → 1675，由现有返回恢复逻辑按卡片对齐） |
| A14 | 快速双击同一个 tab | 只选中一次，不会选中后又马上取消，GA4 只报一次 | 本地已验证 |
| A15 | 点 tab，刷新完成后 1 秒内再点同一个 tab | 被忽略，保持选中 | 本地已验证（刷新 905ms 后再点，仍选中） |
| A16 | 点 tab 后 1 秒以上再点同一个 tab | 取消选中 | 本地已验证 |
| A17 | 在集合 section 关闭「展示商品分类 tab」 | 使用该模板的集合页都不显示 tab；另一个模板（collection / banner-collection）不受影响 | 本地已验证（临时模板 show_type_tabs=false → 0 个 tab，列表正常；默认模板仍 13 个；临时模板已删除） |

## B. 元字段配置模式（需要运营先给测试集合配置）

建议的测试数据：某个测试集合配置 3 个条目：
- 「Bottoms」= Leggings + Shorts + Pants
- 「Tops」= Tees & Tops
- 「Typo」= leggingz（故意填一个不存在的 type）

| # | 步骤 | 预期 | 状态 |
|---|---|---|---|
| B1 | 打开测试集合 | 只显示配置的 3 个 tab，顺序与元字段列表一致 | 本地已验证（best-sellers：Bottoms / Tops / Typo 与配置顺序一致，163 个） |
| B2 | 后台拖动调整条目顺序后刷新 | tab 顺序跟着变 | 待测 |
| B3 | 点「Bottoms」 | URL 带 3 个 `filter.p.product_type`；商品是三类合计；侧栏三项都勾上；Bottoms 高亮 | 本地已验证（URL 3 个参数，59 个，侧栏三项勾上，Bottoms 高亮） |
| B4 | 再点「Bottoms」 | 取消，三个参数都去掉 | 本地已验证 |
| B5 | 侧栏只勾 Leggings | 所有 tab 都不高亮（Leggings 不等于 Bottoms 的全部 type） | 本地已验证（只勾 Leggings，29 个，无 tab 高亮） |
| B6 | 侧栏勾全 Leggings + Shorts + Pants | Bottoms 高亮 | 本地已验证（三项都勾，Bottoms 高亮） |
| B7 | 「Typo」tab | 置灰、不可点 | 本地已验证（Typo 置灰，data-types 为空） |
| B8 | 配置的 type 大小写和商品不一致（例如填 `leggings`） | 仍能匹配 | 本地已验证（配置 `tees & tops` 匹配到 Tees & Tops，51 个） |
| B9 | 某个条目配了图片 | 图片显示在文字左侧（移动端 26px，PC 36px） | 本地已验证（PC / 移动端截图） |
| B10 | 切换到其他语言（Translate & Adapt 翻译了 Tab 文字） | 显示翻译后的文字，筛选仍正确 | 待测 |
| B11 | 清空元字段 | 回到默认模式 | 待测 |

## C. 样式与端

| # | 检查 | 预期 | 状态 |
|---|---|---|---|
| C1 | PC 1440 | 直角线框，高 56px，字号 15px，间距 12px，**一行**；选中为深色边框 | 本地已验证（截图） |
| C1a | PC 放不下时 | 开始时只显示右箭头；点右箭头翻页，到头后右箭头隐藏、左箭头出现；进度条在 tab 下方 14px，跟着滚动 | 本地已验证（max 388px，一次翻到底） |
| C1b | PC 放得下时（tab 少的集合，或宽屏） | 不显示箭头和进度条 | 本地已验证（2560 宽放得下：箭头和进度条都隐藏） |
| C1c | PC 翻到右边，点一个右侧 tab | 刷新后 tab 行保持在原来的位置，不会跳回最左边 | 本地已验证 |
| C1d | PC 直接打开带最右侧 tab 参数的 URL | 选中的 tab 被滚到可见范围 | 本地已验证（打开 Vests 参数，tab 行自动滚到 388，Vests 在可见范围） |
| C1e | PC 鼠标滚轮 / 触控板在 tab 行上横向滑动 | 可以横滑 | 本地已验证（横向滚轮 +200；纵向滚轮在 tab 行上也转为横滑、页面不滚，与 product-carousel 一致） |
| C2 | 移动端 375 | 单行横向滑动，没有滚动条和箭头；tab 下方 12.6px 有进度条，跟着滑动；选中为深色边框 | 本地已验证（截图） |
| C3 | PC 悬停未选中的 tab | 边框变深；置灰的 tab 悬停无变化 | 本地已验证（边框 #d9dcd5 → 40% 墨色） |
| C4 | 键盘 Tab 键聚焦 | 有聚焦框 | 本地已验证（2px 实线聚焦框） |
| C5 | 集合页有分类图块时 | tab 在图块下方，间距合理 | 本地已验证（临时模板配 3 个图块：tab 在图块下方，PC 间距 50px、移动端 25px） |

## D. GA4

| # | 步骤 | 预期 | 状态 |
|---|---|---|---|
| D1 | 点 tab 选中 | dataLayer 有 `select_filter`，`filter_type: 'Product type'`，`filter_content` 为 Label | 本地已验证 |
| D2 | 点 tab 取消 | 不上报 | 本地已验证 |
| D3 | 元字段配置模式点「Bottoms」 | `filter_content: 'Bottoms'`（多语言下为翻译后的 Label） | 本地已验证（`filter_type: Product type`，`filter_content: Bottoms`） |
