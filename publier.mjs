// Prépare dist/ pour Cloudflare : le site va dans dist/portfolio, et l'ancienne adresse (portfolio.zari-studio.com) renvoie vers la nouvelle.
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
const NEUF = "https://zari-studio.com/portfolio/";
const dossiers = ["assets", "media", "vignettes"], fichiers = ["index.html", "sitemap.xml", "apercu.jpg", "favicon.ico", "favicon.svg", "favicon-192.png", "apple-touch-icon.png"];
rmSync("dist", { recursive: true, force: true }); mkdirSync("dist/portfolio", { recursive: true });
for (const f of [...dossiers, ...fichiers]) cpSync(f, "dist/portfolio/" + f, { recursive: true });
cpSync("404.html", "dist/404.html");
// Ces chemins n'arrivent que par l'ancienne adresse : la nouvelle commence toujours par /portfolio
writeFileSync("dist/_redirects", [["/", ""], ["/index.html", ""], ...dossiers.map(d => [`/${d}/*`, d + "/:splat"]), ...fichiers.slice(1).map(f => ["/" + f, f])].map(([a, b]) => `${a} ${NEUF}${b} 301\n`).join(""));
writeFileSync("dist/_headers", "/portfolio/*\n  X-Content-Type-Options: nosniff\n");
