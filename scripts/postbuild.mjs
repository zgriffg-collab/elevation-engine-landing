/**
 * After vite-react-ssg writes dist/:
 *   - copy the pre-rendered 404 to dist/404.html (Cloudflare serves that file)
 *   - write sitemap.xml from the pages that were actually built
 *   - point robots.txt at that sitemap, using brand.config.ts → siteUrl
 *   - fail the build if a public page is missing a www canonical, a title
 *     is over 60 characters, or the home page is missing Organization schema
 *
 * Sitemap membership is not a hand-kept list. Every pre-rendered HTML page
 * is included, except the 404 and any page that sends noindex (the owner's
 * guide today). A blog added as normal routes — including dynamic routes
 * that implement getStaticPaths — is pre-rendered into dist/ and shows up
 * here on the next build.
 */
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const dist = path.join(root, "dist");
const TITLE_LIMIT = 60;

function fail(message) {
  console.error(`postbuild: ${message}`);
  process.exit(1);
}

function decode(value) {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'");
}

function escapeXml(value) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function attr(tag, name) {
  const match = tag.match(
    new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i"),
  );
  if (!match) return null;
  return decode(match[1] ?? match[2] ?? "");
}

/** First quoted assignment of `field` in brand.config.ts (skips the type). */
function readConfigString(source, field) {
  const match = source.match(
    new RegExp(`\\b${field}:\\s*(?:"([^"]*)"|'([^']*)')`),
  );
  if (!match) fail(`could not read ${field} from src/brand.config.ts`);
  return match[1] ?? match[2];
}

function walkHtml(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "assets") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walkHtml(full));
    else if (entry.name.endsWith(".html")) files.push(full);
  }
  return files;
}

function isNoindex(html) {
  const headEnd = html.search(/<\/head>/i);
  const head = headEnd === -1 ? html : html.slice(0, headEnd);
  const metas = head.match(/<meta\b[^>]*>/gi) ?? [];
  return metas.some((tag) => {
    const name = attr(tag, "name");
    const content = attr(tag, "content");
    return name?.toLowerCase() === "robots" && /noindex/i.test(content ?? "");
  });
}

function titlesOf(html) {
  return [...html.matchAll(/<title\b[^>]*>([^<]*)<\/title>/gi)].map((match) =>
    decode(match[1]).trim(),
  );
}

function canonicalsOf(html) {
  const links = html.match(/<link\b[^>]*>/gi) ?? [];
  return links
    .filter((tag) => attr(tag, "rel")?.toLowerCase() === "canonical")
    .map((tag) => attr(tag, "href"))
    .filter(Boolean);
}

function jsonLd(html) {
  const blocks = [];
  const re =
    /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  for (const match of html.matchAll(re)) {
    try {
      blocks.push(JSON.parse(match[1]));
    } catch (error) {
      fail(`invalid JSON-LD: ${error instanceof Error ? error.message : error}`);
    }
  }
  return blocks;
}

function pageUrl(siteUrl, rel) {
  if (rel === "index.html") return `${siteUrl}/`;
  if (rel.endsWith("/index.html")) {
    return `${siteUrl}/${rel.slice(0, -"index.html".length)}`;
  }
  return null;
}

const brandSource = fs.readFileSync(
  path.join(root, "src/brand.config.ts"),
  "utf8",
);
const siteUrl = readConfigString(brandSource, "siteUrl").replace(/\/$/, "");
const brandName = readConfigString(brandSource, "brandName");
const homeTitle = readConfigString(brandSource, "homeTitle");
const logoPath = readConfigString(brandSource, "logo");

if (!siteUrl.startsWith("https://www.")) {
  fail(`siteUrl must be the https://www host, got ${siteUrl}`);
}
if (homeTitle.length > TITLE_LIMIT) {
  fail(`homeTitle is ${homeTitle.length} characters (limit ${TITLE_LIMIT}): ${homeTitle}`);
}

