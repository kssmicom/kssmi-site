# Google Search Console 本地工具与 Skill

本工具提交 Sitemap、查询账号资源和 Google 已知的 URL 索引状态。普通博客的“请求编入索引”通过 Search Console 网页完成，配套 skill 会指导浏览器操作。工具不接入网站前端，不会随文章发布自动提交。

入口：`scripts/search-console.mjs`；Skill：`.agents/skills/kssmi-search-console/SKILL.md`。Node.js 24+，无需新增依赖。在网站项目根目录执行命令。可对助手说：“用 kssmi-search-console 检查这三篇博客收录状态”或“提交 KSSMI 的 Sitemap”。若当前会话没有发现新 skill，直接指定上述 SKILL.md 路径即可。

## 无账号配置也能使用

```sh
npm run gsc -- doctor
npm run gsc -- plan
npm run gsc -- plan --all-languages
npm run gsc -- submit-sitemap
```

最后一条只预览，输出 `dryRun: true`，不会发出提交请求。`plan` 读取现有博客源码生成生产 URL，不验证部署或 Google 收录状态。需要提交网页索引请求时，也可先使用已登录 Google 的浏览器，不必开通 API。

## 首次连接 API（一次 Google 授权）

1. 在 [Google Cloud Console](https://console.cloud.google.com/) 选择或建立项目，启用 **Google Search Console API**。
2. 在 Google Auth Platform 配置 OAuth consent screen。若应用处于外部 Testing 状态，把自己加入测试用户。Google 对此模式的 refresh token 通常有七天期限；长期使用需按 Google 要求调整应用发布状态，或到期后重新授权。
3. 建立类型为 **Desktop app** 的 OAuth client，下载 JSON。放到网站项目 `.gsc-local/oauth-client.json`。该目录被 Git 忽略，不能放进 `public/` 或 `dist/`，也不要发到聊天。
4. 运行以下命令，把工具打印的授权链接在本机浏览器打开，亲自选择有 Search Console 资源权限的 Google 账号并授权。工具只监听 `127.0.0.1` 的随机端口，五分钟后超时。

```sh
# 创建目录后，将下载的 Desktop client JSON 放入其中
mkdir -p .gsc-local
# 提交 Sitemap 需要 write scope；仅查询时去掉 --write
npm run gsc -- auth --client .gsc-local/oauth-client.json --write
npm run gsc -- sites
```

macOS/Linux 建议将目录权限设为 700、下载的客户端文件设为 600。工具新写入的令牌文件使用 600，并拒绝符号链接凭据路径。Windows 使用当前账号的私有目录权限。

OAuth 授权只授予 API 范围，不会自动取得站点权限。账号必须已经拥有对应 Search Console 资源的访问权。若只读授权后要提交 Sitemap，重新运行 `auth ... --write`。

## 选择资源、提交与查询

先看 `sites` 的 `siteUrl`，原样传给 `--site`：URL-prefix 示例 `https://kssmi.com/`（保留尾部 `/`）；Domain 示例 `sc-domain:kssmi.com`。省略时默认 URL-prefix，也可仅为本次进程设置 `GSC_SITE_URL`。

```sh
npm run gsc -- sitemaps --site sc-domain:kssmi.com
npm run gsc -- submit-sitemap --site sc-domain:kssmi.com
# 真正向 Google 提交；无需重新部署网站
npm run gsc -- submit-sitemap --site sc-domain:kssmi.com --execute
npm run gsc -- inspect --site sc-domain:kssmi.com --url https://kssmi.com/blog/oem-vs-odm-eyewear/
```

提交默认是 `https://kssmi.com/sitemap.xml`。Google 接受 Sitemap 不等于逐个页面已抓取或已收录。Sitemap 正常更新后通常无需每次发布重新提交；本工具尚未接入 GitHub Actions，也没有后台定时任务。

批量查询可保存 `plan` 输出，再直接传入 `inspect`。重定向 JSON 时用 `node` 原生命令，避免 npm 的命令提示混入 JSON：

```sh
mkdir -p ../tep/search-console
node scripts/search-console.mjs plan --all-languages --site sc-domain:kssmi.com > ../tep/search-console/plan.json
node scripts/search-console.mjs inspect --site sc-domain:kssmi.com --urls-file ../tep/search-console/plan.json > ../tep/search-console/inspection.json
```

实际任务建议把 `search-console` 换为 `<日期>-search-console`。也支持只含字符串 URL 的 JSON 数组。一次最多 200 条，去重后顺序查询；遇到错误即停止，批次不输出不完整的成功 JSON。需保留逐条检查结果时按 URL 分次运行并记录，不能把失败批次误报为全部完成。

## 错误与凭据管理

- 401 / invalid grant：授权过期或被撤销，重新授权。
- 403：检查 API 启用状态、Google 账号资源权限、资源名称与 OAuth 范围。
- 429：达到配额，停止并稍后再试；工具不会持续重试。
- `doctor` 的 `configured` 只证明本地文件结构可读，`sites` 才会验证实际账号访问。
- 令牌只保存在 `.gsc-local/credentials.json`；不会打印在成功或 Google 错误输出中，不应加入 CI、网站产物或聊天。其他电脑需自行授权。不要把整个源码目录作为公开下载包。
- 要断开连接，先在 [Google 账号第三方连接](https://myaccount.google.com/connections) 撤销授权，再删除自己的本地令牌文件；保留其他任务资料。

## 验证与官方能力边界

```sh
npm run test:gsc
```

测试覆盖真实命令的无凭据预览、URL 资源边界、官方请求格式、OAuth PKCE/state、敏感错误脱敏、私有凭据路径及博客清单。网络使用模拟响应；通过这些测试不代表已完成真实 Google 账号连接。

- [Sitemap 提交 API](https://developers.google.com/webmaster-tools/v1/sitemaps/submit)：PUT 提交 Sitemap。
- [URL Inspection API](https://developers.google.com/webmaster-tools/v1/urlInspection.index/inspect)：只能查询索引中已知版本，不能发起实时测试或请求编入索引。
- [Desktop OAuth 与 loopback 授权](https://developers.google.com/identity/protocols/oauth2/native-app)：本地授权使用 PKCE 和 state，不收集 Google 密码。
- [OAuth token 到期规则](https://developers.google.com/identity/protocols/oauth2#expiration)：外部 Testing 应用的授权期限。
- [Indexing API 使用范围](https://developers.google.com/search/apis/indexing-api/v3/using-api)：仅用于符合要求的 JobPosting 或 BroadcastEvent 页面，普通博客不可用。
