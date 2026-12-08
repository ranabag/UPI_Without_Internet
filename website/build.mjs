import { createHash } from "node:crypto";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import ts from "typescript";

process.chdir(path.dirname(fileURLToPath(import.meta.url)));
const raw = "https://raw.githubusercontent.com/MengTo/threeui/68802d5428071ada5c20db8094b1649e6bb770ed/";
const manifestUrl = "https://ublctyddhtbgaersvxxb.supabase.co/storage/v1/object/public/threeui-media/scene-images/a5dda15124c0c35496676daf/kage-landing-page.json";
const pins = JSON.parse(await readFile("revision.json", "utf8"));
async function download(url) {
  const response = await fetch(url, {signal: AbortSignal.timeout(60000)});
  if (!response.ok) throw new Error(url + " returned " + response.status);
  return Buffer.from(await response.arrayBuffer());
}
async function save(file, bytes) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, bytes);
}
const manifest = JSON.parse((await download(manifestUrl)).toString());
const entries = new Map([...manifest.files, ...manifest.assets].map(entry => [entry.path, entry]));
await Promise.all(Object.entries(pins).map(async ([file, hash]) => {
  const entry = entries.get(file);
  if (entry?.sha256 !== hash) throw new Error("Manifest revision differs: " + file);
  const bytes = entry.code === undefined ? await download(raw + file) : Buffer.from(entry.code);
  if (bytes.length !== entry.bytes || createHash("sha256").update(bytes).digest("hex") !== hash)
    throw new Error("Checksum mismatch: " + file);
  await save(path.join("vendor", file), bytes);
}));
const shaders = path.resolve("vendor/src/shaders");
const scenes = path.join(shaders, "landing-pages");
// The registry module also imports unrelated scenes. Select the authored Kage
// declaration without bundling their renderers or modifying the registered files.
const source = await readFile(path.join(scenes, "LandingPages.tsx"), "utf8");
const ast = ts.createSourceFile("LandingPages.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const component = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === "KageLandingPage");
if (!component) throw new Error("Missing registered component");
await save(path.join(scenes, "Kage.entry.tsx"), [
  'import { splitTypographyProps, usePageTypography } from "./pageTypography";',
  'import { KAGE_TYPOGRAPHY } from "./pageRecipes";',
  'import { LandingPageFrame } from "./LandingPageFrame";',
  component.getText(ast)
].join("\n"));
await save(path.join(shaders,"fonts/fragment-mono.woff2"), await download(raw+"src/shaders/fonts/fragment-mono.woff2"));
await build({
  entryPoints: ["Scene.tsx"], outdir: "dist/site", bundle: true, minify: true,
  jsx: "automatic", loader: { ".woff2": "file" },
  define: {"process.env.NODE_ENV": '"production"'},
  alias: {"@designcodeio/threeui/style.css": path.join(shaders,"threeui.css"), "@designcodeio/threeui": path.join(scenes,"Kage.entry.tsx")}
});
await cp("vendor/public", "dist", {recursive:true});
await cp("experience.html", "dist/experience.html");
for (const file of ["LICENSE","FONT-LICENSES.md","ASSET-LICENSES.md","THIRD_PARTY_NOTICES.md"])
  await save(path.join("dist/notices/threeui",file), await download(raw+file));
console.log("Verified and bundled " + Object.keys(pins).length + " registered files and assets.");
