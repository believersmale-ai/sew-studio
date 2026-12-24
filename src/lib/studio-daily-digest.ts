import { createHash, timingSafeEqual } from "node:crypto";
import type { Pool } from "pg";

// IANA zone.tab country-to-zone mapping. Multiple zones are retained;
// use a time-specific greeting only when all possible local times agree.
const countryZones: Record<string, string[]> = {
 "AD": [
  "Europe/Andorra"
 ],
 "AE": [
  "Asia/Dubai"
 ],
 "AF": [
  "Asia/Kabul"
 ],
 "AG": [
  "America/Antigua"
 ],
 "AI": [
  "America/Anguilla"
 ],
 "AL": [
  "Europe/Tirane"
 ],
 "AM": [
  "Asia/Yerevan"
 ],
 "AO": [
  "Africa/Luanda"
 ],
 "AQ": [
  "Antarctica/McMurdo",
  "Antarctica/Casey",
  "Antarctica/Davis",
  "Antarctica/DumontDUrville",
  "Antarctica/Mawson",
  "Antarctica/Palmer",
  "Antarctica/Rothera",
  "Antarctica/Syowa",
  "Antarctica/Troll",
  "Antarctica/Vostok"
 ],
 "AR": [
  "America/Argentina/Buenos_Aires",
  "America/Argentina/Cordoba",
  "America/Argentina/Salta",
  "America/Argentina/Jujuy",
  "America/Argentina/Tucuman",
  "America/Argentina/Catamarca",
  "America/Argentina/La_Rioja",
  "America/Argentina/San_Juan",
  "America/Argentina/Mendoza",
  "America/Argentina/San_Luis",
  "America/Argentina/Rio_Gallegos",
  "America/Argentina/Ushuaia"
 ],
 "AS": [
  "Pacific/Pago_Pago"
 ],
 "AT": [
  "Europe/Vienna"
 ],
 "AU": [
  "Australia/Lord_Howe",
  "Antarctica/Macquarie",
  "Australia/Hobart",
  "Australia/Melbourne",
  "Australia/Sydney",
  "Australia/Broken_Hill",
  "Australia/Brisbane",
  "Australia/Lindeman",
  "Australia/Adelaide",
  "Australia/Darwin",
  "Australia/Perth",
  "Australia/Eucla"
 ],
 "AW": [
  "America/Aruba"
 ],
 "AX": [
  "Europe/Mariehamn"
 ],
 "AZ": [
  "Asia/Baku"
 ],
 "BA": [
  "Europe/Sarajevo"
 ],
 "BB": [
  "America/Barbados"
 ],
 "BD": [
  "Asia/Dhaka"
 ],
 "BE": [
  "Europe/Brussels"
 ],
 "BF": [
  "Africa/Ouagadougou"
 ],
 "BG": [
  "Europe/Sofia"
 ],
 "BH": [
  "Asia/Bahrain"
 ],
 "BI": [
  "Africa/Bujumbura"
 ],
 "BJ": [
  "Africa/Porto-Novo"
 ],
 "BL": [
  "America/St_Barthelemy"
 ],
 "BM": [
  "Atlantic/Bermuda"
 ],
 "BN": [
  "Asia/Brunei"
 ],
 "BO": [
  "America/La_Paz"
 ],
 "BQ": [
  "America/Kralendijk"
 ],
 "BR": [
  "America/Noronha",
  "America/Belem",
  "America/Fortaleza",
  "America/Recife",
  "America/Araguaina",
  "America/Maceio",
  "America/Bahia",
  "America/Sao_Paulo",
  "America/Campo_Grande",
  "America/Cuiaba",
  "America/Santarem",
  "America/Porto_Velho",
  "America/Boa_Vista",
  "America/Manaus",
  "America/Eirunepe",
  "America/Rio_Branco"
 ],
 "BS": [
  "America/Nassau"
 ],
 "BT": [
  "Asia/Thimphu"
 ],
 "BW": [
  "Africa/Gaborone"
 ],
 "BY": [
  "Europe/Minsk"
 ],
 "BZ": [
  "America/Belize"
 ],
 "CA": [
  "America/St_Johns",
  "America/Halifax",
  "America/Glace_Bay",
  "America/Moncton",
  "America/Goose_Bay",
  "America/Blanc-Sablon",
  "America/Toronto",
  "America/Iqaluit",
  "America/Atikokan",
  "America/Winnipeg",
  "America/Resolute",
  "America/Rankin_Inlet",
  "America/Regina",
  "America/Swift_Current",
  "America/Edmonton",
  "America/Cambridge_Bay",
  "America/Inuvik",
  "America/Vancouver",
  "America/Creston",
  "America/Dawson_Creek",
  "America/Fort_Nelson",
  "America/Whitehorse",
  "America/Dawson"
 ],
 "CC": [
  "Indian/Cocos"
 ],
 "CD": [
  "Africa/Kinshasa",
  "Africa/Lubumbashi"
 ],
 "CF": [
  "Africa/Bangui"
 ],
 "CG": [
  "Africa/Brazzaville"
 ],
 "CH": [
  "Europe/Zurich"
 ],
 "CI": [
  "Africa/Abidjan"
 ],
 "CK": [
  "Pacific/Rarotonga"
 ],
 "CL": [
  "America/Santiago",
  "America/Coyhaique",
  "America/Punta_Arenas",
  "Pacific/Easter"
 ],
 "CM": [
  "Africa/Douala"
 ],
 "CN": [
  "Asia/Shanghai",
  "Asia/Urumqi"
 ],
 "CO": [
  "America/Bogota"
 ],
 "CR": [
  "America/Costa_Rica"
 ],
 "CU": [
  "America/Havana"
 ],
 "CV": [
  "Atlantic/Cape_Verde"
 ],
 "CW": [
  "America/Curacao"
 ],
 "CX": [
  "Indian/Christmas"
 ],
 "CY": [
  "Asia/Nicosia",
  "Asia/Famagusta"
 ],
 "CZ": [
  "Europe/Prague"
 ],
 "DE": [
  "Europe/Berlin",
  "Europe/Busingen"
 ],
 "DJ": [
  "Africa/Djibouti"
 ],
 "DK": [
  "Europe/Copenhagen"
 ],
 "DM": [
  "America/Dominica"
 ],
 "DO": [
  "America/Santo_Domingo"
 ],
 "DZ": [
  "Africa/Algiers"
 ],
 "EC": [
  "America/Guayaquil",
  "Pacific/Galapagos"
 ],
 "EE": [
  "Europe/Tallinn"
 ],
 "EG": [
  "Africa/Cairo"
 ],
 "EH": [
  "Africa/El_Aaiun"
 ],
 "ER": [
  "Africa/Asmara"
 ],
 "ES": [
  "Europe/Madrid",
  "Africa/Ceuta",
  "Atlantic/Canary"
 ],
 "ET": [
  "Africa/Addis_Ababa"
 ],
 "FI": [
  "Europe/Helsinki"
 ],
 "FJ": [
  "Pacific/Fiji"
 ],
 "FK": [
  "Atlantic/Stanley"
 ],
 "FM": [
  "Pacific/Chuuk",
  "Pacific/Pohnpei",
  "Pacific/Kosrae"
 ],
 "FO": [
  "Atlantic/Faroe"
 ],
 "FR": [
  "Europe/Paris"
 ],
 "GA": [
  "Africa/Libreville"
 ],
 "GB": [
  "Europe/London"
 ],
 "GD": [
  "America/Grenada"
 ],
 "GE": [
  "Asia/Tbilisi"
 ],
 "GF": [
  "America/Cayenne"
 ],
 "GG": [
  "Europe/Guernsey"
 ],
 "GH": [
  "Africa/Accra"
 ],
 "GI": [
  "Europe/Gibraltar"
 ],
 "GL": [
  "America/Nuuk",
  "America/Danmarkshavn",
  "America/Scoresbysund",
  "America/Thule"
 ],
 "GM": [
  "Africa/Banjul"
 ],
 "GN": [
  "Africa/Conakry"
 ],
 "GP": [
  "America/Guadeloupe"
 ],
 "GQ": [
  "Africa/Malabo"
 ],
 "GR": [
  "Europe/Athens"
 ],
 "GS": [
  "Atlantic/South_Georgia"
 ],
 "GT": [
  "America/Guatemala"
 ],
 "GU": [
  "Pacific/Guam"
 ],
 "GW": [
  "Africa/Bissau"
 ],
 "GY": [
  "America/Guyana"
 ],
 "HK": [
  "Asia/Hong_Kong"
 ],
 "HN": [
  "America/Tegucigalpa"
 ],
 "HR": [
  "Europe/Zagreb"
 ],
 "HT": [
  "America/Port-au-Prince"
 ],
 "HU": [
  "Europe/Budapest"
 ],
 "ID": [
  "Asia/Jakarta",
  "Asia/Pontianak",
  "Asia/Makassar",
  "Asia/Jayapura"
 ],
 "IE": [
  "Europe/Dublin"
 ],
 "IL": [
  "Asia/Jerusalem"
 ],
 "IM": [
  "Europe/Isle_of_Man"
 ],
 "IN": [
  "Asia/Kolkata"
 ],
 "IO": [
  "Indian/Chagos"
 ],
 "IQ": [
  "Asia/Baghdad"
 ],
 "IR": [
  "Asia/Tehran"
 ],
 "IS": [
  "Atlantic/Reykjavik"
 ],
 "IT": [
  "Europe/Rome"
 ],
 "JE": [
  "Europe/Jersey"
 ],
 "JM": [
  "America/Jamaica"
 ],
 "JO": [
  "Asia/Amman"
 ],
 "JP": [
  "Asia/Tokyo"
 ],
 "KE": [
  "Africa/Nairobi"
 ],
 "KG": [
  "Asia/Bishkek"
 ],
 "KH": [
  "Asia/Phnom_Penh"
 ],
 "KI": [
  "Pacific/Tarawa",
  "Pacific/Kanton",
  "Pacific/Kiritimati"
 ],
 "KM": [
  "Indian/Comoro"
 ],
 "KN": [
  "America/St_Kitts"
 ],
 "KP": [
  "Asia/Pyongyang"
 ],
 "KR": [
  "Asia/Seoul"
 ],
 "KW": [
  "Asia/Kuwait"
 ],
 "KY": [
  "America/Cayman"
 ],
 "KZ": [
  "Asia/Almaty",
  "Asia/Qyzylorda",
  "Asia/Qostanay",
  "Asia/Aqtobe",
  "Asia/Aqtau",
  "Asia/Atyrau",
  "Asia/Oral"
 ],
 "LA": [
  "Asia/Vientiane"
 ],
 "LB": [
  "Asia/Beirut"
 ],
 "LC": [
  "America/St_Lucia"
 ],
 "LI": [
  "Europe/Vaduz"
 ],
 "LK": [
  "Asia/Colombo"
 ],
 "LR": [
  "Africa/Monrovia"
 ],
 "LS": [
  "Africa/Maseru"
 ],
 "LT": [
  "Europe/Vilnius"
 ],
 "LU": [
  "Europe/Luxembourg"
 ],
 "LV": [
  "Europe/Riga"
 ],
 "LY": [
  "Africa/Tripoli"
 ],
 "MA": [
  "Africa/Casablanca"
 ],
 "MC": [
  "Europe/Monaco"
 ],
 "MD": [
  "Europe/Chisinau"
 ],
 "ME": [
  "Europe/Podgorica"
 ],
 "MF": [
  "America/Marigot"
 ],
 "MG": [
  "Indian/Antananarivo"
 ],
 "MH": [
  "Pacific/Majuro",
  "Pacific/Kwajalein"
 ],
 "MK": [
  "Europe/Skopje"
 ],
 "ML": [
  "Africa/Bamako"
 ],
 "MM": [
  "Asia/Yangon"
 ],
 "MN": [
  "Asia/Ulaanbaatar",
  "Asia/Hovd"
 ],
 "MO": [
  "Asia/Macau"
 ],
 "MP": [
  "Pacific/Saipan"
 ],
 "MQ": [
  "America/Martinique"
 ],
 "MR": [
  "Africa/Nouakchott"
 ],
 "MS": [
  "America/Montserrat"
 ],
 "MT": [
  "Europe/Malta"
 ],
 "MU": [
  "Indian/Mauritius"
 ],
 "MV": [
  "Indian/Maldives"
 ],
 "MW": [
  "Africa/Blantyre"
 ],
 "MX": [
  "America/Mexico_City",
  "America/Cancun",
  "America/Merida",
  "America/Monterrey",
  "America/Matamoros",
  "America/Chihuahua",
  "America/Ciudad_Juarez",
  "America/Ojinaga",
  "America/Mazatlan",
  "America/Bahia_Banderas",
  "America/Hermosillo",
  "America/Tijuana"
 ],
 "MY": [
  "Asia/Kuala_Lumpur",
  "Asia/Kuching"
 ],
 "MZ": [
  "Africa/Maputo"
 ],
 "NA": [
  "Africa/Windhoek"
 ],
 "NC": [
  "Pacific/Noumea"
 ],
 "NE": [
  "Africa/Niamey"
 ],
 "NF": [
  "Pacific/Norfolk"
 ],
 "NG": [
  "Africa/Lagos"
 ],
 "NI": [
  "America/Managua"
 ],
 "NL": [
  "Europe/Amsterdam"
 ],
 "NO": [
  "Europe/Oslo"
 ],
 "NP": [
  "Asia/Kathmandu"
 ],
 "NR": [
  "Pacific/Nauru"
 ],
 "NU": [
  "Pacific/Niue"
 ],
 "NZ": [
  "Pacific/Auckland",
  "Pacific/Chatham"
 ],
 "OM": [
  "Asia/Muscat"
 ],
 "PA": [
  "America/Panama"
 ],
 "PE": [
  "America/Lima"
 ],
 "PF": [
  "Pacific/Tahiti",
  "Pacific/Marquesas",
  "Pacific/Gambier"
 ],
 "PG": [
  "Pacific/Port_Moresby",
  "Pacific/Bougainville"
 ],
 "PH": [
  "Asia/Manila"
 ],
 "PK": [
  "Asia/Karachi"
 ],
 "PL": [
  "Europe/Warsaw"
 ],
 "PM": [
  "America/Miquelon"
 ],
 "PN": [
  "Pacific/Pitcairn"
 ],
 "PR": [
  "America/Puerto_Rico"
 ],
 "PS": [
  "Asia/Gaza",
  "Asia/Hebron"
 ],
 "PT": [
  "Europe/Lisbon",
  "Atlantic/Madeira",
  "Atlantic/Azores"
 ],
 "PW": [
  "Pacific/Palau"
 ],
 "PY": [
  "America/Asuncion"
 ],
 "QA": [
  "Asia/Qatar"
 ],
 "RE": [
  "Indian/Reunion"
 ],
 "RO": [
  "Europe/Bucharest"
 ],
 "RS": [
  "Europe/Belgrade"
 ],
 "RU": [
  "Europe/Kaliningrad",
  "Europe/Moscow",
  "Europe/Kirov",
  "Europe/Volgograd",
  "Europe/Astrakhan",
  "Europe/Saratov",
  "Europe/Ulyanovsk",
  "Europe/Samara",
  "Asia/Yekaterinburg",
  "Asia/Omsk",
  "Asia/Novosibirsk",
  "Asia/Barnaul",
  "Asia/Tomsk",
  "Asia/Novokuznetsk",
  "Asia/Krasnoyarsk",
  "Asia/Irkutsk",
  "Asia/Chita",
  "Asia/Yakutsk",
  "Asia/Khandyga",
  "Asia/Vladivostok",
  "Asia/Ust-Nera",
  "Asia/Magadan",
  "Asia/Sakhalin",
  "Asia/Srednekolymsk",
  "Asia/Kamchatka",
  "Asia/Anadyr"
 ],
 "UA": [
  "Europe/Simferopol",
  "Europe/Kyiv"
 ],
 "RW": [
  "Africa/Kigali"
 ],
 "SA": [
  "Asia/Riyadh"
 ],
 "SB": [
  "Pacific/Guadalcanal"
 ],
 "SC": [
  "Indian/Mahe"
 ],
 "SD": [
  "Africa/Khartoum"
 ],
 "SE": [
  "Europe/Stockholm"
 ],
 "SG": [
  "Asia/Singapore"
 ],
 "SH": [
  "Atlantic/St_Helena"
 ],
 "SI": [
  "Europe/Ljubljana"
 ],
 "SJ": [
  "Arctic/Longyearbyen"
 ],
 "SK": [
  "Europe/Bratislava"
 ],
 "SL": [
  "Africa/Freetown"
 ],
 "SM": [
  "Europe/San_Marino"
 ],
 "SN": [
  "Africa/Dakar"
 ],
 "SO": [
  "Africa/Mogadishu"
 ],
 "SR": [
  "America/Paramaribo"
 ],
 "SS": [
  "Africa/Juba"
 ],
 "ST": [
  "Africa/Sao_Tome"
 ],
 "SV": [
  "America/El_Salvador"
 ],
 "SX": [
  "America/Lower_Princes"
 ],
 "SY": [
  "Asia/Damascus"
 ],
 "SZ": [
  "Africa/Mbabane"
 ],
 "TC": [
  "America/Grand_Turk"
 ],
 "TD": [
  "Africa/Ndjamena"
 ],
 "TF": [
  "Indian/Kerguelen"
 ],
 "TG": [
  "Africa/Lome"
 ],
 "TH": [
  "Asia/Bangkok"
 ],
 "TJ": [
  "Asia/Dushanbe"
 ],
 "TK": [
  "Pacific/Fakaofo"
 ],
 "TL": [
  "Asia/Dili"
 ],
 "TM": [
  "Asia/Ashgabat"
 ],
 "TN": [
  "Africa/Tunis"
 ],
 "TO": [
  "Pacific/Tongatapu"
 ],
 "TR": [
  "Europe/Istanbul"
 ],
 "TT": [
  "America/Port_of_Spain"
 ],
 "TV": [
  "Pacific/Funafuti"
 ],
 "TW": [
  "Asia/Taipei"
 ],
 "TZ": [
  "Africa/Dar_es_Salaam"
 ],
 "UG": [
  "Africa/Kampala"
 ],
 "UM": [
  "Pacific/Midway",
  "Pacific/Wake"
 ],
 "US": [
  "America/New_York",
  "America/Detroit",
  "America/Kentucky/Louisville",
  "America/Kentucky/Monticello",
  "America/Indiana/Indianapolis",
  "America/Indiana/Vincennes",
  "America/Indiana/Winamac",
  "America/Indiana/Marengo",
  "America/Indiana/Petersburg",
  "America/Indiana/Vevay",
  "America/Chicago",
  "America/Indiana/Tell_City",
  "America/Indiana/Knox",
  "America/Menominee",
  "America/North_Dakota/Center",
  "America/North_Dakota/New_Salem",
  "America/North_Dakota/Beulah",
  "America/Denver",
  "America/Boise",
  "America/Phoenix",
  "America/Los_Angeles",
  "America/Anchorage",
  "America/Juneau",
  "America/Sitka",
  "America/Metlakatla",
  "America/Yakutat",
  "America/Nome",
  "America/Adak",
  "Pacific/Honolulu"
 ],
 "UY": [
  "America/Montevideo"
 ],
 "UZ": [
  "Asia/Samarkand",
  "Asia/Tashkent"
 ],
 "VA": [
  "Europe/Vatican"
 ],
 "VC": [
  "America/St_Vincent"
 ],
 "VE": [
  "America/Caracas"
 ],
 "VG": [
  "America/Tortola"
 ],
 "VI": [
  "America/St_Thomas"
 ],
 "VN": [
  "Asia/Ho_Chi_Minh"
 ],
 "VU": [
  "Pacific/Efate"
 ],
 "WF": [
  "Pacific/Wallis"
 ],
 "WS": [
  "Pacific/Apia"
 ],
 "YE": [
  "Asia/Aden"
 ],
 "YT": [
  "Indian/Mayotte"
 ],
 "ZA": [
  "Africa/Johannesburg"
 ],
 "ZM": [
  "Africa/Lusaka"
 ],
 "ZW": [
  "Africa/Harare"
 ]
};
const display = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });
const normalize = (value: string) => value.normalize("NFKD").replace(/\p{M}/gu, "").trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const codes = new Map<string, string>();
for (const code of Object.keys(countryZones)) {
  codes.set(normalize(code), code);
  const label = display.of(code);
  if (label) codes.set(normalize(label), code);
}
for (const [name, code] of Object.entries({ "UK": "GB", "United States of America": "US", "USA": "US", "UAE": "AE", "Ivory Coast": "CI", "Cote d'Ivoire": "CI", "South Korea": "KR", "North Korea": "KP", "Tanzania": "TZ", "Russia": "RU", "Vietnam": "VN" })) codes.set(normalize(name), code);

