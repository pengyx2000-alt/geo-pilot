import * as cheerio from "cheerio";
import { safeFetch, safeFetchOptional, parsePublicHttpUrl, SafeFetchError, type SafeResponse } from "../ssrf";
import { buildDrafts } from "./drafts";
import { evaluateRobots, SEARCH_CRAWLERS } from "./robots";
import type { CategoryScore, DiagnosedPage, DiagnosisResult, Finding, PageFacts, Severity } from "./types";

const CATEGORIES = [
  { id: "crawl", name: "抓取", weight: 45 },
  { id: "index", name: "收录", weight: 0 },
  { id: "content", name: "内容", weight: 55 },
  { id: "advice", name: "建议", weight: 0 },
] as const;

const ROLE_PATTERNS: { role: string; pattern: RegExp }[] = [
  { role: "公司介绍", pattern: /关于|公司介绍|about|company|简介/i },
  { role: "产品", pattern: /产品|product|型号/i },
  { role: "服务", pattern: /服务|service|解决方案/i },
  { role: "案例", pattern: /案例|客户|case|success/i },
  { role: "FAQ", pattern: /faq|常见问题|问答/i },
  { role: "文章", pattern: /文章|资讯|博客|blog|news|指南/i },
];

function gradeOf(score: number): string {
  if (score >= 90) return "问题较少";
  if (score >= 75) return "仍有待修项";
  if (score >= 60) return "需要整改";
  return "优先整改";
}

function textOf($: cheerio.CheerioAPI, selector: string): string {
  return $(selector).first().text().replace(/\s+/g, " ").trim();
}

function attr($: cheerio.CheerioAPI, selector: string, name: string): string {
  return ($(selector).first().attr(name) ?? "").trim();
}

function collectSchema(raw: string): { types: string[]; valid: boolean } {
  const types = new Set<string>();
  const visit = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    const record = node as Record<string, unknown>;
    const type = record["@type"];
    if (typeof type === "string") types.add(type);
    if (Array.isArray(type)) type.forEach((item) => typeof item === "string" && types.add(item));
    if (record["@graph"]) visit(record["@graph"]);
  };
  try {
    visit(JSON.parse(raw));
    return { types: [...types], valid: true };
  } catch {
    return { types: [], valid: false };
  }
}

function visibleText($: cheerio.CheerioAPI): string {
  const clone = cheerio.load($.html());
  clone("script, style, noscript, svg, iframe").remove();
  return clone("body").text().replace(/\s+/g, " ").trim();
}

function countWords(text: string): number {
  const cjk = text.match(/[\u4e00-\u9fff]/g)?.length ?? 0;
  const latin = text.replace(/[\u4e00-\u9fff]/g, " ").split(/\s+/).filter(Boolean).length;
  return cjk + latin;
}

function sameHost(a: string, b: string): boolean {
  try {
    return new URL(a).hostname.replace(/^www\./, "") === new URL(b).hostname.replace(/^www\./, "");
  } catch {
    return false;
  }
}

function add(
  findings: Finding[],
  category: string,
  severity: Severity,
  id: string,
  title: string,
  detail: string,
  fix: string,
) {
  if (findings.some((item) => item.id === id)) return;
  const categoryName = CATEGORIES.find((item) => item.id === category)?.name ?? category;
  findings.push({ id, category, categoryName, severity, title, detail, fix });
}

function scoreCategories(findings: Finding[]): CategoryScore[] {
  const penalty: Record<Severity, number> = { critical: 30, high: 18, medium: 8, low: 3 };
  return CATEGORIES.map((category) => {
    const related = findings.filter((item) => item.category === category.id);
    const scoring = category.weight > 0;
    const lost = scoring ? related.reduce((sum, item) => sum + penalty[item.severity], 0) : 0;
    const score = Math.max(0, 100 - lost);
    const summary = !scoring
      ? related.length === 0
        ? "这一项只作提示，不计入综合分。"
        : `有 ${related.length} 条提示，不计入综合分。`
      : related.length === 0
        ? "这一项暂未发现需要优先处理的问题。"
        : `发现 ${related.length} 个问题。扣分：严重 30、高 18、中 8、低 3，最低 0 分。`;
    return { id: category.id, name: category.name, score, weight: category.weight, summary };
  });
}

function overallOf(categories: CategoryScore[]): number {
  const scored = categories.filter((item) => item.weight > 0);
  const totalWeight = scored.reduce((sum, item) => sum + item.weight, 0);
  const weighted = scored.reduce((sum, item) => sum + item.score * item.weight, 0);
  return Math.round(weighted / totalWeight);
}

function roleOf(url: string, title: string): string {
  const path = (() => {
    try {
      return new URL(url).pathname;
    } catch {
      return url;
    }
  })();
  if (path === "/" || path === "") return "首页";
  const haystack = `${path} ${title}`;
  return ROLE_PATTERNS.find((item) => item.pattern.test(haystack))?.role ?? "其他页面";
}

