import { strict as assert } from "node:assert";
import { test } from "node:test";
import { aggregateDemandMetrics, buildDemandMatrix, buildDemandAudiences, readDemandPages, rankDemandCampaigns, emptyAudienceReason } from "./demand-gen";
import { fetchGoogleDemandGen } from "./google";

test("aggregate additive observations before ratios; preserve zero and missing", () => {
  const value = aggregateDemandMetrics([{ metrics: { impressions: "100", clicks: "5", costMicros: "1000000", conversions: 0 } }, { metrics: { impressions: 300, clicks: 15, costMicros: 3000000, conversions: 0 } }]);
  assert.equal(value.ctr, 5);
  assert.equal(value.cpm, 10);
  assert.equal(value.conversions, 0);
  assert.equal(aggregateDemandMetrics([{ metrics: { impressions: 0, clicks: 0 } }]).ctr, null);
  assert.equal(aggregateDemandMetrics([{ metrics: { impressions: 10 } }]).clicks, null);
});

test("unrecognised formats get their own row so matrix totals match Google Ads", () => {
  const matrix = buildDemandMatrix([
    { segments: { adFormatType: "UNKNOWN", device: "MOBILE" }, metrics: { impressions: 10 } },
    { segments: { adFormatType: "UNSPECIFIED", device: "MOBILE" }, metrics: { impressions: 5 } },
    { segments: { adFormatType: "SHORTS", device: "OTHER" }, metrics: { impressions: 1 } },
  ]);
  assert.equal(matrix.cells.length, 16);
  assert.equal(matrix.cells.find((cell) => cell.format === "Other / unknown" && cell.device === "Mobile")?.metrics.impressions, 15);
  assert.deepEqual(matrix.unmapped.map((cell) => `${cell.format}|${cell.device}`), ["Shorts|OTHER"]);
});

test("no other-format row when every format is recognised", () => {
  assert.equal(buildDemandMatrix([{ segments: { adFormatType: "INFEED", device: "MOBILE" }, metrics: { impressions: 1 } }]).cells.length, 12);
});

test("campaigns are ranked by period impressions, then name", () => {
  const campaigns = [{ id: "1", name: "A paused" }, { id: "2", name: "C busy" }, { id: "3", name: "B quiet" }];
  const rows = [{ campaign: { id: "2" }, metrics: { impressions: "900" } }, { campaign: { id: "3" }, metrics: { impressions: 10 } }];
  assert.deepEqual(rankDemandCampaigns(campaigns, rows, true).map((c) => [c.id, c.impressions]), [["2", 900], ["3", 10], ["1", 0]]);
  // Missing rows mean "unknown", not "no delivery", when coverage is partial.
  assert.deepEqual(rankDemandCampaigns(campaigns, [], false).map((c) => [c.name, c.impressions]), [["A paused", null], ["B quiet", null], ["C busy", null]]);
});

test("empty audience panel states why", () => {
  assert.equal(emptyAudienceReason("Affinity", 0, []), "This campaign had no delivery in the selected period.");
  assert.equal(emptyAudienceReason("Affinity", 500, []), "Google reported no Affinity targeting for this campaign in this period.");
  assert.equal(emptyAudienceReason("In-market", 500, ["USER_LIST"]), "Google reported no In-market targeting for this campaign in this period. Its audience delivery came from your data lists.");
  assert.equal(emptyAudienceReason("In-market", null, null), "In-market data is unavailable. See the warning above.");
});

test("pagination retains duplicates and earlier pages on failure", async () => {
  const row = { metrics: { impressions: 1 } };
  const complete = await readDemandPages(async (token) => token ? { results: [row] } : { results: [row], nextPageToken: "next" });
  assert.equal(complete.rows.length, 2);
  assert.equal(complete.complete, true);
  const partial = await readDemandPages(async (token) => { if (token) throw new Error("timeout"); return { results: [row], nextPageToken: "next" }; });
  assert.equal(partial.rows.length, 1);
  assert.equal(partial.complete, false);
});