type Greeting = "Good morning," | "Good afternoon," | "Good evening," | "Hello,";
export function localGreeting(country: string | null | undefined, now: Date): Greeting {
  if (!country || !Number.isFinite(now.getTime())) return "Hello,";
  const code = codes.get(normalize(country));
  if (!code) return "Hello,";
  try {
    const greetings = new Set(countryZones[code].map(zone => {
      const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", hourCycle: "h23" }).format(now));
      return hour >= 5 && hour < 12 ? "Good morning," : hour >= 12 && hour < 18 ? "Good afternoon," : hour >= 18 ? "Good evening," : "Hello,";
    }));
    return greetings.size === 1 ? [...greetings][0] as Greeting : "Hello,";
  } catch { return "Hello,"; }
}

export const DAILY_DIGEST_TYPE = "daily_digest";
export const DAILY_DIGEST_URL = "https://www.sewsiness.com/app";
export const DIGEST_MAILBOX = /^[^\s<>,;@]+@[^\s<>,;@]+\.[^\s<>,;@]+$/;
const EXEC_URL = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;
const sha = (value: string) => createHash("sha256").update(value).digest();
const accraClock = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Africa/Accra", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", hourCycle: "h23",
});

export function authorizeDigestSchedule(expected: string | undefined, authorization: string | null): boolean {
  if (!expected || expected.length < 32 || !authorization?.startsWith("Bearer ") || authorization.length > 512) return false;
  return timingSafeEqual(sha(expected), sha(authorization.slice(7)));
}
export function digestDay(now: Date): string | null {
  const parts = Object.fromEntries(accraClock.formatToParts(now).map(({ type, value }) => [type, value]));
  return parts.hour === "07" ? parts.year + "-" + parts.month + "-" + parts.day : null;
}

