// Retakes the README pictures. Start tools/dev_server.py first, then: node tools/make_demo.js
// Needs Playwright (npm i playwright) and ffmpeg for the GIF.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const fs = require("fs"), os = require("os"), path = require("path");
const docs = path.join(__dirname, "..", "docs"), frames = fs.mkdtempSync(path.join(os.tmpdir(), "bb-"));

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1200, height: 760 }, deviceScaleFactor: 2 });
  await page.goto("http://127.0.0.1:8765");
  await page.waitForFunction("window.appReady");
  const nav = name => page.click(`#nav button:has-text("${name}")`);
  const still = async name => { await page.mouse.move(5, 750); await page.waitForTimeout(300); await page.screenshot({ path: path.join(docs, name) }); };

  await still("today.png");
  await nav("Goals"); await still("goals.png");
  await nav("Notes"); await still("notes.png");
  await nav("Skills"); await still("skills.png");
  await nav("Graph"); await page.evaluate(() => openNode("p_priya")); await still("graph.png");
  await nav("Money"); await page.click('[aria-label="Previous month"]'); await still("money.png");
  await page.evaluate(() => { const main = document.querySelector("#main"), heading = [...main.querySelectorAll("h2")].find(x => x.textContent === "Still to come"); main.scrollTop += heading.getBoundingClientRect().top - 24; }); await still("bills.png");
  await nav("People"); await page.evaluate(() => { D.settings.theme = "dark"; render(); }); await still("people-dark.png");
  await page.evaluate(() => { D.settings.theme = "light"; go("today"); });

  let n = 0;
  const list = [];
  const frame = async seconds => { const file = path.join(frames, `${n++}.png`); await page.screenshot({ path: file }); list.push(`file '${file}'\nduration ${seconds}`); };
  const type = async (locator, text) => { await locator.click(); for (const part of text.match(/.{1,4}/g)) { await page.keyboard.type(part); await frame(0.1); } };
  await frame(1.5);
  await page.click("text=Add person"); await frame(0.6);
  await type(page.getByLabel("Name", { exact: true }), "Nora Blake");
  await type(page.getByLabel("Company", { exact: true }), "Fernway Robotics");
  await type(page.getByLabel("Where did you come across them?"), "Founders group chat");
  await type(page.getByLabel("First next step (optional)"), "Reply to their question"); await frame(0.6);
  await page.click("dialog .btn.main"); await page.waitForSelector('#drawer h1:has-text("Nora")'); await page.waitForTimeout(300); await frame(2);
  await nav("Graph"); await page.waitForTimeout(400); await frame(1.2);
  const at = await page.evaluate(() => { const g = [...graph.nodes.values()].find(x => x.name === "Nora Blake"), r = graph.canvas.getBoundingClientRect(); return [r.left + g.x * graph.zoom + graph.x, r.top + g.y * graph.zoom + graph.y]; });
  await page.mouse.move(...at); await page.waitForTimeout(100); await frame(2);
  await nav("Today"); await frame(1);
  await page.click('[aria-label="Mark done: Ask for an intro to Priya"]'); await frame(0.6);
  await type(page.getByLabel("Anything worth remembering?"), "Happy to introduce us!");
  await type(page.getByLabel("What's the next step? (leave empty for none)"), "Send a short intro text"); await frame(0.8);
  await page.click("dialog .btn.main"); await page.waitForTimeout(400); await frame(2.2);
  await nav("Money"); await page.click('[aria-label="Previous month"]'); await page.waitForTimeout(300); await frame(2.5);
  await browser.close();
  fs.writeFileSync(path.join(frames, "list.txt"), list.join("\n") + `\nfile '${path.join(frames, `${n - 1}.png`)}'`);
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", path.join(frames, "list.txt"), "-vf",
    "scale=1000:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=none", "-fps_mode", "vfr", path.join(docs, "demo.gif")]);
  fs.rmSync(frames, { recursive: true });
})().catch(error => { console.error(error); process.exit(1); });
