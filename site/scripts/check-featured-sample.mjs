import assert from "node:assert/strict";
import sharp from "sharp";
import { featuredRow } from "../src/lib/illustration.ts";
import { specimenFraming } from "../src/scene/timeline.ts";

export async function checkFeaturedSample(browser, origin, film) {
  const sample = film.samples.find(row => row.id === featuredRow);
  const positive = sample.votes.filter(Boolean).length;
  for (const [width,height,live] of [[1440,900,true],[390,844,true],[320,568,false]]) {
    const page = await browser.newPage({viewport:{width,height}, javaScriptEnabled:live});
    try {
      await page.goto(origin + (live ? "/?film=0" : "/"));
      let assetWidth = width, assetHeight = height;
      if (live) {
        await page.waitForFunction(() => window.__film);
        await page.evaluate(() => window.__film.seek(0));
        assert.equal(await page.locator("#film").getAttribute("data-tier"), "scene");
      } else {
        [assetWidth, assetHeight] = await page.locator(".film-poster img").evaluate(async img => {
          await img.decode();
          return [img.naturalWidth, img.naturalHeight];
        });
      }
      const copy = page.locator(".film-cue").first();
      assert.equal(await copy.locator("h2").innerText(), "Sample " + sample.id);
      assert.deepEqual(await copy.locator("li").allInnerTexts(),
        [(sample.votes.length-positive) + " benign votes", positive + " malignant votes"]);
      const copyBox = await copy.boundingBox();
      const notice = await page.locator(".film-copy .study-note").boundingBox();
      const controls = await page.locator(".transport").boundingBox();
      assert.ok(notice.y >= 0 && copyBox.y + copyBox.height < controls.y);

      const scale = Math.min(width / assetWidth, height / assetHeight);
      const { x, y, radius } = specimenFraming(assetWidth,assetHeight,false);
      const cx = (width-assetWidth*scale)/2 + x*scale;
      const cy = (height-assetHeight*scale)/2 + (assetHeight-y)*scale;
      const orbit = radius * .91 * scale;
      const {data, info} = await sharp(await page.screenshot()).removeAlpha().raw()
        .toBuffer({resolveWithObject:true});
      for (const [i,vote] of sample.votes.entries()) {
        const angle = i*2*Math.PI/sample.votes.length - Math.PI/2;
        const px = Math.floor(cx + orbit*Math.cos(angle));
        const py = Math.floor(cy + orbit*Math.sin(angle));
        assert.ok(py < controls.y && (py > copyBox.y + copyBox.height || px > copyBox.x + copyBox.width),
          "Opening vote covered by page text or controls at " + width);
        const offset = (py*info.width+px)*info.channels;
        const [r,g,b] = data.slice(offset,offset+3);
        assert.ok(vote ? r > g + 9 && g > b + 9 : g > r + 4,
          JSON.stringify({width,height,live,model:film.model_names[i],vote,px,py,r,g,b}));
      }
    } finally {
      await page.close();
    }
  }
}
