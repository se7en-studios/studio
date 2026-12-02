// TEMPORAL (borrar al terminar): texto visible, páginas internas y colores de un sitio.
//   node tmp-sitetext.mjs https://sitio.com/ [/otra-ruta ...]
import puppeteer from "puppeteer-core";

const [base, ...extra] = process.argv.slice(2);
const browser = await puppeteer.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", headless: true });
const urls = [base, ...extra.map((p) => new URL(p, base).href)];
for (const url of urls) {
  const page = await browser.newPage();
  await page.setViewport({ width: 430, height: 932, isMobile: true, deviceScaleFactor: 1 });
  try {
    await page.goto(url, { waitUntil: "networkidle2", timeout: 45000 }).catch(() => page.goto(url, { waitUntil: "load", timeout: 45000 }));
    // Bajar para que aparezca lo que entra al hacer scroll.
    for (let y = 0; y < 20000; y += 800) {
      const h = await page.evaluate((v) => (window.scrollTo(0, v), document.documentElement.scrollHeight), y);
      await new Promise((r) => setTimeout(r, 120));
      if (y > h) break;
    }
    const info = await page.evaluate((origin) => {
      const links = [...new Set([...document.querySelectorAll("a[href]")].map((a) => a.href).filter((h) => h.startsWith(origin)).map((h) => new URL(h).pathname))];
      const headings = [...document.querySelectorAll("h1,h2,h3")].map((h) => `${h.tagName}: ${h.innerText.replace(/\s+/g, " ").trim()}`).filter((t) => t.length > 4);
      const cs = getComputedStyle(document.body);
      const h1 = document.querySelector("h1");
      return {
        title: document.title,
        links,
        headings,
        text: document.body.innerText.replace(/\n{2,}/g, "\n").slice(0, 9000),
        bodyBg: cs.backgroundColor,
        bodyColor: cs.color,
        bodyFont: cs.fontFamily,
        h1Font: h1 ? getComputedStyle(h1).fontFamily : "",
      };
    }, new URL(url).origin);
    console.log(`\n==================== ${url}\nTÍTULO: ${info.title}\nFUENTES: títulos=${info.h1Font} | texto=${info.bodyFont}\nCOLORES: fondo=${info.bodyBg} texto=${info.bodyColor}\nPÁGINAS INTERNAS: ${info.links.join("  ")}\nENCABEZADOS:\n${info.headings.join("\n")}\nTEXTO:\n${info.text}`);
  } catch (e) {
    console.log(`\n==================== ${url}\nERROR: ${e.message}`);
  }
  await page.close();
}
await browser.close();
