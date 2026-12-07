import { execFileSync } from "node:child_process";
import lume from "@lumeland/lume";
import date from "@lumeland/plugin-date";
import jsx from "@lumeland/plugin-jsx";
import mdx from "@lumeland/plugin-mdx";
import tailwindcss from "@lumeland/plugin-tailwindcss";
import postcss from "@lumeland/plugin-postcss";
import metas from "@lumeland/plugin-metas";
import readingInfo from "@lumeland/plugin-reading-info";
import sitemap from "@lumeland/plugin-sitemap";
import esbuild from "@lumeland/plugin-esbuild";
import codeHighlight from "@lumeland/plugin-code-highlight";
import feed from "@lumeland/plugin-feed";
import jsonLd from "@lumeland/plugin-json-ld";
import picture from "@lumeland/plugin-picture";
import transformImages from "@lumeland/plugin-transform-images";
import ogImages from "@lumeland/plugin-og-images";
import lumeCms from "@lumeland/plugin-cms";
import cms from "./_cms.ts";

// Shared by the blog index, its meta description and the RSS feed
const blogDescription =
  "Projects, interests, philosophy and whatever else is on my mind.";

// Satori can't read woff2, so the OG cards load static woff builds of the
// site's fonts from Fontsource
const font = async (name: string, family: string, weight: 400 | 600) => ({
  name,
  weight,
  style: "normal" as const,
  data: await fetch(
    `https://cdn.jsdelivr.net/npm/@fontsource/${family}@5.3.0/files/${family}-latin-${weight}-normal.woff`,
  ).then((res) => res.arrayBuffer()),
});

const site = lume({
  location: new URL("https://itsaury.net"),
  src: "./src",
});

site
  .use(date())
  .use(jsx())
  .use(mdx())
  .use(ogImages({
    options: {
      width: 1200,
      height: 630,
      fonts: await Promise.all([
        font("Outfit", "outfit", 400),
        font("Pixelify Sans", "pixelify-sans", 600),
        font("Silkscreen", "silkscreen", 400),
      ]),
    },
  }))
  .use(metas())
  .use(jsonLd())
  .use(tailwindcss())
  .use(postcss())
  .use(esbuild({ extensions: [".ts"] }))
  .use(codeHighlight())
  .use(
    readingInfo({
      extensions: [".mdx", ".md"],
      wordsPerMinute: 200,
    })
  );
site.use(sitemap());

// Lume 4 no longer detects _cms.ts on its own; the CMS only starts in serve mode
site.use(lumeCms({ cms }));

// A post can set `ogImage` in its front matter to use a hand-made card
// instead of the generated one
site.preprocess([".html"], (pages) => {
  for (const page of pages) {
    if (!page.data.ogImage) continue;
    page.data.openGraphLayout = undefined;
    page.data.metas = { ...page.data.metas, image: page.data.ogImage };
  }
});

// The sitemap plugin only appends its own line, so lead with the crawler rules
site.process("*", async () => {
  const robots = await site.getOrCreatePage("/robots.txt");
  robots.text = `User-agent: *\nAllow: /\n${robots.text}`;
});
site.use(
  feed({
    output: "/blog/feed.xml",
    query: "type=blog-post",
    info: {
      title: "Aury's blog",
      description: blogDescription,
    },
    items: { title: "=title", description: "=excerpt" },
  }),
);

site.process([".html"], (pages) => {
  for (const page of pages) {
    if (page.data.type !== "blog-post") continue;
    const prose = page.document?.querySelector(".prose");
    const heads = prose ? [...prose.querySelectorAll("h2, h3")] : [];
    if (!prose || heads.length < 3) continue;

    const used = new Set<string>();
    const items = heads.map((h) => {
      const text = h.textContent.trim();
      const base = h.id ||
        text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      let id = base;
      for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
      used.add(id);
      h.id = id;
      const depth = h.tagName === "H3" ? ' class="toc-sub"' : "";
      return `<li${depth}><a href="#${id}">${text}</a></li>`;
    });

    const nav = page.document!.createElement("nav");
    nav.className = "toc holo-panel";
    nav.setAttribute("aria-label", "Table of contents");
    nav.innerHTML =
      `<p class="hud-label">Contents</p><ul>${items.join("")}</ul>`;
    prose.parentElement!.before(nav);
  }
});

// Elements marked with transform-images get AVIF/WebP sources and resized copies
site.use(picture());
site.use(transformImages());

site.add("/styles.css");
site.add("/js");
site.add("uploads");
site.copy("static", ".");

const getCommitInfo = async () => {
  let commitHash = "";
  try {
    commitHash = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  } catch {
    console.warn("Could not retrieve git commit hash");
  }

  const repo = "https://github.com/aurorahHarmony/itsaury.net";

  const info = {
    hash: commitHash,
    shortHash: commitHash.slice(0, 7),
    repo,
    commitUrl: commitHash ? `${repo}/commit/${commitHash}` : null,
  };

  return info;
};

site.data("git", await getCommitInfo());
site.data("blogDescription", blogDescription);

export default site;
