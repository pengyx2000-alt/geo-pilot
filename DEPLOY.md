# 部署到 Vercel

这个应用需要 Node 服务器和 Postgres。GitHub 只保存代码，网站由 Vercel 运行。

## 1. 用 GitHub 登录 Vercel

1. 打开 [https://vercel.com/signup](https://vercel.com/signup)
2. 选择 Continue with GitHub，授权账号 `pengyx2000-alt`
3. 如果仓库是私有的，授权 Vercel 读取 `geo-pilot`

## 2. 导入项目

1. 打开 [https://vercel.com/new](https://vercel.com/new)
2. 导入 `pengyx2000-alt/geo-pilot`
3. Framework 保持 Next.js
4. 先不要急着点 Deploy。先做下一步，把数据库连上

## 3. 创建数据库

1. 在 Vercel 项目里打开 Storage
2. Create Database，选择 Neon
3. 区域选离访客近的，例如 Singapore 或 Tokyo
4. 连接到这个项目，勾选 Production 和 Preview
5. 确认环境变量里已经有 `DATABASE_URL` 和 `DATABASE_URL_UNPOOLED`

没有这两项时，注册和诊断都无法保存。

## 4. 部署

1. 回到 Deployments，点 Deploy，或对最新提交点 Redeploy
2. 等状态变成 Ready
3. 打开 Vercel 给出的 `https://xxxx.vercel.app`
4. 立刻注册第一个账号。第一个注册的人是管理员
5. 用这个账号登录，输入一个公开网址，确认能出诊断结果

用无痕窗口再打开一次，确认不登录也能看到首页和注册页。

## 5. 购买并绑定域名

Vercel 不负责替你注册域名。先在域名注册商购买，例如阿里云、腾讯云、Cloudflare 或 Namecheap。

1. 买好域名后，打开 Vercel 项目的 Settings，再打开 Domains
2. 添加你的域名，例如 `example.com`，再添加 `www.example.com`
3. 按页面上给出的记录，到注册商的 DNS 里添加
   - 根域名通常是一条 A 记录
   - `www` 通常是一条 CNAME
4. 记录值以 Vercel 当时显示的为准，不要照抄别人的 IP
5. 等状态变成 Valid。证书一般会在几分钟内自动签发
6. 用 `https://你的域名` 打开，确认还是这个应用

## 6. 上线后要做的配置

1. 管理员登录后打开「AI 设置」
2. 填写诊断用的 API 地址、模型名和 API Key
3. 如需引用监测，再分别配置 ChatGPT、Perplexity、Gemini、Claude、豆包、DeepSeek、Kimi、通义千问、腾讯元宝。没有密钥的引擎会显示未配置
4. 客户网站上的追踪代码，要换成你的正式域名，例如 `https://你的域名/tracker.js`
5. 如需定时复测，在 Vercel 项目环境变量中新增 `CRON_SECRET`，填一段足够长的随机字符串。仓库里的 `vercel.json` 会每天请求一次 `/api/cron/citations`。Vercel 会带上 `Authorization: Bearer` 和这个密钥。没有这项配置时，定时接口不会运行，手动探测不受影响。每个项目的复测间隔至少 24 小时，每次最多 6 个问题、3 个引擎

## 注意

- 商用请使用 Vercel Pro。Hobby 方案面向非商业用途
- 引用监测会连续询问多个引擎，一次运行可能接近几分钟
- 不要把数据库连接串或 API Key 发到聊天里，也不要写进代码