function looksCaptcha(body: string): boolean {
  return /captcha|验证码|cf-challenge|attention required|人机验证|access denied/i.test(body.slice(0, 4000));
}

function looksLoginWall($: cheerio.CheerioAPI, text: string): boolean {
  if ($('input[type="password"]').length > 0) return true;
  return /请先登录|登录后查看|需要登录|sign in to continue|login required/i.test(text.slice(0, 1500));
}

function canonicalMismatch(canonical: string, finalUrl: string): boolean {
  if (!canonical) return false;
  try {
    const target = new URL(canonical, finalUrl);
    const current = new URL(finalUrl);
    const clean = (url: URL) => `${url.hostname.replace(/^www\./, "")}${url.pathname.replace(/\/$/, "") || "/"}`;
    return clean(target) !== clean(current);
  } catch {
    return true;
  }
}

function discoverLinks(html: string, baseUrl: string): { url: string; role: string }[] {
  const $ = cheerio.load(html);
  const found: { url: string; role: string }[] = [];
  const seen = new Set<string>();
  $("a[href]").each((_, el) => {
    const href = $(el).attr("href") ?? "";
    const label = $(el).text().replace(/\s+/g, " ").trim();
    if (!href || href.startsWith("#") || href.startsWith("javascript:") || href.startsWith("mailto:")) return;
    try {
      const absolute = new URL(href, baseUrl);
      absolute.hash = "";
      if (!sameHost(absolute.toString(), baseUrl)) return;
      const role = roleOf(absolute.toString(), label);
      if (role === "其他页面" || role === "首页") return;
      const key = absolute.toString();
      if (seen.has(key)) return;
      seen.add(key);
      found.push({ url: key, role });
    } catch {
      // Ignore malformed links.
    }
  });
  const picked: { url: string; role: string }[] = [];
  for (const role of ["公司介绍", "产品", "服务", "案例", "FAQ"]) {
    const match = found.find((item) => item.role === role);
    if (match) picked.push(match);
  }
  return picked;
}

function emptyFacts(status: number, https: boolean): PageFacts {
  return {
    title: "",
    description: "",
    canonical: "",
    lang: "",
    h1: [],
    headings: [],
    wordCount: 0,
    textExcerpt: "",
    schemaTypes: [],
    internalLinks: 0,
    externalLinks: 0,
    hasFaq: false,
    hasAuthor: false,
    hasDate: false,
    jsRenderedLikely: false,
    robotsBlocked: [],
    robotsAllowed: [],
    llmsTxtFound: false,
    status,
    https,
  };
}

function unreachableResult(url: string, message: string): DiagnosisResult {
  const findings: Finding[] = [];
  add(
    findings,
    "crawl",
    "critical",
    "page-unreachable",
    "页面打不开",
    message,
    "先用无痕窗口打开该地址，核对域名解析、HTTPS 证书和服务器是否返回页面。打不开时，后面的收录和内容检查都无法成立。",
  );
  const categories = scoreCategories(findings);
  return {
    url,
    finalUrl: url,
    fetchedAt: new Date().toISOString(),
    overallScore: overallOf(categories),
    grade: gradeOf(overallOf(categories)),
    categories,
    findings,
    facts: emptyFacts(0, url.startsWith("https://")),
    ai: null,
    aiStatus: "disabled",
    aiMessage: "尚未配置 AI，当前结果来自规则诊断。",
    pages: [],
    fixOrder: [{ step: 1, title: "先修打不开的页面", items: ["页面打不开"] }],
    scoreRules: scoreRules(),
    scoreNote: "综合分只反映本次抓取和内容检查，不是引用效果，也不代表 AI 已经推荐或引用了这个网站。",
    indexNotes: ["收录是否成功，需要到百度搜索资源平台、Google Search Console 和 Bing 网站管理员工具确认。site: 搜索不能当作完整结论。"],
    domain: safeDomain(url),
  };
}

function scoreRules(): string[] {
  return [
    "综合分 = 抓取分 × 45% + 内容分 × 55%。收录提示、结构化数据、llms.txt 和训练爬虫限制不扣分。",
    "每个计分问题按严重程度扣分：严重 30、高 18、中 8、低 3，单项最低 0 分。",
    "搜索爬虫被 robots.txt、验证码、403 或 429 拦住会计入抓取问题。GPTBot、ClaudeBot、Google-Extended 被拦只说明限制训练，不扣分。",
    "这个分数不是引用效果。AI 有没有提到、推荐或引用官网，要看引用监测。",
  ];
}

