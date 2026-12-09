# A/B 测试（Shopify Rollouts）数据区分：主题标识 开发说明

> 适用场景：用 Shopify 后台「市场 → 发布（Rollouts）」做主题对主题的实验，
> 对照组 = 线上主题，测试组 = 另一份主题，按流量比例分流。
> 本文说明怎么在 GA4 里把两组访客的数据分开看。
> 首个使用场景：PDP 尺码不预选（分支 `dev/pdp_size`）测试完成后上 A/B。

## 一、方案概述

- **不用手动开关**（例如全局设置"是否为 A/B 版本 true/false"）。原因：
  复制主题时开关会跟着被复制，实验结束后胜出版本发布上线时开关也
  还在，很容易标错；而且 true/false 区分不了不同时期的多次实验。
- **改为自动带上主题 ID 和主题角色**：每个页面把两个公共参数推进
  dataLayer，**不需要任何配置**：
  - `theme_role`：线上发布的主题是 `main`，草稿主题是 `unpublished`。
    实验期间对照组 = 线上主题（`main`），测试组 = 草稿主题
    （`unpublished`）。**看报表时用这个**，不用查表就知道是哪一组。
  - `theme_id`：主题的数字 ID，用于精确核对。
- **为什么要两个参数**：线上主题的 ID 不固定。运营每次发版都是从线上
  复制一份主题、改好配置再发布，所以线上主题和测试组主题的 ID 每次
  都会变，只看 ID 会积累一串没有含义的数字。`theme_role` 不随 ID
  变化，`theme_id` 用来排查具体是哪套主题。
- **结账页单独处理**：begin_checkout / add_shipping_info /
  add_payment_info / purchase 这 4 个事件来自后台的 Checkout Custom
  Pixel，结账页不经过主题，拿不到主题里推送的参数。所以主题同时写一个
  cookie `mt_theme`（值为 `主题ID:角色`，例如 `161580155126:main`），
  由 Pixel 读取后补上 `theme_id` 和 `theme_role`。
- **对照关系记在飞书实验卡里**：每次实验记录"实验名、对照组主题 ID、
  测试组主题 ID、起止日期、主指标"，看数据时按这张表把主题 ID 对应
  成对照组 / 测试组。

数据链路：

```
店面页面（主题）                         结账页（Custom Pixel，沙盒）
dataLayer.push({ theme_id,              browser.cookie.get('mt_theme')
                 theme_role })     ──▶   dataLayer.push({ theme_id, theme_role })
document.cookie = mt_theme=<id>:<role>
        │                                        │
        └──────────── 同一个 GTM 容器 ───────────┘
                           │
          GA4 所有事件带 theme_id（事件级自定义维度）
```

## 二、主题代码改动（已完成）

文件：`layout/theme.liquid`（全局 GTM 初始化那段，原本已经推送
`login_status` / `content_group` 两个公共参数）

```liquid
window.dataLayer.push({
  {% if customer %}'user_id': "{{ customer.id }}",{% endif %}
  'login_status': {{ login_status | json }},
  'content_group': {{ content_group | json }},
  'theme_id': "{{ theme.id }}",                     // 新增
  'theme_role': "{{ theme.role }}"                  // 新增
});
// 新增：给结账页的 Custom Pixel 读
document.cookie = 'mt_theme={{ theme.id }}:{{ theme.role }}; path=/; max-age=2592000; SameSite=Lax';
```

- `theme_id` 用字符串传（例如 `"161580155126"`），GA4 维度是字符串，
  避免数字格式问题。
- `theme_role` 取值：`main`（线上发布的主题）/ `unpublished`（草稿主题）。
  **待确认**：测试组主题在 Rollouts 实验中展示给访客时，role 是否为
  `unpublished`，需要实验开始首日确认（见第六节）。如果不是，退回用
  `theme_id` + 飞书实验卡对照。
- 运营用预览链接查看草稿主题时，role 也是 `unpublished`，会混进测试组，
  需要靠 GA4 内部流量过滤排除（见第五节）。
- cookie 每次打开页面都会重写，所以始终是**访客最近一次看到的主题**；
  有效期 30 天，`path=/`，对整个主域名生效（结账页
  `moodytiger.com/checkouts/...` 同域名，可以读到）。
- 推送放在 GTM 加载之前，GA4 配置标签触发时已经能读到这个值。
- **两套主题都要包含这段代码**：Rollouts 实验开始前，对照组（线上主题）
  和测试组主题都要已经发布了这次改动，否则对照组没有 `theme_id`。
  建议先合入 main 并随下一次正常发版上线，再开实验。

## 三、Custom Pixel 改动（店铺级，需在后台手动改）

位置：Shopify 后台 → 设置 → 客户事件（Customer events）→ 现有的
"GA4 Checkout Events" Custom Pixel。