type Totals = { overdue_orders: number; due_soon: number; today_fittings: number; overdue_tasks: number };
type DigestKind = "overdue_orders" | "due_soon" | "today_fittings" | "overdue_tasks";
export type DigestDetail = { kind: DigestKind; id: string; order_id: string | null; date: string; clock: string; days: number; total: number };
type DigestIdentity = { ownerName: string | null; studioName: string | null };
type Candidate = Totals & { details?: DigestDetail[]; identity?: DigestIdentity; shop_id: string; email: string; owner_id: string; recipient_country: string | null };
type Script = { url: string; secret: string };
type Result = "accepted" | "retryable" | "failed" | "unconfirmed";
const DETAIL_LIMIT = 5;
const detailUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const detailDate = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const detailClock = /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/;

function detailLine(item: DigestDetail, shopId: string): string | null {
  if (!detailUuid.test(item.id) || !detailUuid.test(shopId) || !detailDate.test(item.date) ||
      !Number.isSafeInteger(item.days)) return null;
  const ref = item.id.slice(0, 8);
  const orderRef = item.order_id && detailUuid.test(item.order_id) ? " (order #" + item.order_id.slice(0, 8) + ")" : "";
  const duration = (n: number) => n + (n === 1 ? " day" : " days");
  let line: string, kind: "order" | "fitting" | "task";
  switch (item.kind) {
    case "overdue_orders":
      if (item.days >= 0) return null;
      kind = "order"; line = "Order #" + ref + ": overdue by " + duration(-item.days) + " (due " + item.date + ")"; break;
    case "due_soon":
      if (item.days < 0 || item.days > 7) return null;
      kind = "order"; line = "Order #" + ref + ": " + (item.days === 0 ? "due today" : item.days === 1 ? "due tomorrow" : "due in " + duration(item.days)) + " (" + item.date + ")"; break;
    case "today_fittings":
      if (!detailClock.test(item.clock) || item.days !== 0) return null;
      kind = "fitting"; line = "Fitting #" + ref + orderRef + ": " + item.date + (item.clock === "00:00" ? ", time not specified (GMT)" : " at " + item.clock + " GMT"); break;
    case "overdue_tasks":
      if (item.days >= 0) return null;
      kind = "task"; line = "Task #" + ref + orderRef + ": overdue by " + duration(-item.days) + " (due " + item.date + ")"; break;
    default: return null;
  }
  return "- " + line + " | " + DAILY_DIGEST_URL + "#attention=" + kind + ":" + shopId + ":" + item.id;
}

