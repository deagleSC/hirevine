// The repository's documents, built into this app: they change here when main deploys. Each is its own small file,
// loaded when it's opened; searching loads them all, once.
const files = import.meta.glob<string>(["../../../../docs/**/*.md", "../../../../services/voice-agent/README.md"], { query: "?raw", import: "default" });

const REPO = "https://github.com/deagleSC/hirevine";
const RAW = "https://raw.githubusercontent.com/deagleSC/hirevine/main";
const INDEX = "docs/README.md";

/** The loader for each document, by its path in the repository. */
const loaders = new Map(Object.entries(files).map(([path, load]) => [path.replace(/^(\.\.\/)+/, ""), load]));

/** A document's address in this app leaves out "docs/": "engineering/testing.md". */
export const toSlug = (path: string) => path.replace(/^docs\//, "");
const toPath = (slug: string) => (loaders.has(slug) ? slug : `docs/${slug}`);

export interface DocLink {
  slug: string;
  title: string;
  about: string;
}
export interface DocGroup {
  title: string;
  docs: DocLink[];
}

export async function loadDoc(slug: string): Promise<string | null> {
  return (await loaders.get(toPath(slug))?.()) ?? null;
}

export const sourceUrl = (slug: string) => `${REPO}/blob/main/${toPath(slug)}`;

/** Joins a relative link to the folder of the document it's in. */
function resolve(from: string, href: string) {
  const parts = from.split("/").slice(0, -1);
  for (const part of href.split("/")) {
    if (part === "..") parts.pop();
    else if (part && part !== ".") parts.push(part);
  }
  return parts.join("/");
}

/** Where a link in a document goes: another document opens here, and any other file opens on GitHub. */
export function linkTarget(slug: string, href: string): { slug: string; hash?: string } | { url: string } | { hash: string } {
  if (/^[a-z]+:/i.test(href)) return { url: href };
  const [file = "", hash] = href.split("#", 2);
  if (!file) return { hash: hash ?? "" };
  const path = resolve(toPath(slug), file);
  if (loaders.has(path)) return { slug: toSlug(path), hash };
  return { url: `${REPO}/${/\.\w+$/.test(path) ? "blob" : "tree"}/main/${path}` };
}

export const imageUrl = (slug: string, src: string) => (/^[a-z]+:/i.test(src) ? src : `${RAW}/${resolve(toPath(slug), src)}`);

/** The words of a heading, as GitHub turns them into the part of an address after "#". */
export const anchor = (heading: string) =>
  heading.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-");

const plain = (md: string) => md.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/[*`]/g, "");

/** The headings of a document, for "On this page". Code blocks can hold lines that look like headings. */
export function outline(md: string) {
  let code = false;
  return md.split("\n").flatMap((line) => {
    if (line.startsWith("```")) code = !code;
    const [, marks, text] = (!code && /^(##|###) (.+)$/.exec(line)) || [];
    return marks && text ? [{ depth: marks.length, text: plain(text), id: anchor(plain(text)) }] : [];
  });
}

const named = (path: string) => {
  const name = path.split("/").at(-1)!.replace(/\.md$/, "").replace(/-/g, " ").replace(/^(\d{4}) /, "$1: ");
  return name.replace(/[a-z]/, (c) => c.toUpperCase());
};

/** Every document: first as the docs index lists them, then the ones it only mentions by folder. */
export async function library(): Promise<DocGroup[]> {
  const index = (await loadDoc(toSlug(INDEX))) ?? "";
  const groups: DocGroup[] = [];
  const seen = new Set([INDEX]);
  for (const line of index.split("\n")) {
    if (line.startsWith("## ")) groups.push({ title: line.slice(3), docs: [] });
    const [, title, href, about] = /^\| \[([^\]]+)\]\(([^)#]+)[^)]*\) \| (.+) \|$/.exec(line) ?? [];
    if (!title || !href || !about) continue;
    const path = resolve(INDEX, href);
    seen.add(path);
    groups.at(-1)?.docs.push({ slug: toSlug(path), title, about: plain(about) });
  }
  const rest = (folder: string, title: string, about: string) => ({
    title,
    docs: [...loaders.keys()].filter((p) => !seen.has(p) && p.startsWith(folder)).sort().map((p) => {
      seen.add(p);
      return { slug: toSlug(p), title: named(p), about };
    }),
  });
  groups.push(rest("docs/adr/", "Decision records", "0001 to 0010 are from v1"), rest("docs/plans/", "Older plans", "From v1, kept for reference"));
  groups.push(rest("docs/", "Not in the index yet", "Add it to docs/README.md"));
  return groups.filter((g) => g.docs.length);
}

export interface Hit {
  doc: DocLink;
  /** The heading it's under, when there is one. */
  heading?: { text: string; id: string };
  /** The line, with the words before and after the match kept apart for highlighting. */
  before: string;
  match: string;
  after: string;
  more: number;
}

/** Documents that hold every word typed, best first: a match in the title, then in a heading, then the most lines. */
export async function search(q: string, groups: DocGroup[]): Promise<Hit[]> {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const docs = groups.flatMap((g) => g.docs);
  const texts = await Promise.all(docs.map((d) => loadDoc(d.slug)));
  const found: { hit: Hit; score: number }[] = [];
  docs.forEach((doc, i) => {
    const text = texts[i] ?? "";
    const all = `${doc.title}\n${text}`.toLowerCase();
    if (!words.every((w) => all.includes(w))) return;
    let heading: Hit["heading"];
    let best: { score: number; line: string; heading?: Hit["heading"] } | null = null;
    let lines = 0;
    for (const raw of text.split("\n")) {
      const title = /^#{2,4} (.+)$/.exec(raw)?.[1];
      if (title) heading = { text: plain(title), id: anchor(plain(title)) };
      const line = plain(raw).replace(/^[#>\-|\s]+|[|\s]+$/g, "").replace(/\s*\|\s*/g, " · ");
      const low = line.toLowerCase();
      const n = words.filter((w) => low.includes(w)).length;
      if (!n) continue;
      lines++;
      const score = n * 10 + (title ? 5 : 0);
      if (!best || score > best.score) best = { score, line, heading };
    }
    const inTitle = words.filter((w) => doc.title.toLowerCase().includes(w)).length;
    const line = best?.line ?? doc.about;
    const word = words.find((w) => line.toLowerCase().includes(w)) ?? "";
    const at = word ? line.toLowerCase().indexOf(word) : 0;
    const from = Math.max(0, at - 70);
    found.push({
      // The v1 plans describe things that have since changed, so they come after what does as well.
      score: inTitle * 100 + (best?.score ?? 0) + Math.min(lines, 9) - (doc.slug.startsWith("plans/") ? 50 : 0),
      hit: {
        doc,
        heading: best?.heading,
        before: (from ? "…" : "") + line.slice(from, at),
        match: line.slice(at, at + word.length),
        after: line.slice(at + word.length, at + 130) + (line.length > at + 130 ? "…" : ""),
        more: Math.max(0, lines - 1),
      },
    });
  });
  return found.sort((a, b) => b.score - a.score).map((f) => f.hit);
}

/** What isn't in the repository. The Claude links open for people they are shared with. */
export const ELSEWHERE: { title: string; links: { title: string; about: string; url: string }[] }[] = [
  {
    title: "Design files",
    links: [
      { title: "Component library", about: "Every component and block, live, in both themes", url: import.meta.env.DEV ? "http://localhost:6006" : "/storybook/index.html" },
      { title: "MVP screens", about: "The design screens for every app", url: "https://claude.ai/artifact/UBCPzHPLYvyAMDrSgJBnqm" },
      { title: "Design system page", about: "Tokens, components and layouts on one page", url: "https://claude.ai/artifact/Gj5GLLk1dFjstTrP2FjsR8" },
      { title: "UX and UI audit plan", about: "The audit behind the current screens", url: "https://claude.ai/artifact/HcK6SA1wS3QnCVNuoahSs7" },
    ],
  },
  {
    title: "Claude Docs",
    links: [
      { title: "Roadmap", about: "The source of the roadmap document", url: "https://claude.ai/artifact/StcDZFcC19feKqcQrjetx4" },
      { title: "Product spec", about: "The source of the product spec", url: "https://claude.ai/artifact/6AwxjV18T2oXCAJxLUxy8Z" },
      { title: "Engineering design", about: "The source of the engineering design", url: "https://claude.ai/artifact/NnycE7ekvhyMoDKPx9b6h2" },
      { title: "Tool registry or MCP", about: "The source of the comparison", url: "https://claude.ai/artifact/ScZGSSNmFmgXrYpUBTbJLh" },
      { title: "Build record", about: "The first roadmap, and why the rebuild stayed in this repo", url: "https://claude.ai/artifact/FMX4Ch2NNjNunKBDQkeuKp" },
      { title: "Demo readiness", about: "What to do before a demo", url: "https://claude.ai/artifact/NFuvayaKnvh5r1HmHR537o" },
    ],
  },
];
