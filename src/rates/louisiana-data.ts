/**
 * Louisiana parish baseline local rates and Parish E-File domicile codes.
 * State rate is applied separately (5.00% effective 2025-01-01, Act 11 of 2024 3rd ES).
 * Parishwide/unincorporated local rates compiled from LATA city-to-parish tables and Parish E-File domicile codes.
 * Municipal and special-district rows cover first-class parishes; custom overrides are supported at lookup time.
 *
 * Published table dates are schedule metadata. Local versions keep a prior window from
 * 2018-07-01 so historical lookups (including 2024 4.45% state) resolve instead of failing.
 * Sub-parish domiciles keep their own published local rate across those windows instead of
 * inheriting the parish default. District levy-start dates still fail closed before the levy:
 * - 2815 Downtown Lafayette EDD: 2020-07-01 (1% EDD levy; LCG CAFR)
 * - 1702 / 1707 City of Baker: 2003-07-01 (Baker school 2% levy; city 2.5% from 2001-10-01)
 * - 3601 French Quarter EDD: 2021-10-01 (FQEDD Resolution R-2021-4)
 * West Feliciana parishwide local rate decreased from 5.00% to 4.50% on 2026-10-01.
 *
 * Table rows are parishCode|name|slug|defaultDomicile|defaultName|localRatePpm|effectiveDate|extras.
 * Extra domiciles are code~name~ppm~kind[~effectiveFrom], separated by semicolons.
 */
import { fail } from '../core/errors.ts';
import { TABLE_VERSION } from '../version.ts';
import type { LouisianaDomicileRecord, LouisianaParishRecord } from './types.ts';
import { localRateVersions } from './versions.ts';

const SRC = 'LATA city-to-parish rate tables; Louisiana Remote Sellers / Parish E-File domicile codes; LDR state rate 5.00% effective 2025-01-01';
const PRIOR_LOCAL_PPM: Readonly<Record<string, number>> = { 'west-feliciana': 50_000 };