// Only short, single-line display labels from the authenticated owner's studio.
// Reject control characters, HTML, embedded URLs, email addresses and unsupported punctuation.
export function identityLabel(value: string | null | undefined, limit: number): string | null {
  if (typeof value !== "string") return null;
  const label = value.trim();
  return label.length > 0 && label.length <= limit &&
    /^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} .,'’&()_-]*$/u.test(label) &&
    !/\b(?:www\.|[a-z0-9-]+\.[a-z]{2,}\b)/i.test(label) ? label : null;
}

export function digestMessage(counts: Totals, country?: string | null, at = new Date(), legacyMorning = false, optOutFooter = false,
  detail?: { shopId: string; items: DigestDetail[] }, identity?: DigestIdentity) {
  const items: ReadonlyArray<readonly [DigestKind, string]> = [
    ["overdue_orders", "Overdue orders"],
    ["due_soon", "Orders due within 7 days"],
    ["today_fittings", "Today's fittings"],
    ["overdue_tasks", "Overdue tasks"],
  ];
  const lines = items.filter(([key]) => counts[key] > 0).map(([key, label]) => {
    const heading = label + ": " + counts[key];
    if (!detail) return heading;
    const records = detail.items.filter(item => item.kind === key).slice(0, DETAIL_LIMIT);
    const rows = records.map(record => detailLine(record, detail.shopId));
    // Invalid/unexpected source data must not widen the provider's template.
    if (rows.length !== Math.min(counts[key], DETAIL_LIMIT) || rows.some(row => !row)) return heading;
    const more = counts[key] - rows.length;
    return [heading, ...rows, ...(more > 0 ? ["And " + more + " more in your Dashboard."] : [])].join("\n");
  });
  if (!lines.length) return null;
  const greeting = legacyMorning ? "Good morning," : localGreeting(country, at);
  const owner = identityLabel(identity?.ownerName, 80);
  const studio = identityLabel(identity?.studioName, 120);
  return {
    title: "Sewsiness: Your studio needs attention today",
    body: [
      owner ? greeting + " " + owner + "," : greeting,
      (studio ? "Studio: " + studio + "\n" : "") + "Here is what needs your attention in Sewsiness today:",
      lines.join("\n"), "Open your Dashboard for details:", DAILY_DIGEST_URL,
      ...(optOutFooter ? ["To stop daily reminder emails, open Studio Settings → Operations → Daily reminder email and turn it off."] : []),
      "Warm regards,\nOffice of the CEO, Sewsiness",
    ].join("\n\n"),
  };
}