test("only direct measured interests are classified, with nullable native zeros", () => {
  const ref = "customers/1234567890/userInterests/5";
  const result = buildDemandAudiences([
    { adGroupCriterion: { type: "USER_INTEREST", userInterest: { userInterestCategory: ref } }, metrics: { impressions: 0, clicks: 0, costMicros: 0, conversions: 0 } },
    { adGroupCriterion: { type: "AUDIENCE", userInterest: { userInterestCategory: ref } }, metrics: { impressions: 500 } },
    { adGroupCriterion: { type: "USER_INTEREST", userInterest: { userInterestCategory: "unknown" } }, metrics: { impressions: 5 } },
  ], new Map([[ref, { name: "Furniture", type: "IN_MARKET" }]]));
  assert.equal(result.inMarket[0].metrics.impressions, 0);
  assert.equal(result.inMarket[0].metrics.ctr, null);
  assert.equal(result.affinity.length, 0);
  assert.equal(result.unresolved.length, 1);
  assert.equal(result.excluded, 1);
  assert.deepEqual(result.otherTypes, ["AUDIENCE"]);
});

test("collector validates campaign ownership and shares period across native queries", async () => {
  const original = globalThis.fetch;
  const seen: string[] = [];
  globalThis.fetch = async (url, options) => {
    if (String(url).includes("oauth2")) return Response.json({ access_token: "fixture", expires_in: 3600 });
    if (String(url).endsWith("listAccessibleCustomers")) return Response.json({ resourceNames: ["customers/1234567890"] });
    const query = JSON.parse(String(options?.body)).query as string;
    seen.push(query);
    if (String(url).endsWith("searchStream")) return Response.json([{ results: [{ customer: { id: "1234567890" } }] }]);
    const data = query.includes("campaign.advertising_channel_type") ? (query.includes("metrics.impressions") ? [{ campaign: { id: "2" }, metrics: { impressions: "40" } }] : [{ campaign: { id: "1", name: "Demand" } }, { campaign: { id: "2", name: "Zeta" } }])
      : query.includes("customer.descriptive_name") ? [{ customer: { descriptiveName: "Fixture", currencyCode: "MYR", timeZone: "Asia/Kuala_Lumpur" } }]
      : query.includes("ad_group_audience_view") ? [{ adGroupCriterion: { type: "USER_INTEREST", userInterest: { userInterestCategory: "customers/1234567890/userInterests/5" } }, metrics: { impressions: 0, clicks: 0, costMicros: 0, conversions: 0 } }]
      : query.includes("FROM user_interest") ? [{ userInterest: { resourceName: "customers/1234567890/userInterests/5", name: "Furniture", taxonomyType: "IN_MARKET" } }]
      : [{ segments: { adFormatType: "INFEED", device: "MOBILE" }, metrics: { impressions: 100, clicks: 5, costMicros: 1000000, conversions: 1 } }];
    return Response.json({ results: data });
  };
  const input = { customerId: "1234567890", apiVersion: "v25", accessToken: null, clientId: crypto.randomUUID(), clientSecret: "fixture", refreshToken: "fixture", loginCustomerId: null, accessPath: "Personal", startDate: "2026-09-01", endDate: "2026-09-30" };
  try {
    const report = await fetchGoogleDemandGen(input, "1");
    assert.equal(report.inMarket[0].metrics.impressions, 0);
    assert.equal(report.cells.find((cell) => cell.format === "In-feed" && cell.device === "Mobile")?.metrics.ctr, 5);
    const metricQueries = seen.filter((query) => query.includes("metrics.impressions"));
    assert.ok(metricQueries.every((query) => query.includes("2026-09-01")));
    assert.ok(metricQueries.filter((query) => !query.includes("campaign.advertising_channel_type")).every((query) => query.includes("campaign.id = 1")));
    assert.deepEqual(report.campaigns.map((campaign) => [campaign.id, campaign.impressions]), [["2", 40], ["1", 0]]);
    assert.deepEqual(report.otherAudienceTypes, []);
    await assert.rejects(fetchGoogleDemandGen(input, "999"), /belonging to this Google account/);
  } finally { globalThis.fetch = original; }
});
