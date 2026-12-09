// Semantics ported from DigitalBee's structured-reporting/demand-gen collector.
export const demandMetrics = ["impressions", "clicks", "spend", "conversions", "ctr", "cpc", "cpm"] as const;
export type DemandMetric = typeof demandMetrics[number];
export type DemandValues = Record<DemandMetric, number | null>;
export type DemandNativeRow = {
  metrics?: Record<string, unknown>;
  segments?: { adFormatType?: string; device?: string };
  adGroupCriterion?: { type?: string; criterionId?: string; userInterest?: { userInterestCategory?: string } };
};
export interface DemandAudienceRow { id: string; name: string; metrics: DemandValues }
export const demandFormats = ["In-feed", "In-stream", "Shorts"] as const;
export const demandDevices = ["Desktop", "Mobile", "Tablet", "TV"] as const;
export const otherDemandFormat = "Other / unknown";
export interface DemandCell { format: string; device: string; metrics: DemandValues }
// impressions is null when period delivery could not be read.
export interface DemandCampaign { id: string; name: string; impressions: number | null }
export interface DemandGenPayload {
  account: { id: string; name: string; currency: string; timezone: string };
  startDate: string; endDate: string;
  campaigns: DemandCampaign[];
  campaignId: string | null;
  inMarket: DemandAudienceRow[]; affinity: DemandAudienceRow[];
  cells: DemandCell[]; unmapped: DemandCell[];
  unresolved: DemandAudienceRow[];
  // Non-interest criterion types seen in audience delivery; null when audience coverage is unknown.
  otherAudienceTypes: string[] | null;
  warnings: string[];
  complete: boolean;
}

export function aggregateDemandMetrics(rows: DemandNativeRow[]): DemandValues {
  const sum = (field: string) => {
    const values = rows.map((row) => row.metrics?.[field]);
    if (!rows.length || values.some((v) => v === null || v === undefined || v === "" || !Number.isFinite(Number(v)))) return null;
    return values.reduce<number>((total, value) => total + Number(value), 0);
  };
  const impressions = sum("impressions"), clicks = sum("clicks"), conversions = sum("conversions"), micros = sum("costMicros");
  const spend = micros === null ? null : micros / 1e6;
  const ratio = (a: number | null, b: number | null, scale = 1) => a === null || b === null || b === 0 ? null : a / b * scale;
  return { impressions, clicks, conversions, spend, ctr: ratio(clicks, impressions, 100), cpc: ratio(spend, clicks), cpm: ratio(spend, impressions, 1000) };
}

