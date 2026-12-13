import esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/main.ts"],
  bundle: true,
  external: ["obsidian"],
  format: "cjs",
  target: "es2021",
  minify: true,
  charset: "utf8",
  treeShaking: true,
  outfile: "main.js",
  logLevel: "info",
});