// Explicit preferences stay bound to the original owner and login address.
// Studios default on only for one unambiguous active owner.
const ELIGIBLE = `
  from public.shops s
  join public.profiles pr on pr.shop_id=s.id and pr.role='madam' and pr.is_active
  join public.studio_memberships m on m.shop_id=s.id and m.user_id=pr.id and m.role='madam' and m.status='active'
  join auth.users a on a.id=pr.id and lower(trim(a.email))=lower(trim(pr.email))
  left join public.studio_daily_digest_preferences p on p.shop_id=s.id
  left join public.studio_daily_digest_opt_outs optout on optout.shop_id=s.id
  where s.suspended_at is null and (a.banned_until is null or a.banned_until <= now())
    and optout.shop_id is null
    and ((p.shop_id is not null and p.owner_id=pr.id and p.consent_email=lower(trim(a.email)))
      or (p.shop_id is null and not exists (
        select 1 from public.studio_memberships other
        where other.shop_id=s.id and other.user_id<>pr.id and other.role='madam' and other.status='active'
      )))`;

const FIND_NEXT = `
  with eligible as (select s.id as shop_id,pr.id as owner_id,lower(trim(a.email)) as email, coalesce(nullif(trim(pr.country),''), (select nullif(trim(r.details->>'country'),'') from private.studio_registration_details r where r.shop_id=s.id)) as recipient_country ${ELIGIBLE}),
  bounds as (select ($1::date::timestamp at time zone 'Africa/Accra') as day_start,
                    (($1::date+1)::timestamp at time zone 'Africa/Accra') as next_day,
                    (($1::date+8)::timestamp at time zone 'Africa/Accra') as due_end),
  modules as (
    select coalesce(bool_and(enabled) filter(where menu_key='orders'),true) as orders,
           coalesce(bool_and(enabled) filter(where menu_key='fittings'),true) as fittings,
           coalesce(bool_and(enabled) filter(where menu_key='tasks'),true) as tasks
      from public.system_menu_settings
  )
  select e.shop_id,e.owner_id,e.email,e.recipient_country, od.overdue_orders,od.due_soon,ft.today_fittings,tk.overdue_tasks
  from eligible e cross join bounds b cross join modules mo
  left join public.studio_daily_digest_deliveries d on d.shop_id=e.shop_id and d.digest_day=$1::date
  cross join lateral (
    select count(*) filter(where o.delivery_date < b.day_start)::int as overdue_orders,
           count(*) filter(where o.delivery_date >= b.day_start and o.delivery_date < b.due_end)::int as due_soon
      from public.orders o
     where mo.orders and o.shop_id=e.shop_id and o.delivery_date < b.due_end
       and o.status not in ('Completed','Collected/Delivered','Cancelled','Canceled')
       and coalesce(o.production_stage,'') <> 'Collected/Delivered'
  ) od
  cross join lateral (
    select count(*)::int as today_fittings
      from public.fittings f join public.orders o on o.id=f.order_id
     where mo.fittings and o.shop_id=e.shop_id and f.status='Scheduled'
       and f.date >= b.day_start and f.date < b.next_day
       and (f.date=b.day_start or f.date > $2::timestamptz)
       and o.status not in ('Completed','Collected/Delivered','Cancelled','Canceled')
       and coalesce(o.production_stage,'') <> 'Collected/Delivered'
  ) ft
  cross join lateral (
    select count(*)::int as overdue_tasks from public.tasks t
     where mo.tasks and t.shop_id=e.shop_id and t.due_date < b.day_start and t.status <> 'Done'
  ) tk
  where (d.shop_id is null or (d.state='retryable' and d.attempts<3 and d.attempted_at <= $2::timestamptz-interval '10 minutes'))
    and od.overdue_orders+od.due_soon+ft.today_fittings+tk.overdue_tasks > 0
  order by d.shop_id is not null, e.shop_id limit 1`;