export function buildDemandMatrix(rows: DemandNativeRow[]) {
  const formats: Record<string, string> = { INFEED: "In-feed", INSTREAM_SKIPPABLE: "In-stream", INSTREAM_NON_SKIPPABLE: "In-stream", BUMPER: "In-stream", SHORTS: "Shorts" };
  const devices: Record<string, string> = { DESKTOP: "Desktop", MOBILE: "Mobile", TABLET: "Tablet", CONNECTED_TV: "TV" };
  const groups = new Map<string, DemandNativeRow[]>();
  for (const row of rows) {
    const format = formats[row.segments?.adFormatType ?? ""] ?? otherDemandFormat;
    const device = devices[row.segments?.device ?? ""] ?? row.segments?.device ?? "UNKNOWN";
    const key = `${format}|${device}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const rowFormats = [...demandFormats, ...([...groups.keys()].some((key) => key.startsWith(`${otherDemandFormat}|`)) ? [otherDemandFormat] : [])];
  const cells = rowFormats.flatMap((format) => demandDevices.map((device) => ({ format, device, metrics: aggregateDemandMetrics(groups.get(`${format}|${device}`) ?? []) })));
  const unmapped = [...groups].filter(([key]) => !cells.some((cell) => key === `${cell.format}|${cell.device}`)).map(([key, data]) => ({ format: key.split("|")[0], device: key.split("|")[1], metrics: aggregateDemandMetrics(data) }));
  return { cells, unmapped };
}

export function buildDemandAudiences(rows: DemandNativeRow[], taxonomy: Map<string, { name: string; type: string }>) {
  const groups = new Map<string, DemandNativeRow[]>();
  let excluded = 0;
  const otherTypes = new Set<string>();
  for (const row of rows) {
    if (row.adGroupCriterion?.type !== "USER_INTEREST") { excluded++; otherTypes.add(row.adGroupCriterion?.type ?? "UNKNOWN"); continue; }
    const ref = row.adGroupCriterion.userInterest?.userInterestCategory ?? "UNKNOWN";
    groups.set(ref, [...(groups.get(ref) ?? []), row]);
  }
  const inMarket: DemandAudienceRow[] = [], affinity: DemandAudienceRow[] = [], unresolved: DemandAudienceRow[] = [];
  for (const [id, data] of groups) {
    const category = taxonomy.get(id);
    const target = category?.type === "IN_MARKET" ? inMarket : category?.type === "AFFINITY" ? affinity : unresolved;
    target.push({ id, name: category?.name ?? id, metrics: aggregateDemandMetrics(data) });
  }
  return { inMarket, affinity, unresolved, excluded, otherTypes: [...otherTypes].sort() };
}

// Busiest campaign first, so the page does not open on one that never ran in the period.
export function rankDemandCampaigns(campaigns: { id: string; name: string }[], delivery: { campaign?: { id?: string }; metrics?: Record<string, unknown> }[], complete: boolean): DemandCampaign[] {
  const impressions = new Map<string, number>();
  for (const row of delivery) {
    const id = row.campaign?.id, value = Number(row.metrics?.impressions);
    if (id && Number.isFinite(value)) impressions.set(id, (impressions.get(id) ?? 0) + value);
  }
  return campaigns
    .map(({ id, name }) => ({ id, name, impressions: impressions.get(id) ?? (complete ? 0 : null) }))
    .sort((a, b) => (b.impressions ?? 0) - (a.impressions ?? 0) || a.name.localeCompare(b.name));
}

export function emptyAudienceReason(title: string, impressions: number | null | undefined, otherTypes: string[] | null) {
  if (otherTypes === null) return `${title} data is unavailable. See the warning above.`;
  if (impressions === 0) return "This campaign had no delivery in the selected period.";
  const sources = otherTypes.map((type) => type === "USER_LIST" ? "your data lists" : type.toLowerCase().replaceAll("_", " ")).join(", ");
  return `Google reported no ${title} targeting for this campaign in this period.${sources ? ` Its audience delivery came from ${sources}.` : ""}`;
}

// Keep repeated observations: identical rows can represent distinct criteria/pages.
export async function readDemandPages<T>(read: (token?: string) => Promise<{ results?: T[]; nextPageToken?: string }>) {
  const rows: T[] = [], tokens = new Set<string>();
  let token: string | undefined;
  for (let page = 0; page < 100; page++) {
    let result;
    try { result = await read(token); } catch (error) {
      if (error && typeof error === "object" && "category" in error && ["permission", "oauth"].includes(String(error.category))) throw error;
      if (!rows.length) throw error;
      return { rows, complete: false, reason: "Later page failed; earlier observations retained. Retry to complete coverage." };
    }
    if (result.results !== undefined && !Array.isArray(result.results)) throw new Error("Invalid Google reporting payload.");
    if (result.results?.some((row) => !row || typeof row !== "object" || Array.isArray(row))) throw new Error("Invalid Google reporting row.");
    rows.push(...(result.results ?? []));
    if (!result.nextPageToken) return { rows, complete: true, reason: null };
    if (tokens.has(result.nextPageToken)) break;
    token = result.nextPageToken;
    tokens.add(token);
  }
  return { rows, complete: false, reason: "Pagination limit or repeated continuation token; coverage is partial." };
}