const logoFile = path.join(root, "public", logoPath.replace(/^\//, ""));
if (!fs.existsSync(logoFile)) {
  fail(`logo asset missing at public${logoPath.startsWith("/") ? "" : "/"}${logoPath}`);
}
const logoUrl = logoPath.startsWith("http")
  ? logoPath
  : `${siteUrl}${logoPath.startsWith("/") ? logoPath : `/${logoPath}`}`;

const notFoundDir = path.join(dist, "404", "index.html");
if (!fs.existsSync(notFoundDir)) {
  fail("dist/404/index.html is missing; the 404 page did not pre-render");
}
fs.copyFileSync(notFoundDir, path.join(dist, "404.html"));

const pages = [];
for (const file of walkHtml(dist)) {
  const rel = path.relative(dist, file).split(path.sep).join("/");
  const html = fs.readFileSync(file, "utf8");
  const titles = titlesOf(html);
  if (titles.length !== 1) {
    fail(`${rel} should have exactly one <title>, found ${titles.length}`);
  }
  const title = titles[0];
  if (title.length > TITLE_LIMIT) {
    fail(`${rel} title is ${title.length} characters (limit ${TITLE_LIMIT}): ${title}`);
  }

  const errorPage = rel === "404.html" || rel === "404/index.html";
  const noindex = isNoindex(html);
  const url = pageUrl(siteUrl, rel);

  if (!errorPage && !noindex) {
    if (!url) fail(`${rel} is indexable but is not a directory index.html`);
    const canonicals = canonicalsOf(html);
    if (canonicals.length !== 1) {
      fail(`${rel} should have exactly one canonical, found ${canonicals.length}`);
    }
    if (canonicals[0] !== url) {
      fail(`${rel} canonical is ${canonicals[0]}, expected ${url}`);
    }
    pages.push({ rel, url, title, html });
  }
}

const urls = [...new Set(pages.map((page) => page.url))].sort((a, b) => {
  if (a === `${siteUrl}/`) return -1;
  if (b === `${siteUrl}/`) return 1;
  return a.localeCompare(b);
});

const required = ["/", "/pricing/", "/contact/", "/terms/", "/privacy-policy/"].map(
  (pathname) => `${siteUrl}${pathname}`,
);
for (const url of required) {
  if (!urls.includes(url)) fail(`sitemap is missing ${url}`);
}
for (const blocked of [`${siteUrl}/guide/`, `${siteUrl}/404/`, `${siteUrl}/404`]) {
  if (urls.includes(blocked)) fail(`sitemap should not include ${blocked}`);
}

const home = pages.find((page) => page.url === `${siteUrl}/`);
if (!home) fail("home page HTML was not found");
if (home.title !== homeTitle) {
  fail(`home title is "${home.title}", expected "${homeTitle}"`);
}
const org = jsonLd(home.html).find((block) => block["@type"] === "Organization");
if (!org) fail("home page is missing Organization JSON-LD");
if (org.name !== brandName) {
  fail(`Organization name is "${org.name}", expected "${brandName}"`);
}
if (org.url !== `${siteUrl}/`) {
  fail(`Organization url is "${org.url}", expected ${siteUrl}/`);
}
if (org.logo !== logoUrl) {
  fail(`Organization logo is "${org.logo}", expected ${logoUrl}`);
}

for (const page of pages) {
  const images = page.html.match(/<img\b[^>]*>/gi) ?? [];
  for (const image of images) {
    const src = attr(image, "src") ?? "";
    if (!src.includes("/emoji")) continue;
    const alt = attr(image, "alt");
    if (alt === null) fail(`${page.rel} emoji image has no alt: ${src}`);
    if (alt === "" && attr(image, "aria-hidden") !== "true") {
      fail(`${page.rel} decorative emoji ${src} needs aria-hidden="true"`);
    }
  }
}

const sitemap =
  `<?xml version="1.0" encoding="UTF-8"?>\n` +
  `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
  urls
    .map((loc) => `  <url>\n    <loc>${escapeXml(loc)}</loc>\n  </url>`)
    .join("\n") +
  `\n</urlset>\n`;
fs.writeFileSync(path.join(dist, "sitemap.xml"), sitemap);

const robotsPath = path.join(dist, "robots.txt");
let robots = fs.existsSync(robotsPath)
  ? fs.readFileSync(robotsPath, "utf8")
  : "User-agent: *\nAllow: /\n";
const sitemapLine = `Sitemap: ${siteUrl}/sitemap.xml`;
if (/^Sitemap:\s*\S+/m.test(robots)) {
  robots = robots.replace(/^Sitemap:\s*\S+/m, sitemapLine);
} else {
  if (!robots.endsWith("\n")) robots += "\n";
  robots += `\n${sitemapLine}\n`;
}
if (!robots.endsWith("\n")) robots += "\n";
fs.writeFileSync(robotsPath, robots);

console.log(`sitemap.xml (${urls.length} pages)`);
for (const url of urls) console.log(`  ${url}`);
console.log("page titles:");
for (const page of pages) {
  console.log(`  ${String(page.title.length).padStart(2)}  ${page.title}`);
}
