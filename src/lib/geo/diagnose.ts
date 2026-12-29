import * as cheerio from "cheerio";
import { safeFetch, safeFetchOptional, parsePublicHttpUrl, SafeFetchError } from "../ssrf";
import { evaluateRobots } from "./robots";
import type { CategoryScore, DiagnosisResult, Finding, PageFacts, Severity } from "./types";

const CATEGORIES = [
  { id: "crawlers", name: "AI 爬虫可达性", weight: 18 },
  { id: "llms", name: "llms.txt", weight: 10 },
  { id: "schema", name: "结构化数据", weight: 14 },
  { id: "meta", name: "页面元信息", weight: 12 },
  { id: "content", name: "内容与结构", weight: 18 },
  { id: "trust", name: "作者与来源信号", weight: 12 },
  { id: "links", name: "内链与引用路径", weight: 6 },
  { id: "technical", name: "技术基础", weight: 10 },
] as const;

function gradeOf(score: number): string {
  if (score >= 90) return "优秀";
  if (score >= 75) return "良好";
  if (score >= 60) return "一般";
  return "待改进";
}

function textOf($: cheerio.CheerioAPI, selector: string): string {
  return $(selector).first().text().replace(/\s+/g, " ").trim();
}

function attr($: cheerio.CheerioAPI, selector: string, name: string): string {
  return ($(selector).first().attr(name) ?? "").trim();
}

function collectSchemaTypes(raw: string): string[] {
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
  } catch {
    // Ignore invalid JSON-LD blocks; they are reported separately.
  }
  return [...types];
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
  const categoryName = CATEGORIES.find((item) => item.id === category)?.name ?? category;
  findings.push({ id, category, categoryName, severity, title, detail, fix });
}

function scoreCategories(findings: Finding[]): CategoryScore[] {
  const penalty: Record<Severity, number> = { critical: 35, high: 22, medium: 12, low: 6 };
  return CATEGORIES.map((category) => {
    const related = findings.filter((item) => item.category === category.id);
    const lost = related.reduce((sum, item) => sum + penalty[item.severity], 0);
    const score = Math.max(0, 100 - lost);
    const summary =
      related.length === 0
        ? "这一项表现良好，暂未发现需要优先处理的问题。"
        : `发现 ${related.length} 个问题，建议按严重程度依次处理。`;
    return { id: category.id, name: category.name, score, weight: category.weight, summary };
  });
}

function overallOf(categories: CategoryScore[]): number {
  const totalWeight = categories.reduce((sum, item) => sum + item.weight, 0);
  const weighted = categories.reduce((sum, item) => sum + item.score * item.weight, 0);
  return Math.round(weighted / totalWeight);
}