> 后台代码已复制到仓库根目录 `custom_pixel.js` 并按本节修改完成
> （2026-12-08）。实际实现是在统一的推送函数 `pushGa4Event` 里等待
> cookie 读取完成，效果与下面"每个回调包一层"相同；另加了 try/catch
> 兜底，`browser.cookie` 异常时不影响 purchase 等事件。部署时把整个
> 文件内容粘贴到后台覆盖原代码。下面保留原始思路说明。

修改思路：Pixel 初始化时读取 cookie，**先把 `theme_id` 推进 Pixel 自己
的 dataLayer，再发各个事件**。因为 `browser.cookie.get` 是异步的，各事件
的推送要等它完成后再执行，否则第一条事件可能先发出去、没带上
`theme_id`。

在 Pixel 代码里、GTM 加载之后、第一个 `analytics.subscribe` 之前加：

```js
// A/B（Rollouts）分组标识：读取主题写入的 mt_theme cookie
// cookie 值格式：主题ID:角色，例如 161580155126:main
const themeReady = browser.cookie
  .get('mt_theme')
  .then(function (value) {
    if (!value) return;
    const parts = String(value).split(':');
    window.dataLayer.push({
      theme_id: parts[0] || '',
      theme_role: parts[1] || '',
    });
  })
  .catch(function () {});
```

然后把每个 `analytics.subscribe(...)` 回调里的推送包一层：

```js
analytics.subscribe('checkout_started', function (event) {
  themeReady.then(function () {
    // ……原来的 dataLayer.push({ event_parameters: null }) / push({ event: 'ga4Event', ... }) 原样放这里
  });
});
```

4 个事件（`checkout_started` / `checkout_shipping_info_submitted` /
`payment_info_submitted` / `checkout_completed`）都要这样处理。
**这一步不需要发布主题**，保存 Pixel 后立即对所有主题的结账流程生效。

## 四、GTM 配置

容器：`GTM-N5N9PJ72`（主题和 Pixel 用的是同一个容器，配置一次两边都生效）

1. **新建 2 个变量**
   - 变量 → 用户定义的变量 → 新建 → 类型「数据层变量」，数据层版本：版本 2
   - 变量 1：数据层变量名称 `theme_id`，变量名建议 `DLV - theme_id`
   - 变量 2：数据层变量名称 `theme_role`，变量名建议 `DLV - theme_role`
2. **把它们加成所有 GA4 事件的公共参数**
   - **照 `login_status` 现在的配置方式做**（它就是同一类公共参数，
     放在同一处）：
     - 如果 `login_status` 配在 Google 代码（Google tag）的「共享事件设置 /
       配置参数」里：在同一处加两行，`theme_id` = `{{DLV - theme_id}}`，
       `theme_role` = `{{DLV - theme_role}}`。
     - 如果配在「事件设置变量」（Event Settings Variable）里：在该变量
       里加同样的两行。
     - 如果是在每个 GA4 事件代码里单独加的：每个都要加，包括 Pixel
       那边用到的事件代码。
   - 目标：**所有** GA4 事件（含 page_view、view_item、add_to_cart、
     begin_checkout、purchase 等）都带 `theme_id` 和 `theme_role`。
3. **预览验证**（见第六节）通过后再提交并发布 GTM 版本，版本说明写
   "新增公共参数 theme_id / theme_role（A/B 主题标识）"。

## 五、GA4 配置

1. **注册 2 个自定义维度**（管理 → 数据显示 → 自定义定义 → 创建自定义维度）

   | 维度名称 | 范围 | 事件参数 | 说明 |
   |---|---|---|---|
   | `Theme Role` | 事件 | `theme_role` | main = 线上主题（对照组），unpublished = 草稿主题（测试组） |
   | `Theme ID` | 事件 | `theme_id` | 主题数字 ID，每次发版都会变，对照关系见飞书实验卡 |

2. **必须在实验开始前注册**。GA4 自定义维度**不回溯**，注册之前的数据
   查不到这个维度。建议 GTM 发布当天就注册。
3. **内部流量过滤**（如果还没设置）：管理 → 数据流 → 配置代码设置 →
   定义内部流量，把公司办公网 IP 加进去，再到「数据过滤器」把
   Internal Traffic 过滤器设为「有效」。原因：运营用预览链接查看测试
   主题时，带的也是测试主题的 ID，会混进测试组数据。
4. 按 GA4 埋点约定，在飞书 GA4 埋点表 sheet3 末尾补一行
   （公共参数 `theme_id`、`theme_role`）。

## 六、验证方法

### 主题（店面）

- [ ] 打开线上页面，控制台输入 `dataLayer[0]`：应包含
      `theme_id: "<线上主题 ID>"`、`theme_role: "main"`
- [ ] 控制台输入 `document.cookie`：应包含 `mt_theme=<同一个 ID>:main`
- [ ] 用预览链接打开草稿主题：`theme_id` 变成草稿主题的 ID，
      `theme_role` 为 `unpublished`，cookie 同步变化

### GTM / GA4

