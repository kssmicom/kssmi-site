---
name: kssmi-search-console
description: 为 KSSMI 网站提交 Google Search Console Sitemap、查询博客 URL 索引状态，或通过浏览器请求普通网页编入索引。用户说提交收录、检查 Google 收录、提交 Sitemap 或 Search Console 对接时使用。
---

# KSSMI Search Console

本 skill 与项目的 `scripts/search-console.mjs` 配套。项目根目录是本文件向上四级目录；先读取该目录适用的 Agent.md。执行前查看 [使用指南](../../../docs/search-console.md)。

## 能力与边界

- Sitemap API：提交或查看 Sitemap。
- URL Inspection API：读取 Google 已知的索引结果；不是实时抓取测试，也不会触发编入索引。
- 普通博客的“请求编入索引”：使用已登录的 Search Console 浏览器界面。不要调用仅限 JobPosting / BroadcastEvent 的 Indexing API，不要使用已废弃的 Sitemap ping。
- 用户仅要求查询时保持只读；用户要求创建工具不等于要求提交。用户已明确要求提交的具体 URL / Sitemap，可直接执行，无须重复索取确认。不要把发布网站、提交 Sitemap 和逐条请求编入索引混为一件事。

## 首先确定资源与范围

在项目根目录运行：

```sh
node scripts/search-console.mjs doctor
node scripts/search-console.mjs plan
# 需要全部翻译时：
node scripts/search-console.mjs plan --all-languages
```

默认资源为 `https://kssmi.com/`；Domain 资源使用 `--site sc-domain:kssmi.com`。调用 `sites` 或查看浏览器资源选择器，按账号真实拥有的资源选择，不把 URL-prefix 与 Domain 名称互换。`plan` 根据当前源码生成生产 URL 清单，不证明页面已部署、可索引或已收录。

## 已配置 API 时

```sh
node scripts/search-console.mjs sites
node scripts/search-console.mjs sitemaps --site sc-domain:kssmi.com
node scripts/search-console.mjs inspect --site sc-domain:kssmi.com --url https://kssmi.com/blog/oem-vs-odm-eyewear/
# 预览提交目标；不会发请求
node scripts/search-console.mjs submit-sitemap --site sc-domain:kssmi.com
# 已有明确提交授权时执行
node scripts/search-console.mjs submit-sitemap --site sc-domain:kssmi.com --execute
```

批量查询用 `inspect --urls-file <JSON>`，接受 URL 数组或 `plan` 的完整 JSON 输出，每次最多 200 条，按序调用，遇到权限、配额或网络错误即停止。大批量任务拆分并尊重配额，不自动循环重试失败请求。

若缺少配置，按指南设置一次 Desktop OAuth 授权，或直接使用下一节浏览器方式。不要要求用户把令牌、客户端密钥或密码发到聊天；不要改用网站公开目录存凭据。所有 API 凭据只放项目 `.gsc-local/`。

## 浏览器方式：提交 Sitemap / 请求网页编入索引

使用当前会话可用的浏览器工具，遵守其使用说明。打开 `https://search.google.com/search-console`，选择正确资源并读取实际界面。

- 提交 Sitemap：进入 Sitemaps，按界面要求填 `sitemap.xml` 或完整 URL，点击提交；读取提交后状态。
- 查询 URL：在网址检查输入完整生产 URL，等结果，记录覆盖状态、上次抓取及 Google 规范网址。若用户要求请求编入索引，先看 robots/noindex、响应、重定向与 canonical；存在明确阻止收录的问题先处理或报告。索引资格不受“分类页满 3 篇”规则直接限制，需看被检查页面自身。
- 请求编入索引：仅对用户指定的页面逐条操作，读取最终提示并记录哪些成功、失败或未处理。不要自动展开为全站所有语言；需全部语言时使用 `plan --all-languages` 清单。已经收录且内容没变的页面无需重复请求。
- 登录、Google 授权、验证码需要用户亲自处理时，先调用浏览器工具提供的交接 API（若有），再说明具体一步。不得绕过验证码或配额。达到配额立即停，保留未处理清单。

## 交付与记录

只报告实际证据，区分“已提交 Sitemap”“已请求编入索引”“Google 已收录”。提交接受不保证收录，也不能承诺日期。查询中断时说明已处理和未处理范围。

一次性 URL 清单、截图和报告存 `Kssmi/tep/<日期>-search-console/`；不要写到软件目录、系统临时目录或网站 public/dist。不要打印凭据或完整敏感 HTTP 响应。连接及提交通常不需要提交 Git、修改网站或部署。