function safeDomain(raw: string): string {
  try {
    return new URL(raw.includes("://") ? raw : `https://${raw}`).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function inspectHtml(page: SafeResponse) {
  const $ = cheerio.load(page.body);
  const title = textOf($, "title") || attr($, 'meta[property="og:title"]', "content");
  const bodyText = visibleText($);
  const wordCount = countWords(bodyText);
  const scriptCount = $("script").length;
  const rootEmpty = ["#root", "#app", "#__next", "#__nuxt"].some((selector) => {
    const node = $(selector);
    return node.length > 0 && node.text().replace(/\s+/g, "").length < 40;
  });
  const jsRenderedLikely = wordCount < 80 && (scriptCount >= 3 || rootEmpty);
  return { $, title, bodyText, wordCount, jsRenderedLikely };
}

function checkContentFacts(role: string, text: string, findings: Finding[], pageUrl: string) {
  const idBase = role;
  if (role === "公司介绍" || role === "首页") {
    const missing = [
      !/有限公司|股份|集团|公司/.test(text) ? "工商或对外主体名称" : "",
      !/20\d{2}|19\d{2}|成立/.test(text) ? "成立年份" : "",
      !/地址|位于|工厂|办公/.test(text) ? "办公或工厂地址" : "",
      !/服务|覆盖|地区|全国|省|市/.test(text) ? "服务区域" : "",
    ].filter(Boolean);
    if (missing.length >= 2) {
      add(
        findings,
        "content",
        "medium",
        `facts-about-${idBase}`,
        `${role}缺少可核对的公司事实`,
        `${pageUrl} 没有清楚写出：${missing.join("、")}。`,
        "在公司介绍页写清工商注册全称、对外品牌名及归属关系、主营业务、成立年份、实际办公或工厂地址、服务区域，以及带有效期和核查途径的资质。公司名和品牌名不一致时要写明关系。",
      );
    }
  }
  if (role === "产品") {
    const hasUnit = /\d+(?:\.\d+)?\s*(?:mm|cm|m|kg|g|kW|W|V|A|%|℃|MPa)/i.test(text);
    const hasScene = /适用|场景|用于|工况/.test(text);
    const hasLimit = /不适用|不支持|限制|边界|定制/.test(text);
    if (!hasUnit || !hasScene) {
      add(
        findings,
        "content",
        "medium",
        "facts-product",
        "产品页缺少参数或适用条件",
        `${pageUrl} 没有同时看到带单位的参数和适用场景。`,
        "主力型号单独成页，写清产品定位、适用场景、带计量单位和测试条件的参数、可选配置，以及明确不适用范围。不要只堆数字，每个数字都要有单位和条件。",
      );
    } else if (!hasLimit) {
      add(
        findings,
        "content",
        "low",
        "facts-product-limit",
        "产品页没有写清不适用边界",
        `${pageUrl} 已有参数和场景，但没有看到不适用或定制边界。`,
        "补充可选配置、定制项和不适用边界，并写明询价或试样需要客户准备哪些资料。",
      );
    }
  }
  if (role === "服务") {
    const missing = [
      !/客户|适用于|面向/.test(text) ? "适用客户" : "",
      !/地区|城市|区域|全国/.test(text) ? "覆盖地区" : "",
      !/交付|验收|售后|维保|保修/.test(text) ? "交付或售后" : "",
    ].filter(Boolean);
    if (missing.length > 0) {
      add(
        findings,
        "content",
        "medium",
        "facts-service",
        "服务页事实不完整",
        `${pageUrl} 缺少：${missing.join("、")}。`,
        "写清适用客户、覆盖地区、交付环节、验收标准和售后维保。能标价就给区间；不能标价就列出决定报价的变量，以及客户要准备哪些资料。",
      );
    }
  }
  if (role === "案例") {
    const missing = [
      !/问题|痛点|需求/.test(text) ? "客户原问题" : "",
      !/方案|配置|实施/.test(text) ? "实际方案" : "",
      !/结果|验收|效果|交付/.test(text) ? "可公开结果" : "",
    ].filter(Boolean);
    if (missing.length > 0) {
      add(
        findings,
        "content",
        "medium",
        "facts-case",
        "案例页没有把过程和结果写清",
        `${pageUrl} 缺少：${missing.join("、")}。`,
        "按客户原痛点、约束与验收目标、实际方案、交付过程和可公开结果来写。数据要标明时间和测量条件。没有授权的客户名不要公开，也不要编造未核对的数字。",
      );
    }
  }
  if (role === "文章") {
    if (countWords(text) < 200 || !/[。！？]/.test(text)) {
      add(
        findings,
        "content",
        "low",
        "facts-article",
        "文章没有把问题答清楚",
        `${pageUrl} 正文偏短，或缺少完整句子。`,
        "文章先回答一个具体问题，第一段给出结论，再补条件、步骤和依据。不要为了显得专业而堆砌没有出处的数字。",
      );
    }
  }
  const numbers = text.match(/\d+(?:\.\d+)?/g) ?? [];
  const numberedWithUnit = text.match(/\d+(?:\.\d+)?\s*(?:mm|cm|m|kg|g|kW|W|V|A|%|℃|年|月|人|台|套)/gi) ?? [];
  if (numbers.length >= 12 && numberedWithUnit.length < numbers.length / 3) {
    add(
      findings,
      "content",
      "low",
      `number-stack-${role}`,
      "数字较多但缺少单位或条件",
      `${pageUrl} 出现较多数字，其中带单位或条件的比例偏低。`,
      "保留能核对的参数，并给每个数字补上单位、测试条件和时间。不要为了显得具体而堆砌没有条件的数字。",
    );
  }
}

export async function diagnoseUrl(rawUrl: string, extraUrls: string[] = []): Promise<DiagnosisResult> {
  const input = parsePublicHttpUrl(rawUrl.includes("://") ? rawUrl : `https://${rawUrl}`);
  let page: SafeResponse;
  try {
    page = await safeFetch(input.toString());
  } catch (error) {
    if (error instanceof SafeFetchError && /内网|本机|格式|端口|账号/.test(error.message)) throw error;
    return unreachableResult(input.toString(), error instanceof Error ? error.message : "无法访问该网址");
  }

  const finalUrl = page.url;
  const origin = new URL(finalUrl).origin;
  const pagePath = new URL(finalUrl).pathname || "/";
  const findings: Finding[] = [];
  const pages: DiagnosedPage[] = [];

  if (page.status === 401 || page.status === 403 || page.status === 429 || page.status >= 500) {
    const label = page.status === 429 ? "访问被限流" : page.status >= 500 ? "服务器出错" : "访问被拒绝";
    add(
      findings,
      "crawl",
      "critical",
      "page-http-error",
      `页面返回 ${page.status}，${label}`,
      `诊断地址返回状态码 ${page.status}。普通浏览器和搜索爬虫都可能读不到正文。`,
      page.status === 429
        ? "检查 CDN、防火墙和源站限流。先确认公开页对正常访问和搜索爬虫返回 200，再复测。429 表示请求过多，需要放宽公开页限制，同时保留后台防护。"
        : page.status >= 500
          ? "先查看源站和回源日志，修复 5xx 或超时。页面恢复 200 并返回正文后，再重新诊断。"
          : "检查是否被登录、鉴权或防火墙拦截。公开介绍页应允许未登录访问；后台和客户资料继续用登录保护。",
    );
  } else if (page.status >= 400) {
    add(
      findings,
      "crawl",
      "critical",
      "page-http-error",
      `页面返回 ${page.status}`,
      `诊断地址返回状态码 ${page.status}，正文可能不存在或已下线。`,
      "确认对外链接指向仍在使用的页面。已经下线且没有替代页时返回 404 或 410；改版后的旧地址用 301 指到对应新页，不要全部跳回首页。",
    );
  }

  const looksHtml = /html|xml/i.test(page.contentType) || /<html|<body|<title/i.test(page.body.slice(0, 2000));
  const htmlReady = looksHtml && page.body.length > 0;
  const inspected = htmlReady ? inspectHtml(page) : null;
  const $ = inspected?.$ ?? cheerio.load("<html><body></body></html>");
  const title = inspected?.title ?? "";
  const bodyText = inspected?.bodyText ?? "";
  const wordCount = inspected?.wordCount ?? 0;
  const jsRenderedLikely = inspected?.jsRenderedLikely ?? false;

  pages.push({
    url: finalUrl,
    role: roleOf(finalUrl, title),
    status: page.status,
    title,
    wordCount,
  });

  const [robots, sitemap, llms, llmsWellKnown] = await Promise.all([
    safeFetchOptional(`${origin}/robots.txt`),
    safeFetchOptional(`${origin}/sitemap.xml`),
    safeFetchOptional(`${origin}/llms.txt`),
    safeFetchOptional(`${origin}/.well-known/llms.txt`),
  ]);
  const robotsEval = evaluateRobots(robots?.body ?? null, pagePath);

  if (page.status < 400) {
    const crawlerChecks = await Promise.all(SEARCH_CRAWLERS.map(async (crawler) => {
      try {
        const result = await safeFetch(finalUrl, "text/html,application/xhtml+xml,*/*;q=0.8", { userAgent: crawler.userAgent });
        return { crawler, result, error: "" };
      } catch (error) {
        return { crawler, result: null, error: error instanceof Error ? error.message : "请求失败" };
      }
    }));
    for (const check of crawlerChecks) {
      if (!check.result) {
        add(
          findings,
          "crawl",
          "high",
          `crawler-fetch-${check.crawler.token}`,
          `${check.crawler.label} 视角请求失败`,
          check.error,
          "用该搜索爬虫的标识再请求一次公开页，并到站长工具做抓取诊断。任何脚本都能伪造 User-Agent，看到拦截后还要结合服务器日志核对。",
        );
        continue;
      }
      if (check.result.status === 403 || check.result.status === 429 || looksCaptcha(check.result.body)) {
        add(
          findings,
          "crawl",
          "critical",
          `crawler-block-${check.crawler.token}`,
          `${check.crawler.label} 被拦截或遇到验证码`,
          `使用 ${check.crawler.token} 标识请求时，状态码为 ${check.result.status}${looksCaptcha(check.result.body) ? "，并且返回内容像验证码或拒绝页" : ""}。`,
          "按这个顺序排查：无痕窗口确认状态码和是否验证码；用百度抓取诊断、Google 实时测试和 Bing Live URL 看爬虫视角；再查 CDN 与防火墙日志。只对验真后的搜索爬虫放行公开页，后台防护保持不动。",
        );
      }
    }
  }

  if (robotsEval.searchBlocked.length > 0) {
    add(
      findings,
      "crawl",
      robotsEval.searchBlocked.length >= 3 ? "critical" : "high",
      "robots-search-blocked",
      "搜索爬虫被 robots.txt 拒绝",
      `当前页面对以下搜索爬虫不可抓取：${robotsEval.searchBlocked.map((item) => item.label).join("、")}。`,
      "打开网站根目录的 robots.txt，检查这些 User-agent 或 * 的 Disallow。公开产品、服务和文档页应放行 Baiduspider、Googlebot、bingbot、OAI-SearchBot、PerplexityBot 和 Claude-SearchBot。单独写出的爬虫组通常不继承 * 组规则，改完后不要用空白模板覆盖旧限制。",
    );
  }
  if (robotsEval.trainingBlocked.length > 0) {
    add(
      findings,
      "advice",
      "low",
      "robots-training-blocked",
      "训练爬虫被限制，这不扣分",
      `robots.txt 限制了：${robotsEval.trainingBlocked.map((item) => item.label).join("、")}。这是在限制内容用于模型训练，不等于搜索引用被关闭。`,
      "如果这是有意限制训练，可以保留。同时确认 OAI-SearchBot、Claude-SearchBot 和 Googlebot 仍能访问公开页。Google-Extended 不影响传统 Google 搜索收录。",
    );
  }
  if (robotsEval.missing) {
    add(
      findings,
      "advice",
      "low",
      "robots-missing",
      "未找到 robots.txt",
      "多数爬虫会默认允许访问。缺少这份文件时，团队较难统一声明搜索爬虫和网站地图。",
      "在网站根目录发布 robots.txt，放行搜索爬虫，并写上 Sitemap 地址。后台路径继续用登录保护，不要只靠 robots.txt 保密。",
    );
  }
  if (!sitemap) {
    add(
      findings,
      "crawl",
      "medium",
      "sitemap-missing",
      "未找到 sitemap.xml",
      "没有读到 /sitemap.xml。深层产品页和案例页更不容易被发现。",
      "提供 XML 网站地图，列出规范网址。提交前去掉 404、跳转旧址和不应公开的页面，再提交到 Google Search Console、Bing，并在 robots.txt 里声明。百度处理直接列出网址的 XML 或 TXT，不处理套娃式索引文件。",
    );
  }
  if (robots && !robotsEval.sitemapDeclared) {
    add(
      findings,
      "crawl",
      "low",
      "robots-sitemap-missing",
      "robots.txt 没有声明 Sitemap",
      "robots.txt 可以读取，但没有 Sitemap 行。",
      "在 robots.txt 末尾增加一行，例如 Sitemap: https://你的域名/sitemap.xml 。",
    );
  }

  if (!htmlReady) {
    add(
      findings,
      "content",
      "high",
      "not-html",
      "返回内容不是可阅读的网页正文",
      "该地址没有返回可解析的 HTML。参数如果只放在文件里，搜索和问答系统更容易漏读。",
      "为公开介绍页提供 HTML 正文。PDF 可以保留为附件，但核心规格和适用条件要同时写在网页正文里。",
    );
  }

  const description = attr($, 'meta[name="description"]', "content") || attr($, 'meta[property="og:description"]', "content");
  const canonical = attr($, 'link[rel="canonical"]', "href");
  const lang = ($("html").attr("lang") ?? "").trim();
  const robotsMeta = `${attr($, 'meta[name="robots"]', "content")} ${attr($, 'meta[name="googlebot"]', "content")}`.toLowerCase();
  const h1 = $("h1").map((_, el) => $(el).text().replace(/\s+/g, " ").trim()).get().filter(Boolean);
  const headings = $("h1, h2, h3")
    .map((_, el) => ({ level: Number(el.tagName.slice(1)), text: $(el).text().replace(/\s+/g, " ").trim() }))
    .get()
    .filter((item) => item.text)
    .slice(0, 40);

  const schemaBlocks = $('script[type="application/ld+json"]').map((_, el) => $(el).text()).get();
  const parsedSchema = schemaBlocks.map(collectSchema);
  const schemaTypes = [...new Set(parsedSchema.flatMap((item) => item.types))];
  const invalidSchema = parsedSchema.filter((item) => !item.valid).length;

  if (looksLoginWall($, bodyText) || page.status === 401) {
    add(
      findings,
      "crawl",
      "critical",
      "login-wall",
      "页面被登录墙挡住",
      "页面要求登录，或出现了密码框。未登录的搜索爬虫通常读不到正文。",
      "公开的公司介绍、产品、案例和 FAQ 应允许未登录阅读。报价底线和客户资料继续放在登录之后。",
    );
  }
  if (jsRenderedLikely) {
    add(
      findings,
      "content",
      "critical",
      "js-only",
      "正文可能只在浏览器里渲染",
      "服务器返回的 HTML 几乎没有可见正文。不少爬虫不能完整执行脚本，因此读不到内容。",
      "先在电脑浏览器查看源码并搜索型号或关键句。源码里找不到、屏幕上却看得到，多半是前端动态加载。给核心页做服务端渲染或静态生成，让首屏 HTML 就包含标题和正文。",
    );
  } else if (htmlReady && page.status < 400 && wordCount < 80) {
    add(
      findings,
      "content",
      "high",
      "content-thin",
      "可见正文过少",
      `服务器 HTML 中大约只有 ${wordCount} 字，正文读不到足够事实。`,
      "把定义、参数、适用条件和结论写成可直接复制的文字，不要只放口号或图片。",
    );
  }

  const pdfLinks = $("a[href$='.pdf'], a[href*='.pdf?']").length;
  const images = $("img").length;
  const imagesWithoutAlt = $("img").filter((_, el) => !($(el).attr("alt") ?? "").trim()).length;
  const hasUnit = /\d+(?:\.\d+)?\s*(?:mm|cm|kg|kW|V|%)/i.test(bodyText);
  if ((pdfLinks > 0 || images >= 3) && !hasUnit && /产品|参数|型号|规格/.test(`${title} ${bodyText.slice(0, 400)}`)) {
    add(
      findings,
      "content",
      "high",
      "params-in-files",
      "参数可能只放在图片或 PDF 里",
      `页面有 ${images} 张图片、${pdfLinks} 个 PDF 链接，但正文里没有看到带单位的参数。`,
      "先用鼠标划选参数，选不中就多半是图片。把核心规格、单位和测试条件写进网页正文或 HTML 表格，图片补上真实说明，PDF 作为可选附件。扫描版 PDF 还要确认没有放在登录墙后面。",
    );
  } else if (imagesWithoutAlt >= 3) {
    add(
      findings,
      "advice",
      "low",
      "image-alt",
      "多张图片没有文字说明",
      `有 ${imagesWithoutAlt} 张图片缺少替代文字。`,
      "给图片补上能说明内容的文字。参数本身仍应出现在正文里，不能只写在图片中。",
    );
  }

  if (canonicalMismatch(canonical, finalUrl)) {
    add(
      findings,
      "crawl",
      "high",
      "canonical-elsewhere",
      "canonical 指向了其他地址",
      `当前页声明的规范网址是 ${canonical}，与实际打开的地址不一致。`,
      "如果多个带参数的网址都要保留，就让它们的 canonical 都指向干净的正式地址。如果旧地址已经废弃，用 301 一对一跳到内容相同的新页，并同步更新站内链接和网站地图。",
    );
  }
  if (/noindex/.test(robotsMeta)) {
    add(
      findings,
      "crawl",
      "critical",
      "noindex",
      "页面声明了 noindex",
      "页面要求不要收录。搜索系统通常不会把这样的页面作为可展示结果。",
      "如果这是公开介绍页，去掉 noindex。登录页和内部页可以保留。是否已被收录，仍要到站长后台确认。",
    );
  }
  if (!finalUrl.startsWith("https://")) {
    add(
      findings,
      "crawl",
      "high",
      "https-missing",
      "页面未使用 HTTPS",
      "最终地址不是 https。",
      "全站启用 HTTPS，并把 http 与旧域名 301 到唯一的 https 规范地址。",
    );
  }

  const faqHeading = headings.some((item) => /常见问题|faq|问答/i.test(item.text));
  const faqPairs = $("details").length;
  const questionMarks = (bodyText.match(/[？?]/g) ?? []).length;
  const hasFaqAnswers = (faqHeading || faqPairs >= 2) && questionMarks >= 2 && wordCount > 120;
  if ((faqHeading || roleOf(finalUrl, title) === "FAQ") && !hasFaqAnswers) {
    add(
      findings,
      "content",
      "medium",
      "faq-unclear",
      "问答页没有把问题答清楚",
      "看到了问答标题或折叠项，但正文里的问题和完整回答不够。",
      "每条问答第一句直接给结论，后面补参数、条件和依据。题目来自客户真实追问。不要要求必须添加 FAQPage 标记，也不要用自问自答只写“哪家好”。",
    );
  }

  checkContentFacts(roleOf(finalUrl, title), bodyText, findings, finalUrl);

  const discovered = htmlReady ? discoverLinks(page.body, finalUrl) : [];
  const extras = extraUrls
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 5)
    .map((item) => parsePublicHttpUrl(item.includes("://") ? item : `https://${item}`).toString())
    .filter((item) => sameHost(item, finalUrl));

  const homeUrl = `${origin}/`;
  const queue = [
    ...(sameHost(homeUrl, finalUrl) && new URL(finalUrl).pathname !== "/" ? [{ url: homeUrl, role: "首页" }] : []),
    ...discovered,
    ...extras.map((url) => ({ url, role: roleOf(url, "") })),
  ].filter((item, index, list) => item.url !== finalUrl && list.findIndex((other) => other.url === item.url) === index)
    .slice(0, 5);

  for (const item of queue) {
    try {
      const extra = await safeFetch(item.url);
      const extraHtml = /html/i.test(extra.contentType) || /<html|<body/i.test(extra.body.slice(0, 1000));
      const extraTitle = extraHtml ? textOf(cheerio.load(extra.body), "title") : "";
      const extraText = extraHtml ? visibleText(cheerio.load(extra.body)) : "";
      const role = item.role === "其他页面" ? roleOf(extra.url, extraTitle) : item.role;
      pages.push({ url: extra.url, role, status: extra.status, title: extraTitle, wordCount: countWords(extraText) });
      if (extra.status >= 400) {
        add(
          findings,
          "crawl",
          "high",
          `related-http-${role}`,
          `${role}页返回 ${extra.status}`,
          `${extra.url} 返回状态码 ${extra.status}。`,
          "先让这个公开页返回 200 和可读正文，再检查其中的公司、产品或案例事实。",
        );
        continue;
      }
      if (extraHtml) checkContentFacts(role, extraText, findings, extra.url);
    } catch (error) {
      add(
        findings,
        "crawl",
        "medium",
        `related-fail-${item.role}`,
        `${item.role}页未能读取`,
        error instanceof Error ? error.message : "读取失败",
        "确认该地址是同站公开页，并且没有被登录或防火墙拦住。",
      );
    }
  }

  const foundRoles = new Set(pages.map((item) => item.role));
  const missingRoles = ["公司介绍", "产品", "案例", "FAQ"].filter((role) => !foundRoles.has(role));
  if (missingRoles.length > 0) {
    add(
      findings,
      "advice",
      "low",
      "related-pages-missing",
      "没有自动找到部分关键页",
      `这次没有从站内链接中找到：${missingRoles.join("、")}。`,
      "可以在诊断时补充这些页面的网址。业务简单时，把对应事实写进现有页面即可，不必为了栏目而新增空页。",
    );
  }

  if (schemaBlocks.length === 0) {
    add(
      findings,
      "advice",
      "low",
      "schema-missing",
      "没有结构化数据，这是建议项",
      "未发现 JSON-LD。生成式搜索并不要求特殊标记，但规范标记仍有助于识别主体。",
      "页面能打开、能抓取、正文可读之后，再按页面类型补充 Organization、LocalBusiness、Product、Article 或 BreadcrumbList。标记内容必须和页面上看得见的文字一致。",
    );
  } else {
    if (invalidSchema > 0) {
      add(
        findings,
        "advice",
        "low",
        "schema-invalid",
        "存在无法解析的 JSON-LD",
        `有 ${invalidSchema} 段结构化数据不是合法 JSON。`,
        "检查每一段 ld+json 的引号、逗号和转义，并用结构化数据校验工具确认可以解析。",
      );
    }
    const expected = ["Organization", "LocalBusiness", "Product", "Article", "BreadcrumbList"];
    const missingTypes = expected.filter((type) => !schemaTypes.includes(type));
    if (missingTypes.length > 0) {
      add(
        findings,
        "advice",
        "low",
        "schema-types",
        "结构化数据类型还不完整",
        `已发现：${schemaTypes.join("、") || "无"}。尚未看到：${missingTypes.join("、")}。`,
        "首页和公司介绍可用 Organization，门店用 LocalBusiness，产品页用 Product，文章用 Article，路径导航用 BreadcrumbList。没有对应页面时不必硬补。",
      );
    }
  }

  const llmsFile = llms ?? llmsWellKnown;
  if (!llmsFile) {
    add(
      findings,
      "advice",
      "low",
      "llms-optional",
      "未提供 llms.txt，这是可选项",
      "没有找到 llms.txt。它不是搜索排名条件，缺失不扣分。",
      "普通企业站可以先不配。如果是文档很多的站点并且维护成本低，再提供一份链接可打开的 llms.txt。需要时可以在诊断报告里单独生成修改稿。",
    );
  }

  if (!title && htmlReady) {
    add(findings, "content", "medium", "title-missing", "缺少页面标题", "HTML 中没有 title。", "为页面设置具体标题，写明这一页回答什么问题。");
  }
  if (!description && htmlReady && page.status < 400) {
    add(findings, "advice", "low", "desc-missing", "缺少页面描述", "页面没有描述摘要。", "用完整句子说明这一页回答什么问题、适合谁。");
  }
  if (!lang && htmlReady) {
    add(findings, "advice", "low", "lang-missing", "未声明页面语言", "html 标签没有 lang。", "按正文语言设置，例如 lang=\"zh-CN\"。");
  }
  if (h1.length === 0 && htmlReady && page.status < 400) {
    add(findings, "content", "medium", "h1-missing", "缺少主标题", "正文没有 H1。", "用一个主标题写出这一页要回答的问题。");
  }

  const indexNotes = [
    "收录只提示核对方法，这次诊断不能代替站长后台。",
    "可先用完整网址或 site:域名 做初查，但搜不到不能直接判定未收录。",
    "请到百度搜索资源平台查看索引量和抓取诊断，到 Google Search Console 使用网址检查，到 Bing 网站管理员工具核对单页。",
    "页面进入索引，不等于已经被 AI 引用。AI 有没有提到、推荐或引用官网，请到引用监测里用固定问题复测。",
  ];

  const categories = scoreCategories(findings);
  const overallScore = overallOf(categories);
  const facts: PageFacts = {
    title,
    description,
    canonical,
    lang,
    h1,
    headings,
    wordCount,
    textExcerpt: bodyText.slice(0, 1800),
    schemaTypes,
    internalLinks: 0,
    externalLinks: 0,
    hasFaq: hasFaqAnswers,
    hasAuthor: false,
    hasDate: false,
    jsRenderedLikely,
    robotsBlocked: robotsEval.searchBlocked.map((item) => item.token),
    robotsAllowed: robotsEval.allowed.map((item) => item.token),
    llmsTxtFound: Boolean(llmsFile),
    status: page.status,
    https: finalUrl.startsWith("https://"),
  };

  const fixOrder = [
    { step: 1, title: "先修打不开的页面", items: findings.filter((item) => /page-|login-wall|related-http|not-html/.test(item.id)).map((item) => item.title) },
    { step: 2, title: "再修被拦住的搜索爬虫", items: findings.filter((item) => /robots-search|crawler-/.test(item.id)).map((item) => item.title) },
    { step: 3, title: "再修读不到的正文", items: findings.filter((item) => /js-only|content-thin|params-in-files/.test(item.id)).map((item) => item.title) },
    { step: 4, title: "最后改正信息错误和缺项", items: findings.filter((item) => item.category === "content" && !/js-only|content-thin|params-in-files|not-html/.test(item.id)).map((item) => item.title) },
  ].map((step) => ({ ...step, items: step.items.length ? step.items : ["这一步暂未发现问题"] }));

  const ordered = findings.sort((a, b) => {
    const rank = (item: Finding) => {
      if (/page-|login-wall|related-http/.test(item.id)) return 0;
      if (/robots-search|crawler-/.test(item.id)) return 1;
      if (/js-only|content-thin|params-in-files|not-html/.test(item.id)) return 2;
      if (item.category === "content") return 3;
      if (item.category === "crawl") return 4;
      return 5;
    };
    return rank(a) - rank(b);
  });

  return {
    url: input.toString(),
    finalUrl,
    fetchedAt: new Date().toISOString(),
    overallScore,
    grade: gradeOf(overallScore),
    categories,
    findings: ordered,
    facts,
    ai: null,
    aiStatus: "disabled",
    aiMessage: "尚未配置 AI，当前结果来自规则诊断。",
    pages,
    fixOrder,
    scoreRules: scoreRules(),
    scoreNote: "综合分只反映本次抓取和内容检查，不是引用效果，也不代表 AI 已经推荐或引用了这个网站。",
    indexNotes,
    drafts: buildDrafts({
      origin,
      siteName: title || origin,
      pages: pages.map((item) => ({ url: item.url, title: item.title })),
    }),
    domain: safeDomain(finalUrl),
  };
}
