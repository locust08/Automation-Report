import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { AdvancedGenerationPanel } from "./advanced-loading-panel";

const render = (elapsedSeconds: number) =>
  renderToStaticMarkup(<AdvancedGenerationPanel title="Regenerating report" elapsedSeconds={elapsedSeconds} />);

const barValue = (html: string) => Number(/aria-valuenow="(\d+)"/.exec(html)?.[1]);

test("shows elapsed time, a bar that follows it, and the usual duration", () => {
  const html = render(130);

  assert.match(html, /Regenerating report/);
  assert.match(html, /2:10 elapsed/);
  assert.match(html, /Usually takes 2–5 minutes\. Keep this page open\./);
  assert.equal(barValue(render(0)), 0);
  assert.equal(barValue(render(120)), 48);
});

test("the bar never passes 95% before the report arrives", () => {
  assert.equal(barValue(render(240)), 95);
  assert.equal(barValue(render(900)), 95);
});

test("says it is taking longer than usual after five minutes", () => {
  assert.doesNotMatch(render(300), /Taking longer than usual/);
  assert.match(render(301), /Taking longer than usual\. Keep this page open\./);
});