// No customer, garment, staff, task title, notes or prices are selected.
export const FIND_DETAILS = `
  with bounds as (select ($1::date::timestamp at time zone 'Africa/Accra') as day_start,
                    (($1::date+1)::timestamp at time zone 'Africa/Accra') as next_day,
                    (($1::date+8)::timestamp at time zone 'Africa/Accra') as due_end),
  modules as (
    select coalesce(bool_and(enabled) filter(where menu_key='orders'),true) as orders,
           coalesce(bool_and(enabled) filter(where menu_key='fittings'),true) as fittings,
           coalesce(bool_and(enabled) filter(where menu_key='tasks'),true) as tasks
      from public.system_menu_settings
  ),
  items as (
    select case when o.delivery_date < b.day_start then 'overdue_orders' else 'due_soon' end as kind,
           o.id, null::uuid as order_id, o.delivery_date as moment
      from public.orders o cross join bounds b cross join modules mo
     where mo.orders and o.shop_id=$3 and o.delivery_date < b.due_end
       and o.status not in ('Completed','Collected/Delivered','Cancelled','Canceled')
       and coalesce(o.production_stage,'') <> 'Collected/Delivered'
    union all
    select 'today_fittings', f.id, o.id, f.date
      from public.fittings f join public.orders o on o.id=f.order_id cross join bounds b cross join modules mo
     where mo.fittings and o.shop_id=$3 and f.status='Scheduled'
       and f.date >= b.day_start and f.date < b.next_day
       and (f.date=b.day_start or f.date > $2::timestamptz)
       and o.status not in ('Completed','Collected/Delivered','Cancelled','Canceled')
       and coalesce(o.production_stage,'') <> 'Collected/Delivered'
    union all
    select 'overdue_tasks', t.id, o.id, t.due_date
      from public.tasks t left join public.orders o on o.id=t.order_id and o.shop_id=t.shop_id
        cross join bounds b cross join modules mo
     where mo.tasks and t.shop_id=$3 and t.due_date < b.day_start and t.status <> 'Done'
  ), ranked as (
    select *, row_number() over(partition by kind order by moment,id) as rn,
      count(*) over(partition by kind)::int as total from items
  )
  select kind,id,order_id,to_char(moment at time zone 'Africa/Accra','YYYY-MM-DD') as date,
    to_char(moment at time zone 'Africa/Accra','HH24:MI') as clock,
    (moment at time zone 'Africa/Accra')::date-$1::date as days,total
  from ranked where rn <= ${DETAIL_LIMIT} order by kind,rn`;