const PARISH_TABLE = `
01|Acadia Parish|acadia|0100|Unincorporated Acadia Parish|42500|2025-01-01|
02|Allen Parish|allen|0200|Balance of Allen Parish|47000|2026-04-01|
03|Ascension Parish|ascension|0304|East Ascension Outside Gonzales or Sorrento|45000|2025-01-01|
04|Assumption Parish|assumption|0400|Assumption Parish|50000|2025-01-01|
05|Avoyelles Parish|avoyelles|0500|Balance of Avoyelles Parish|32500|2025-01-01|
06|Beauregard Parish|beauregard|0600|Balance of Beauregard Parish|47500|2026-07-01|
07|Bienville Parish|bienville|0700|Balance of Bienville Parish|30000|2026-07-01|
08|Bossier Parish|bossier|0800|Balance of Parish|42500|2025-01-01|
09|Caddo Parish|caddo|0900|Balance of Parish|33500|2025-07-01|0900~Balance of Parish~33500~parish;0904~Shreveport~46000~municipal
10|Calcasieu Parish|calcasieu|1008|Unincorporated Areas Except Ward 1|57500|2025-01-01|1001~City of Lake Charles~57500~municipal;1002~City of Sulphur~57500~municipal;1003~Town of Iowa~57500~municipal;1004~City of Dequincy~57500~municipal;1005~City of Westlake~57500~municipal;1006~Town of Vinton~57500~municipal;1007~Ward I Only Moss Bluff Gillis & Topsy~42500~special-district;1008~Unincorporated Areas Except Ward 1~57500~parish
11|Caldwell Parish|caldwell|1100|Parish Sales|50000|2025-01-01|
12|Cameron Parish|cameron|1201|Parish Sales|0|2025-01-01|
13|Catahoula Parish|catahoula|1300|Parish Sales|60000|2025-01-01|
14|Claiborne Parish|claiborne|1400|RURAL|36200|2025-01-01|
15|Concordia Parish|concordia|1500|Parish Sales|47500|2025-01-01|
16|De Soto Parish|de-soto|1600|Rural Parishwide|40000|2025-01-01|
17|East Baton Rouge Parish|east-baton-rouge|1700|East Baton Rouge Parish|55000|2025-01-01|1700~East Baton Rouge Parish~55000~parish;1701~City of Baton Rouge EBRP School District~55000~municipal;1702~City of Baker Baker School District~60000~municipal~2003-07-01;1707~City of Baker EBRP School District~60000~municipal~2003-07-01;1712~City of St George/EBR School Dist~55000~municipal
18|East Carroll Parish|east-carroll|1800|East Carroll Parish Sales|50000|2025-01-01|
19|East Feliciana Parish|east-feliciana|1900|East Feliciana Parish Wide|50000|2025-01-01|
20|Evangeline Parish|evangeline|2007|RURAL SALES|60000|2025-10-01|
21|Franklin Parish|franklin|2100|Rural Parish|40000|2025-01-01|
22|Grant Parish|grant|2200|Balance of Parish|40000|2025-01-01|
23|Iberia Parish|iberia|2300|Rural Parish|42500|2025-07-01|
24|Iberville Parish|iberville|2400|Parishwide excluding City of St. Gabriel & EDD|52500|2025-01-01|
25|Jackson Parish|jackson|2500|Balance of Parish|40000|2025-07-01|
26|Jefferson Parish|jefferson|2600|Jefferson Parishwide|47500|2025-01-01|2600~Jefferson Parishwide~47500~parish;2602~City of Harahan~55500~municipal
27|Jefferson Davis Parish|jefferson-davis|2700|Jefferson Davis Parish Unincorporated Areas|55000|2026-04-01|
28|Lafayette Parish|lafayette|2800|Unincorporated Parish of Lafayette|40000|2025-10-01|2800~Unincorporated Parish of Lafayette~40000~parish;2801~City of Lafayette~40000~municipal;2804~Town of Youngsville~55000~municipal;2815~Downtown Lafayette EDD~50000~special-district~2020-07-01
29|Lafourche Parish|lafourche|2911|North Unincorporated Area|46500|2025-01-01|2911~North Unincorporated Area~46500~parish;2912~South Unincorporated Area~54000~parish;2901~Thibodaux~53500~municipal
30|LaSalle Parish|lasalle|3000|LaSalle Parish Sales|30000|2025-01-01|
31|Lincoln Parish|lincoln|3100|Lincoln Balance of Parish|37500|2026-10-01|
32|Livingston Parish|livingston|3200|All Other Areas of Livingston Parish|40000|2025-01-01|
33|Madison Parish|madison|3300|Balance of Parish|35000|2025-01-01|
34|Morehouse Parish|morehouse|3400|Morehouse Parish Rural|40000|2025-04-01|
35|Natchitoches Parish|natchitoches|3500|Balance of Parish|40000|2025-01-01|
36|Orleans Parish|orleans|3600|Sales Tax Parishwide|50000|2025-01-01|3600~Sales Tax Parishwide~50000~parish;3601~French Quarter EDD~50000~special-district~2021-10-01
37|Ouachita Parish|ouachita|3700|East Ouachita Parish|59900|2026-07-01|
38|Plaquemines Parish|plaquemines|3800|Parish Wide|52500|2026-07-01|
39|Pointe Coupee Parish|pointe-coupee|3900|Balance of Pointe Coupee Parish|42500|2025-01-01|
40|Rapides Parish|rapides|4000|District #3 / all other areas|35000|2025-01-01|
41|Red River Parish|red-river|4100|Balance of Parish|45000|2025-01-01|
42|Richland Parish|richland|4200|Balance of Richland Parish|42500|2025-01-01|
43|Sabine Parish|sabine|4300|Balance of Sabine Parish - School Dist 2|46200|2025-01-01|
44|St. Bernard Parish|st-bernard|4400|St. Bernard Parish Wide|50000|2025-01-01|
45|St. Charles Parish|st-charles|4500|St. Charles Parish Wide|50000|2025-01-01|
46|St. Helena Parish|st-helena|4600|St. Helena Balance of Parish|50000|2025-01-01|
47|St. James Parish|st-james|4700|Outside Incorporated Municipality Areas|35000|2025-01-01|
48|St. John the Baptist Parish|st-john-the-baptist|4800|St. John Parish Wide|52500|2025-01-01|
49|St. Landry Parish|st-landry|4900|All other Areas of St Landry Parish|55500|2026-01-01|
50|St. Martin Parish|st-martin|5007|District 1|35000|2025-10-01|
51|St. Mary Parish|st-mary|5103|Wards 1,2,3,4,7 & 10|44500|2025-04-01|
52|St. Tammany Parish|st-tammany|5200|District No. 3|42500|2026-01-01|
53|Tangipahoa Parish|tangipahoa|5300|Balance of Tangipahoa Parish|35000|2025-04-01|
54|Tensas Parish|tensas|5400|Balance of Tensas Parish|57500|2025-01-01|
55|Terrebonne Parish|terrebonne|5500|Terrebonne Parish|55000|2025-01-01|
56|Union Parish|union|5600|Balance of Union Parish|50000|2025-01-01|
57|Vermilion Parish|vermilion|5700|Balance of Vermilion Parish outside Hospital Districts|37500|2025-04-01|
58|Vernon Parish|vernon|5800|Balance of Vernon Parish|40000|2025-01-01|
59|Washington Parish|washington|5906|ALL OTHER AREAS OF WASHINGTON PARISH|58300|2025-04-01|
60|Webster Parish|webster|6000|Balance of Webster Parish outside School Dist #6|30000|2025-01-01|
61|West Baton Rouge Parish|west-baton-rouge|6100|Parish of W.B.R.|52500|2025-01-01|
62|West Carroll Parish|west-carroll|6200|West Carroll Outside Oakgrove|55000|2025-01-01|
63|West Feliciana Parish|west-feliciana|6300|Balance of West Feliciana Parish|45000|2026-10-01|
64|Winn Parish|winn|6400|Winn Parish Outside the City of Winnfield|40000|2025-01-01|
`.trim();