export async function diagnoseUrl(rawUrl: string): Promise<DiagnosisResult> {
  const input = parsePublicHttpUrl(rawUrl.includes("://") ? rawUrl : `https://${rawUrl}`);
  const page = await safeFetch(input.toString());
  if (page.status >= 400) {
    throw new SafeFetchError(`页面返回状态码 ${page.status}，无法完成诊断`);
  }
  const finalUrl = page.url;
  const origin = new URL(finalUrl).origin;
  const pagePath = new URL(finalUrl).pathname || "/";

  const [robots, llms, llmsWellKnown] = await Promise.all([
    safeFetchOptional(`${origin}/robots.txt`),
    safeFetchOptional(`${origin}/llms.txt`),
    safeFetchOptional(`${origin}/.well-known/llms.txt`),
  ]);
  const llmsFile = llms ?? llmsWellKnown;
  const robotsEval = evaluateRobots(robots?.body ?? null, pagePath);

  const looksHtml = /html|xml/i.test(page.contentType) || /<html|<body|<title/i.test(page.body.slice(0, 2000));
  if (!looksHtml) {
    throw new SafeFetchError("该地址返回的不是网页 HTML，无法做 GEO 诊断");
  }

  const $ = cheerio.load(page.body);
  const title = textOf($, "title") || attr($, 'meta[property="og:title"]', "content");
  const description =
    attr($, 'meta[name="description"]', "content") || attr($, 'meta[property="og:description"]', "content");
  const canonical = attr($, 'link[rel="canonical"]', "href");
  const lang = ($("html").attr("lang") ?? "").trim();
  const robotsMeta = `${attr($, 'meta[name="robots"]', "content")} ${attr($, 'meta[name="googlebot"]', "content")}`.toLowerCase();
  const viewport = attr($, 'meta[name="viewport"]', "content");
  const h1 = $("h1")
    .map((_, el) => $(el).text().replace(/\s+/g, " ").trim())
    .get()
    .filter(Boolean);
  const headings = $("h1, h2, h3")
    .map((_, el) => ({
      level: Number(el.tagName.slice(1)),
      text: $(el).text().replace(/\s+/g, " ").trim(),
    }))
    .get()
    .filter((item) => item.text)
    .slice(0, 40);

  const schemaBlocks = $('script[type="application/ld+json"]')
    .map((_, el) => $(el).text())
    .get();
  const schemaTypes = [...new Set(schemaBlocks.flatMap(collectSchemaTypes))];
  const invalidSchema = schemaBlocks.filter((block) => {
    try {
      JSON.parse(block);
      return false;
    } catch {
      return true;
    }
  }).length;

  const bodyText = visibleText($);
  const wordCount = countWords(bodyText);
  const scriptCount = $("script").length;
  const rootEmpty = ["#root", "#app", "#__next", "#__nuxt"].some((selector) => {
    const node = $(selector);
    return node.length > 0 && node.text().replace(/\s+/g, "").length < 40;
  });
  const jsRenderedLikely = wordCount < 80 && (scriptCount >= 3 || rootEmpty);

  let internalLinks = 0;
  let externalLinks = 0;
  $("a[href]").each((_, el) => {
    const href = $(el).attr("href") ?? "";
    if (!href || href.startsWith("#") || href.startsWith("javascript:") || href.startsWith("mailto:")) return;
    try {
      const absolute = new URL(href, finalUrl).toString();
      if (sameHost(absolute, finalUrl)) internalLinks += 1;
      else externalLinks += 1;
    } catch {
      // Ignore malformed links.
    }
  });

  const authorSignals = [
    attr($, 'meta[name="author"]', "content"),
    attr($, 'meta[property="article:author"]', "content"),
    textOf($, '[rel="author"]'),
    textOf($, ".author, .byline, [itemprop='author']"),
  ].filter(Boolean);
  const dateSignals = [
    attr($, 'meta[property="article:published_time"]', "content"),
    attr($, 'meta[property="article:modified_time"]', "content"),
    attr($, "time[datetime]", "datetime"),
    attr($, "[itemprop='datePublished']", "content"),
    attr($, "[itemprop='dateModified']", "content"),
  ].filter(Boolean);
  const hasAuthor = authorSignals.length > 0 || schemaTypes.some((type) => /Person|Author/i.test(type));
  const hasDate =
    dateSignals.length > 0 ||
    schemaBlocks.some((block) => /datePublished|dateModified/i.test(block));
  const faqHeading = headings.some((item) => /常见问题|faq|问答|q\s*&\s*a/i.test(item.text));
  const hasFaq = schemaTypes.includes("FAQPage") || faqHeading || $("details").length >= 2;

  const findings: Finding[] = [];

  if (robotsEval.missing) {
    add(
      findings,
      "crawlers",
      "medium",
      "robots-missing",
      "未找到 robots.txt",
      "站点没有可读取的 robots.txt。多数爬虫会默认允许访问，但缺少明确声明时，团队很难统一管理 AI 抓取策略。",
      "在网站根目录发布 robots.txt，明确允许需要引用你内容的 AI 爬虫，例如 GPTBot、OAI-SearchBot、PerplexityBot、ClaudeBot、Google-Extended。",
    );
  }
  if (robotsEval.blocked.length > 0) {
    const names = robotsEval.blocked.map((item) => item.label).join("、");
    add(
      findings,
      "crawlers",
      robotsEval.blocked.length >= 3 ? "critical" : "high",
      "robots-blocked",
      "部分 AI 爬虫被 robots.txt 拒绝",
      `当前页面对以下爬虫不可抓取：${names}。这些引擎无法读取正文时，很难在回答中引用你的页面。`,
      "检查 robots.txt 中针对这些 User-agent 或 * 的 Disallow 规则。若希望被 AI 搜索引用，删除对首页和内容页的全站屏蔽，只保留后台、购物车等私有路径。",
    );
  }

  if (!llmsFile) {
    add(
      findings,
      "llms",
      "medium",
      "llms-missing",
      "未提供 llms.txt",
      "没有在 /llms.txt 或 /.well-known/llms.txt 找到站点说明。部分 AI 工具会优先读取这份文件来理解网站结构和重点页面。",
      "新增 llms.txt：第一行用一级标题写站点名称，随后用简短说明介绍业务，再按栏目列出最值得引用的页面链接和一句话摘要。",
    );
  } else {
    const text = llmsFile.body.trim();
    const looksLikeHtml = /<html|<body/i.test(text);
    if (looksLikeHtml || text.length < 40) {
      add(
        findings,
        "llms",
        "high",
        "llms-weak",
        "llms.txt 内容无效或过短",
        "找到了 llms.txt，但它像是网页报错页，或几乎没有可用说明，AI 无法据此建立站点地图。",
        "用纯文本重写 llms.txt，至少包含站点名称、一段业务说明，以及 5 个以上重点页面的链接和摘要。",
      );
    } else {
      if (!/^#\s+\S+/m.test(text)) {
        add(
          findings,
          "llms",
          "low",
          "llms-title",
          "llms.txt 缺少标题",
          "文件开头没有 Markdown 一级标题，模型不容易确认这是哪一个站点的说明。",
          "在 llms.txt 第一行写上「# 站点名称」。",
        );
      }
      const linkCount = (text.match(/\[[^\]]+\]\([^)]+\)/g) ?? []).length;
      if (linkCount < 3) {
        add(
          findings,
          "llms",
          "medium",
          "llms-links",
          "llms.txt 重点链接不足",
          `当前大约只有 ${linkCount} 条 Markdown 链接。重点页面太少时，AI 很难快速定位可引用的内容。`,
          "按产品、文档、案例、关于我们等栏目补充链接，每条链接后加一句该页能回答什么问题。",
        );
      }
    }
  }

  if (schemaBlocks.length === 0) {
    add(
      findings,
      "schema",
      "high",
      "schema-missing",
      "页面没有 JSON-LD 结构化数据",
      "未发现 application/ld+json。缺少 Organization、Article、FAQPage 等标记时，AI 更难稳定识别主体、作者和问答内容。",
      "在页面中加入 JSON-LD。企业站至少提供 Organization 或 WebSite；内容页提供 Article 或 TechArticle，并写明 headline、author、datePublished、publisher。",
    );
  } else {
    if (invalidSchema > 0) {
      add(
        findings,
        "schema",
        "high",
        "schema-invalid",
        "存在无法解析的 JSON-LD",
        `有 ${invalidSchema} 段结构化数据不是合法 JSON，搜索引擎和 AI 抓取器会直接忽略。`,
        "用 JSON 校验工具检查每一段 ld+json，确保引号、逗号和转义正确，并且 @context 指向 https://schema.org。",
      );
    }
    const useful = schemaTypes.filter((type) =>
      /Organization|WebSite|Article|BlogPosting|FAQPage|Product|HowTo|BreadcrumbList|Person|TechArticle|NewsArticle/i.test(
        type,
      ),
    );
    if (useful.length === 0) {
      add(
        findings,
        "schema",
        "medium",
        "schema-weak",
        "结构化数据类型不够明确",
        `已发现类型：${schemaTypes.join("、") || "无"}。这些类型不足以说明页面主体和内容性质。`,
        "补充与页面匹配的类型，例如首页用 Organization + WebSite，文章用 Article，问答页用 FAQPage。",
      );
    }
  }

  if (!title) {
    add(findings, "meta", "critical", "title-missing", "缺少页面标题", "HTML 中没有 title，也没有 og:title。", "为页面设置唯一、具体的 title，建议 15 到 60 个字符，并包含用户会向 AI 提出的核心问题或主题。");
  } else if (title.length < 8) {
    add(findings, "meta", "high", "title-short", "标题过短", `当前标题为「${title}」，信息量不足。`, "把标题写成完整主题，例如「产品名 + 能解决的问题」，避免只写品牌名。");
  } else if (title.length > 70) {
    add(findings, "meta", "low", "title-long", "标题偏长", `当前标题约 ${title.length} 个字符，摘要场景里容易被截断。`, "把标题压缩到 60 个字符左右，把最重要的主题放在前面。");
  }

  if (!description) {
    add(findings, "meta", "high", "desc-missing", "缺少 meta description", "页面没有描述摘要。AI 和搜索在生成简介时缺少一段由你控制的说明。", "撰写 70 到 160 字的 meta description，直接说明页面回答什么问题、适合谁、有什么结论。");
  } else if (description.length < 40) {
    add(findings, "meta", "medium", "desc-short", "页面描述过短", `当前描述只有 ${description.length} 个字符。`, "把描述补成完整句子，包含主题、对象和页面能提供的结论。");
  }

  if (!canonical) {
    add(findings, "meta", "medium", "canonical-missing", "缺少 canonical", "没有声明规范网址。参数页、镜像页或 http/https 并存时，引用信号会被分散。", "在 head 中加入 link rel=\"canonical\"，指向该内容唯一的正式 https 地址。");
  }

  if (!lang) {
    add(findings, "meta", "low", "lang-missing", "未声明页面语言", "html 标签没有 lang 属性，模型判断语种时少了一个明确信号。", "按正文语言设置，例如 <html lang=\"zh-CN\">。");
  }

  if (h1.length === 0) {
    add(findings, "content", "high", "h1-missing", "缺少 H1 主标题", "正文没有 H1。AI 抽取页面主题时缺少最直接的标题层级。", "每页只保留一个 H1，用它写出页面要回答的核心问题。");
  } else if (h1.length > 1) {
    add(findings, "content", "medium", "h1-multiple", "存在多个 H1", `页面有 ${h1.length} 个 H1，主题信号被分散。`, "只保留一个主 H1，其余改为 H2 或普通文本。");
  }

  if (headings.filter((item) => item.level === 2).length < 2 && wordCount > 200) {
    add(findings, "content", "medium", "h2-few", "小标题不足", "正文较长，但 H2 很少。缺少分段标题时，模型更难定位可引用的段落。", "按问题拆分章节，每个主要论点使用一个 H2，并在标题下先给出简短结论。");
  }

  if (jsRenderedLikely) {
    add(findings, "content", "critical", "js-only", "正文可能只在浏览器里渲染", "服务器返回的 HTML 几乎没有可见正文，页面更像依赖 JavaScript 再渲染。许多 AI 爬虫不执行完整脚本，因此看不到内容。", "对主要内容做服务端渲染或静态生成，确保首屏 HTML 已包含标题、摘要、正文和关键问答。");
  } else if (wordCount < 120) {
    add(findings, "content", "high", "content-thin", "可见正文过少", `服务器 HTML 中大约只有 ${wordCount} 个字词。内容太薄时，页面很难成为 AI 回答的依据。`, "补充可独立阅读的说明：定义、步骤、对比、适用条件和结论，避免只放口号或图片。");
  }

  if (!hasFaq) {
    add(findings, "content", "low", "faq-missing", "缺少问答式内容", "没有发现 FAQ 结构或常见问题段落。问答形式更容易被 AI 直接摘取。", "在页面底部增加 3 到 6 个真实用户会问的问题，并用 FAQPage 结构化数据标记。");
  }

  if (!hasAuthor) {
    add(findings, "trust", "medium", "author-missing", "缺少作者或机构署名", "页面没有明确作者、编辑或发布机构。来源不清时，AI 引用意愿会下降。", "在正文显著位置写明作者或机构，并在 Article / Organization 结构化数据中同步这些信息。");
  }
  if (!hasDate) {
    add(findings, "trust", "medium", "date-missing", "缺少发布或更新日期", "没有发现发布时间或更新时间。时效不明的内容更难被当作可靠依据。", "展示发布日期和最近更新日期，并写入 datePublished、dateModified。");
  }
  if (!schemaTypes.some((type) => /Organization|Person/i.test(type)) && externalLinks === 0) {
    add(findings, "trust", "low", "source-weak", "来源与主体信号偏弱", "页面既缺少机构标记，也几乎没有可核对的外部来源。", "补充关于我们、资质说明，并在引用数据时给出可访问的出处链接。");
  }

  if (internalLinks < 3) {
    add(findings, "links", "medium", "links-few", "内部链接偏少", `当前页大约只有 ${internalLinks} 条站内链接。相关内容彼此孤立时，爬虫更难发现完整知识结构。`, "在正文和页尾链接到相关指南、产品说明和案例，使用能说明目标页主题的锚文本。");
  }

  if (!finalUrl.startsWith("https://")) {
    add(findings, "technical", "high", "https-missing", "页面未使用 HTTPS", "最终地址不是 https。安全性和规范性不足会影响抓取与信任。", "全站启用 HTTPS，并把 http 与旧域名 301 到唯一的 https 规范地址。");
  }
  if (/noindex/.test(robotsMeta)) {
    add(findings, "technical", "critical", "noindex", "页面声明了 noindex", "robots meta 含有 noindex，搜索和部分 AI 检索会避免收录该页。", "如果希望被引用，移除 noindex。仅对登录页、内部页保留该标记。");
  }
  if (!viewport) {
    add(findings, "technical", "low", "viewport-missing", "缺少 viewport", "页面没有移动端 viewport 声明。", "加入 <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">。");
  }
  if (page.status !== 200) {
    add(findings, "technical", "medium", "status-not-200", "页面状态码不是 200", `最终状态码为 ${page.status}。`, "确保正式内容地址直接返回 200，避免用会跳转或报错的地址作为对外链接。");
  }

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
    internalLinks,
    externalLinks,
    hasFaq,
    hasAuthor,
    hasDate,
    jsRenderedLikely,
    robotsBlocked: robotsEval.blocked.map((item) => item.token),
    robotsAllowed: robotsEval.allowed.map((item) => item.token),
    llmsTxtFound: Boolean(llmsFile),
    status: page.status,
    https: finalUrl.startsWith("https://"),
  };

  return {
    url: input.toString(),
    finalUrl,
    fetchedAt: new Date().toISOString(),
    overallScore,
    grade: gradeOf(overallScore),
    categories,
    findings: findings.sort((a, b) => {
      const order: Record<Severity, number> = { critical: 0, high: 1, medium: 2, low: 3 };
      return order[a.severity] - order[b.severity];
    }),
    facts,
    ai: null,
    aiStatus: "disabled",
    aiMessage: "尚未配置 AI，当前结果来自规则诊断。",
  };
}