export function appsScriptReady(script: Script): boolean {
  return EXEC_URL.test(script.url) && script.secret.length >= 32;
}

async function deliver(candidate: Candidate, script: Script, fetchMail: typeof fetch): Promise<Result> {
  // Preserve the prior provider contract until the new allowlist has deployed.
  const content = digestMessage(candidate, candidate.recipient_country, new Date(),
    process.env.SEWSINESS_RECIPIENT_LOCAL_GREETING_ENABLED !== "true",
    process.env.SEWSINESS_DAILY_DIGEST_OPTOUT_FOOTER_ENABLED === "true",
    candidate.details ? { shopId: candidate.shop_id, items: candidate.details } : undefined,
    candidate.identity);
  if (!content || candidate.email.length > 254 || !DIGEST_MAILBOX.test(candidate.email)) return "failed";
  try {
    const response = await fetchMail(script.url, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        secret: script.secret, channel: "email", recipient: candidate.email, type: DAILY_DIGEST_TYPE, ...content,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return "unconfirmed";
    const reply: unknown = await response.json();
    if (!reply || typeof reply !== "object") return "unconfirmed";
    const { ok, code } = reply as { ok?: unknown; code?: unknown };
    if (ok === true && code === "accepted") return "accepted";
    // These codes are defined by the script to occur before attempting delivery.
    // No retry on network errors, malformed responses or send_unconfirmed.
    if (ok === false && code === "quota_exhausted") return "retryable";
    if (ok === false && typeof code === "string" && [
      "unauthorized", "bad_request", "bad_message", "unsupported_channel", "unsupported_type",
      "type_not_enabled", "template_not_enabled", "digest_not_enabled", "pilot_only", "not_enabled", "sender_unverified",
    ].includes(code)) return "failed";
    return "unconfirmed";
  } catch {
    return "unconfirmed";
  }
}

/** Claim before sending. A crash after claim leaves dispatching; nothing retries that row. */
export async function runStudioDigest(pool: Pool, now: Date, script: Script, cap = 40, fetchMail = fetch, batchRate = 1) {
  const day = digestDay(now);
  if (!day) return "outside_window";
  if (!appsScriptReady(script)) return "not_configured";
  const limit = Number.isInteger(cap) && cap >= 1 && cap <= 50 ? cap : 40;
  const connection = await pool.connect();
  let candidate: Candidate | undefined;
  try {
    await connection.query("begin");
    await connection.query("set local statement_timeout = '5s'");
    const { rows: lock } = await connection.query("select pg_try_advisory_xact_lock(1240224, 72400) as acquired");
    if (!lock[0].acquired) { await connection.query("rollback"); return "busy"; }
    const { rows: usage } = await connection.query(
      "select coalesce(sum(attempts),0)::int as attempted, count(*) filter(where attempted_at >= date_bin(interval '5 minutes',$2::timestamptz,'2000-01-01T00:00:00Z'::timestamptz))::int as recent from public.studio_daily_digest_deliveries where digest_day=$1::date", [day, now],
    );
    if (usage[0].attempted >= limit || usage[0].recent >= Math.min(Math.max(batchRate, 1), 4)) { await connection.query("commit"); return "rate_limited"; }
    const result = await connection.query<Candidate>(FIND_NEXT, [day, now]);
    candidate = result.rows[0];
    if (candidate && process.env.SEWSINESS_DAILY_DIGEST_DETAILS_ENABLED === "true") {
      const { rows } = await connection.query<DigestDetail>(FIND_DETAILS, [day, now, candidate.shop_id]);
      candidate.details = rows;
      for (const key of ["overdue_orders", "due_soon", "today_fittings", "overdue_tasks"] as const)
        candidate[key] = rows.find(row => row.kind === key)?.total ?? 0;
      if (!rows.length) candidate = undefined;
    }
    if (candidate) {
      await connection.query(`
        insert into public.studio_daily_digest_deliveries(shop_id,digest_day,state,attempts,attempted_at)
        values ($1,$2::date,'dispatching',1,$3)
        on conflict(shop_id,digest_day) do update set state='dispatching',
          attempts=studio_daily_digest_deliveries.attempts+1,attempted_at=excluded.attempted_at
      `, [candidate.shop_id, day, now]);
    }
    await connection.query("commit");
  } catch (error) {
    await connection.query("rollback").catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
  if (!candidate) return "no_work";
  // A different owner/address cannot inherit consent. Recheck right before sending.
  const personalize = process.env.SEWSINESS_DAILY_DIGEST_PERSONALIZED_ENABLED === "true";
  const { rowCount, rows: identities } = await pool.query<DigestIdentity>(
    (personalize ? 'select pr.full_name as "ownerName", s.name as "studioName" ' : "select 1 ") +
    ELIGIBLE + " and s.id=$1 and pr.id=$2 and lower(trim(a.email))=$3",
    [candidate.shop_id, candidate.owner_id, candidate.email],
  );
  if (personalize && rowCount === 1) candidate.identity = identities[0];
  const state = rowCount === 1 ? await deliver(candidate, script, fetchMail) : "suppressed";
  await pool.query(
    "update public.studio_daily_digest_deliveries set state=$3 where shop_id=$1 and digest_day=$2::date and state='dispatching'",
    [candidate.shop_id, day, state],
  );
  return state;
}

export async function digestPreference(pool: Pool, shop: string, owner: string, enabled?: boolean) {
  if (enabled === undefined) {
    const { rowCount } = await pool.query("select 1 " + ELIGIBLE + " and s.id=$1 and pr.id=$2", [shop, owner]);
    return rowCount === 1;
  }
  // Serialize preference writes for a studio and retain opt-outs even after a
  // change of login address or owner. A rollback to the old code sees only
  // positively enabled rows, never the private opt-out ledger.
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(hashtextextended($1, 218917))", [shop]);
    if (!enabled) {
      const result = await client.query(`
        insert into public.studio_daily_digest_opt_outs(shop_id,reason)
        select s.id,'owner_off' from public.shops s
        join public.profiles pr on pr.shop_id=s.id and pr.id=$2 and pr.role='madam' and pr.is_active
        join public.studio_memberships m on m.shop_id=s.id and m.user_id=pr.id and m.role='madam' and m.status='active'
        where s.id=$1
        on conflict(shop_id) do update set reason='owner_off',disabled_at=now()
        returning shop_id
      `, [shop, owner]);
      if (result.rowCount) await client.query("delete from public.studio_daily_digest_preferences where shop_id=$1", [shop]);
      await client.query("commit");
      return false;
    }
    const result = await client.query(`
      insert into public.studio_daily_digest_preferences(shop_id,owner_id,consent_email)
      select s.id,pr.id,lower(trim(a.email))
      from public.shops s join public.profiles pr on pr.shop_id=s.id and pr.id=$2
      join auth.users a on a.id=pr.id and lower(trim(a.email))=lower(trim(pr.email))
      join public.studio_memberships m on m.shop_id=s.id and m.user_id=pr.id and m.role='madam' and m.status='active'
      where s.id=$1 and s.suspended_at is null and pr.is_active and pr.role='madam'
        and (a.banned_until is null or a.banned_until <= now())
        and length(a.email) <= 254 and a.email ~ $3
      on conflict(shop_id) do update set owner_id=excluded.owner_id,consent_email=excluded.consent_email,enabled_at=now()
      where studio_daily_digest_preferences.owner_id=excluded.owner_id
         or not exists (
          select 1 from public.profiles old join public.studio_memberships m
            on m.user_id=old.id and m.shop_id=old.shop_id
          where old.shop_id=$1 and old.id=studio_daily_digest_preferences.owner_id
            and old.is_active and old.role='madam' and m.role='madam' and m.status='active'
        )
      returning shop_id
    `, [shop, owner, DIGEST_MAILBOX.source.replaceAll("\\s", "[:space:]").replaceAll("\\.", "[.]")]);
    if (result.rowCount) await client.query("delete from public.studio_daily_digest_opt_outs where shop_id=$1", [shop]);
    await client.query("commit");
    return result.rowCount === 1;
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