function kindOf(raw: string): LouisianaDomicileRecord['kind'] {
  if (raw === 'parish' || raw === 'municipal' || raw === 'special-district') return raw;
  fail('INVALID_INPUT', `Invalid Louisiana domicile kind: ${raw}`);
}

function domicile(seed: {
  readonly code: string;
  readonly name: string;
  readonly ppm: number;
  readonly kind: LouisianaDomicileRecord['kind'];
  readonly from: string;
  readonly levyStart: boolean;
  readonly priorPpm: number;
}): LouisianaDomicileRecord {
  return {
    domicileCode: seed.code,
    name: seed.name,
    localRatePpm: seed.ppm,
    kind: seed.kind,
    versions: localRateVersions(seed.ppm, seed.from, seed.levyStart, seed.priorPpm),
  };
}

function parseExtra(raw: string, parishFrom: string): LouisianaDomicileRecord {
  const parts = raw.split('~');
  const ppm = Number(parts[2]);
  if (!Number.isInteger(ppm)) fail('INVALID_INPUT', `Invalid Louisiana domicile rate: ${raw}`);
  const levyStart = parts[4] !== undefined;
  return domicile({
    code: parts[0] ?? '',
    name: parts[1] ?? '',
    ppm,
    kind: kindOf(parts[3] ?? ''),
    from: parts[4] ?? parishFrom,
    levyStart,
    priorPpm: ppm,
  });
}

function parseDomiciles(
  raw: string,
  fallback: LouisianaDomicileRecord,
  parishFrom: string,
): LouisianaDomicileRecord[] {
  if (raw.length === 0) return [fallback];
  const rows = raw.split(';').map((item) => parseExtra(item, parishFrom));
  return rows.some((row) => row.domicileCode === fallback.domicileCode) ? rows : [fallback, ...rows];
}

function parishParts(line: string): { readonly parts: string[]; readonly ppm: number; readonly effectiveDate: string } {
  const parts = line.split('|');
  const ppm = Number(parts[5]);
  if (parts.length !== 8 || !Number.isInteger(ppm)) fail('INVALID_INPUT', `Invalid Louisiana parish row: ${line}`);
  return { parts, ppm, effectiveDate: parts[6] ?? '' };
}

function field(parts: readonly string[], index: number): string {
  return parts[index] ?? '';
}

function parseParish(line: string): LouisianaParishRecord {
  const row = parishParts(line);
  const slug = field(row.parts, 2);
  const priorPpm = PRIOR_LOCAL_PPM[slug] ?? row.ppm;
  const fallback = domicile({
    code: field(row.parts, 3),
    name: field(row.parts, 4),
    ppm: row.ppm,
    kind: 'parish',
    from: row.effectiveDate,
    levyStart: false,
    priorPpm,
  });
  return {
    parishCode: field(row.parts, 0),
    name: field(row.parts, 1),
    slug,
    defaultDomicileCode: field(row.parts, 3),
    defaultDomicileName: field(row.parts, 4),
    localRatePpm: row.ppm,
    tableVersion: TABLE_VERSION,
    effectiveDate: row.effectiveDate,
    effectiveFrom: row.effectiveDate,
    effectiveTo: null,
    source: SRC,
    versions: localRateVersions(row.ppm, row.effectiveDate, false, priorPpm),
    domiciles: parseDomiciles(field(row.parts, 7), fallback, row.effectiveDate),
  };
}

/** All 64 Louisiana parishes. */
export const LOUISIANA_PARISHES: readonly LouisianaParishRecord[] = PARISH_TABLE.split('\n').map(parseParish);