- [ ] GTM 预览模式连接店铺域名，任选几个事件（page_view、view_item、
      add_to_cart），在 Tag Assistant 里查看 GA4 请求参数，带有
      `theme_id`、`theme_role`（或 `ep.theme_id`、`ep.theme_role`）
- [ ] 走一遍完整下单流程（加购 → 结账 → 填地址 → 付款 → 下单，测试
      网关下单方法见 GA4 埋点验证清单的 No.58-61 一节），4 个结账事件
      都带 `theme_id`、`theme_role`，且值与店面页面上的一致
- [ ] GA4 DebugView 中同样能看到这两个参数

### Rollouts 实验开始后（首日）

- [ ] GA4 实时报告按 `Theme ID` 拆分，两个主题 ID 都出现，用户数比例
      接近实验设定（例如 50/50）。这一步用来确认 Rollouts 分到测试组的
      访客页面上带的确实是测试组主题 ID（**目前是推测，预览链接不能
      代替这一步**）
- [ ] 同时按 `Theme Role` 拆分：测试组主题 ID 对应的 role 应为
      `unpublished`、线上主题为 `main`。**如果测试组显示的不是
      `unpublished`，报表就不能用 `Theme Role` 区分，改用 `Theme ID`
      + 飞书实验卡**

## 七、实验结束后怎么看数据

| 数据来源 | 看什么 | 说明 |
|---|---|---|
| Rollouts 后台分析 | 整体转化率、订单、收入 | Shopify 自己按分组统计，包含结账环节，是"哪个版本整体更好"的主要依据 |
| GA4 按 `Theme Role` 拆分（`Theme ID` 核对） | 具体环节：PDP 加购率、尺码提示出现后的加购率等 | 局部改动的效果在 Rollouts 整站口径里会被稀释，在这里看 |
| 两边对账 | 两组人数比例 | GA4 和 Rollouts 两组人数比例都应接近设定值；明显偏离说明分流或埋点有问题，结论作废 |

GA4 里看数据时**必须做的筛选**：

1. **只看参与实验的市场**：按国家筛到 Rollouts「资格」里选的市场。
   没参与实验的市场全部看线上主题，会混进对照组。
2. **排除疑似机器人流量**：美国 × 桌面 × Direct × Chrome 那批异常流量
   （"已到达结账"虚高问题），先排除再比较。
3. **排除内部流量**：见第五节第 3 点。
4. **显著性检验 GA4 不做**：把两组的用户数、转化数导出来另外计算，
   不要只看两个百分比的高低。
5. **时间**：至少跑满 2 个完整自然周，中途不看结果、不提前停。

## 八、已知限制与风险

- **Consent / Pandectes**：主题首行加载了 Pandectes 隐私同意管理。
  `mt_theme` 只存主题 ID，不含个人信息，按功能性 cookie 处理；但如果
  Pandectes 配置了自动清理未分类的 cookie，需要在 Pandectes 后台把
  `mt_theme` 登记为"必要/功能性"，否则欧盟等地区结账事件可能读不到
  `theme_id`。上线后在欧盟市场抽查一次。
- **结账前清过 cookie 或跨设备**：这类访客的结账事件没有 `theme_id`，
  属于少量缺失，分析时作为"(not set)"单独看，不计入任何一组。
- **cookie 值格式**：`主题ID:角色`。以后如果要在 cookie 里加别的字段，
  Pixel 里的拆分逻辑要同步改。
- **实验期间冻结"复制再发布"**：线上主题 ID 每次发版都会变。如果实验
  期间运营又从线上复制一份主题改完发布，对照组的主题 ID 就会中途改变，
  Rollouts 实验本身是否会因此中断或失效**未验证**。规则：实验期间
  配置改动直接在当前线上主题上做，不走复制发布；确实必须发版时，在
  飞书实验卡里记下新 ID 和切换时间，这段时间的数据单独判断。
- **实验期间两套主题都要同步修 bug**：Rollouts 实验期间，线上主题的
  热修复也要同步到测试组主题，否则两组差异就不只是这次要测的改动。
- **实验结束、胜出版本发布后**：主题 ID 的含义自然变成"线上主题"，
  不需要改代码；飞书实验卡里记下实验结束日期即可。

## 九、改动清单

| 位置 | 改动 | 谁来做 |
|---|---|---|
| `layout/theme.liquid` | dataLayer 公共参数加 `theme_id`、`theme_role`；写 cookie `mt_theme` | 研发（已完成，分支 `dev/pdp_size`） |
| Shopify 后台 Custom Pixel | 读 `mt_theme`，结账事件补 `theme_id`、`theme_role` | 研发（后台手动改） |
| GTM | 新建 2 个数据层变量，加成所有 GA4 事件的公共参数 | 负责 GTM 的同事 |
| GA4 | 注册事件级自定义维度 `Theme Role`、`Theme ID`；设置内部流量过滤 | 负责 GA4 的同事 |
| 飞书 | GA4 埋点表补行；每次实验建实验卡 | 研发 / 运营 |
