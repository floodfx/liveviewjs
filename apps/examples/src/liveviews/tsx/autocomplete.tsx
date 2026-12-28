import { createLiveView, type HtmlSafeString } from "liveviewjs";

export type AirportRegion =
  | "All"
  | "North America"
  | "Europe"
  | "Asia-Pacific"
  | "Latin America"
  | "Middle East & Africa";

export interface AirportEntry {
  code: string;
  city: string;
  country: string;
  airport: string;
  region: Exclude<AirportRegion, "All">;
  utcOffset: string;
}

export const AIRPORTS_DATASET: readonly AirportEntry[] = [
  {
    code: "SFO",
    city: "San Francisco",
    country: "United States",
    airport: "San Francisco International",
    region: "North America",
    utcOffset: "UTC-8",
  },
  {
    code: "JFK",
    city: "New York",
    country: "United States",
    airport: "John F. Kennedy International",
    region: "North America",
    utcOffset: "UTC-5",
  },
  {
    code: "LAX",
    city: "Los Angeles",
    country: "United States",
    airport: "Los Angeles International",
    region: "North America",
    utcOffset: "UTC-8",
  },
  {
    code: "ORD",
    city: "Chicago",
    country: "United States",
    airport: "O'Hare International",
    region: "North America",
    utcOffset: "UTC-6",
  },
  {
    code: "SEA",
    city: "Seattle",
    country: "United States",
    airport: "Seattle-Tacoma International",
    region: "North America",
    utcOffset: "UTC-8",
  },
  {
    code: "AUS",
    city: "Austin",
    country: "United States",
    airport: "Austin-Bergstrom International",
    region: "North America",
    utcOffset: "UTC-6",
  },
  {
    code: "DEN",
    city: "Denver",
    country: "United States",
    airport: "Denver International",
    region: "North America",
    utcOffset: "UTC-7",
  },
  {
    code: "BOS",
    city: "Boston",
    country: "United States",
    airport: "Logan International",
    region: "North America",
    utcOffset: "UTC-5",
  },
  {
    code: "MIA",
    city: "Miami",
    country: "United States",
    airport: "Miami International",
    region: "North America",
    utcOffset: "UTC-5",
  },
  {
    code: "ATL",
    city: "Atlanta",
    country: "United States",
    airport: "Hartsfield-Jackson International",
    region: "North America",
    utcOffset: "UTC-5",
  },
  {
    code: "DFW",
    city: "Dallas",
    country: "United States",
    airport: "Dallas/Fort Worth International",
    region: "North America",
    utcOffset: "UTC-6",
  },
  {
    code: "YYZ",
    city: "Toronto",
    country: "Canada",
    airport: "Toronto Pearson International",
    region: "North America",
    utcOffset: "UTC-5",
  },
  {
    code: "YVR",
    city: "Vancouver",
    country: "Canada",
    airport: "Vancouver International",
    region: "North America",
    utcOffset: "UTC-8",
  },
  {
    code: "YUL",
    city: "Montreal",
    country: "Canada",
    airport: "Montréal-Trudeau International",
    region: "North America",
    utcOffset: "UTC-5",
  },
  {
    code: "LHR",
    city: "London",
    country: "United Kingdom",
    airport: "Heathrow Airport",
    region: "Europe",
    utcOffset: "UTC+0",
  },
  {
    code: "CDG",
    city: "Paris",
    country: "France",
    airport: "Charles de Gaulle Airport",
    region: "Europe",
    utcOffset: "UTC+1",
  },
  {
    code: "AMS",
    city: "Amsterdam",
    country: "Netherlands",
    airport: "Schiphol Airport",
    region: "Europe",
    utcOffset: "UTC+1",
  },
  {
    code: "FRA",
    city: "Frankfurt",
    country: "Germany",
    airport: "Frankfurt Airport",
    region: "Europe",
    utcOffset: "UTC+1",
  },
  {
    code: "BER",
    city: "Berlin",
    country: "Germany",
    airport: "Berlin Brandenburg Airport",
    region: "Europe",
    utcOffset: "UTC+1",
  },
  {
    code: "MUC",
    city: "Munich",
    country: "Germany",
    airport: "Munich Airport",
    region: "Europe",
    utcOffset: "UTC+1",
  },
  {
    code: "MAD",
    city: "Madrid",
    country: "Spain",
    airport: "Adolfo Suárez Madrid-Barajas",
    region: "Europe",
    utcOffset: "UTC+1",
  },
  {
    code: "BCN",
    city: "Barcelona",
    country: "Spain",
    airport: "Josep Tarradellas Barcelona-El Prat",
    region: "Europe",
    utcOffset: "UTC+1",
  },
  {
    code: "FCO",
    city: "Rome",
    country: "Italy",
    airport: "Leonardo da Vinci-Fiumicino",
    region: "Europe",
    utcOffset: "UTC+1",
  },
  {
    code: "ZRH",
    city: "Zurich",
    country: "Switzerland",
    airport: "Zurich Airport",
    region: "Europe",
    utcOffset: "UTC+1",
  },
  {
    code: "LIS",
    city: "Lisbon",
    country: "Portugal",
    airport: "Humberto Delgado Airport",
    region: "Europe",
    utcOffset: "UTC+0",
  },
  {
    code: "DUB",
    city: "Dublin",
    country: "Ireland",
    airport: "Dublin Airport",
    region: "Europe",
    utcOffset: "UTC+0",
  },
  {
    code: "ARN",
    city: "Stockholm",
    country: "Sweden",
    airport: "Stockholm Arlanda Airport",
    region: "Europe",
    utcOffset: "UTC+1",
  },
  {
    code: "CPH",
    city: "Copenhagen",
    country: "Denmark",
    airport: "Copenhagen Airport",
    region: "Europe",
    utcOffset: "UTC+1",
  },
  {
    code: "HEL",
    city: "Helsinki",
    country: "Finland",
    airport: "Helsinki-Vantaa Airport",
    region: "Europe",
    utcOffset: "UTC+2",
  },
  {
    code: "WAW",
    city: "Warsaw",
    country: "Poland",
    airport: "Warsaw Chopin Airport",
    region: "Europe",
    utcOffset: "UTC+1",
  },
  {
    code: "HND",
    city: "Tokyo",
    country: "Japan",
    airport: "Haneda Airport",
    region: "Asia-Pacific",
    utcOffset: "UTC+9",
  },
  {
    code: "NRT",
    city: "Tokyo",
    country: "Japan",
    airport: "Narita International Airport",
    region: "Asia-Pacific",
    utcOffset: "UTC+9",
  },
  {
    code: "KIX",
    city: "Osaka",
    country: "Japan",
    airport: "Kansai International Airport",
    region: "Asia-Pacific",
    utcOffset: "UTC+9",
  },
  {
    code: "ICN",
    city: "Seoul",
    country: "South Korea",
    airport: "Incheon International Airport",
    region: "Asia-Pacific",
    utcOffset: "UTC+9",
  },
  {
    code: "SIN",
    city: "Singapore",
    country: "Singapore",
    airport: "Changi Airport",
    region: "Asia-Pacific",
    utcOffset: "UTC+8",
  },
  {
    code: "HKG",
    city: "Hong Kong",
    country: "China",
    airport: "Hong Kong International",
    region: "Asia-Pacific",
    utcOffset: "UTC+8",
  },
  {
    code: "TPE",
    city: "Taipei",
    country: "Taiwan",
    airport: "Taoyuan International Airport",
    region: "Asia-Pacific",
    utcOffset: "UTC+8",
  },
  {
    code: "SYD",
    city: "Sydney",
    country: "Australia",
    airport: "Sydney Kingsford Smith",
    region: "Asia-Pacific",
    utcOffset: "UTC+10",
  },
  {
    code: "MEL",
    city: "Melbourne",
    country: "Australia",
    airport: "Melbourne Airport",
    region: "Asia-Pacific",
    utcOffset: "UTC+10",
  },
  {
    code: "AKL",
    city: "Auckland",
    country: "New Zealand",
    airport: "Auckland Airport",
    region: "Asia-Pacific",
    utcOffset: "UTC+12",
  },
  {
    code: "BKK",
    city: "Bangkok",
    country: "Thailand",
    airport: "Suvarnabhumi Airport",
    region: "Asia-Pacific",
    utcOffset: "UTC+7",
  },
  {
    code: "DEL",
    city: "New Delhi",
    country: "India",
    airport: "Indira Gandhi International",
    region: "Asia-Pacific",
    utcOffset: "UTC+5:30",
  },
  {
    code: "BLR",
    city: "Bengaluru",
    country: "India",
    airport: "Kempegowda International",
    region: "Asia-Pacific",
    utcOffset: "UTC+5:30",
  },
  {
    code: "MEX",
    city: "Mexico City",
    country: "Mexico",
    airport: "Benito Juárez International",
    region: "Latin America",
    utcOffset: "UTC-6",
  },
  {
    code: "GRU",
    city: "São Paulo",
    country: "Brazil",
    airport: "Guarulhos International",
    region: "Latin America",
    utcOffset: "UTC-3",
  },
  {
    code: "EZE",
    city: "Buenos Aires",
    country: "Argentina",
    airport: "Ministro Pistarini International",
    region: "Latin America",
    utcOffset: "UTC-3",
  },
  {
    code: "BOG",
    city: "Bogotá",
    country: "Colombia",
    airport: "El Dorado International",
    region: "Latin America",
    utcOffset: "UTC-5",
  },
  {
    code: "SCL",
    city: "Santiago",
    country: "Chile",
    airport: "Arturo Merino Benítez",
    region: "Latin America",
    utcOffset: "UTC-4",
  },
  {
    code: "DXB",
    city: "Dubai",
    country: "United Arab Emirates",
    airport: "Dubai International Airport",
    region: "Middle East & Africa",
    utcOffset: "UTC+4",
  },
  {
    code: "DOH",
    city: "Doha",
    country: "Qatar",
    airport: "Hamad International Airport",
    region: "Middle East & Africa",
    utcOffset: "UTC+3",
  },
  {
    code: "CPT",
    city: "Cape Town",
    country: "South Africa",
    airport: "Cape Town International",
    region: "Middle East & Africa",
    utcOffset: "UTC+2",
  },
  {
    code: "NBO",
    city: "Nairobi",
    country: "Kenya",
    airport: "Jomo Kenyatta International",
    region: "Middle East & Africa",
    utcOffset: "UTC+3",
  },
];

const REGIONS: readonly AirportRegion[] = [
  "All",
  "North America",
  "Europe",
  "Asia-Pacific",
  "Latin America",
  "Middle East & Africa",
];

const MAX_RESULTS = 8;

export interface AutocompleteContext {
  query: string;
  region: AirportRegion;
  activeIndex: number;
  selectedCode: string | null;
  recentCodes: string[];
}

export type AutocompleteEvents =
  | { type: "search"; query?: string }
  | { type: "navigate"; key?: string }
  | { type: "select"; code: string }
  | { type: "set-region"; region: AirportRegion }
  | { type: "quick-query"; query: string }
  | { type: "clear-query" }
  | { type: "remove-recent"; code: string };

function filterAirports(query: string, region: AirportRegion): AirportEntry[] {
  const needle = query.trim().toLowerCase();
  const pool =
    region === "All" ? AIRPORTS_DATASET : AIRPORTS_DATASET.filter((item) => item.region === region);

  if (!needle) {
    return pool.slice(0, MAX_RESULTS);
  }

  const scored: Array<{ entry: AirportEntry; score: number }> = [];
  for (const entry of pool) {
    const code = entry.code.toLowerCase();
    const city = entry.city.toLowerCase();
    const country = entry.country.toLowerCase();
    const airport = entry.airport.toLowerCase();

    if (code === needle) {
      scored.push({ entry, score: 0 });
    } else if (code.startsWith(needle)) {
      scored.push({ entry, score: 1 });
    } else if (city.startsWith(needle)) {
      scored.push({ entry, score: 2 });
    } else if (city.includes(needle) || country.startsWith(needle)) {
      scored.push({ entry, score: 3 });
    } else if (country.includes(needle) || airport.includes(needle)) {
      scored.push({ entry, score: 4 });
    }
  }

  scored.sort((a, b) => a.score - b.score || a.entry.city.localeCompare(b.entry.city));
  return scored.slice(0, MAX_RESULTS).map((s) => s.entry);
}

function HighlightMatch({ text, query }: { text: string; query: string }): HtmlSafeString {
  const needle = query.trim();
  if (!needle) return <>{text}</>;
  const idx = text.toLowerCase().indexOf(needle.toLowerCase());
  if (idx === -1) return <>{text}</>;
  const before = text.slice(0, idx);
  const match = text.slice(idx, idx + needle.length);
  const after = text.slice(idx + needle.length);
  return (
    <>
      {before}
      <mark className="rounded bg-teal-100 px-0.5 font-semibold text-brand-dark">{match}</mark>
      {after}
    </>
  );
}

function recordRecent(recent: string[], code: string): string[] {
  return [code, ...recent.filter((c) => c !== code)].slice(0, 6);
}

export const tsxAutocompleteLiveView = createLiveView<AutocompleteContext, AutocompleteEvents>({
  mount(socket) {
    socket.assign({
      query: "",
      region: "All",
      activeIndex: 0,
      selectedCode: "SFO",
      recentCodes: ["SFO", "LHR", "HND"],
    });
  },
  handleEvent(event, socket) {
    const ctx = socket.context;
    switch (event.type) {
      case "search": {
        const query = typeof event.query === "string" ? event.query : "";
        socket.assign({ query, activeIndex: 0 });
        break;
      }
      case "navigate": {
        const matches = filterAirports(ctx.query, ctx.region);
        const key = event.key ?? "";
        if (key === "ArrowDown" && matches.length > 0) {
          socket.assign({ activeIndex: (ctx.activeIndex + 1) % matches.length });
        } else if (key === "ArrowUp" && matches.length > 0) {
          socket.assign({
            activeIndex: (ctx.activeIndex - 1 + matches.length) % matches.length,
          });
        } else if (key === "Enter" && matches.length > 0) {
          const picked = matches[Math.min(ctx.activeIndex, matches.length - 1)];
          if (picked) {
            socket.assign({
              selectedCode: picked.code,
              query: `${picked.city} (${picked.code})`,
              activeIndex: 0,
              recentCodes: recordRecent(ctx.recentCodes, picked.code),
            });
          }
        } else if (key === "Escape") {
          socket.assign({ query: "", activeIndex: 0 });
        }
        break;
      }
      case "select": {
        const found = AIRPORTS_DATASET.find((item) => item.code === event.code);
        if (!found) return;
        socket.assign({
          selectedCode: found.code,
          recentCodes: recordRecent(ctx.recentCodes, found.code),
        });
        break;
      }
      case "set-region": {
        if (REGIONS.includes(event.region)) {
          socket.assign({ region: event.region, activeIndex: 0 });
        }
        break;
      }
      case "quick-query": {
        socket.assign({ query: event.query, region: "All", activeIndex: 0 });
        break;
      }
      case "clear-query": {
        socket.assign({ query: "", activeIndex: 0 });
        break;
      }
      case "remove-recent": {
        socket.assign({
          recentCodes: ctx.recentCodes.filter((c) => c !== event.code),
        });
        break;
      }
    }
  },
  render(ctx) {
    const matches = filterAirports(ctx.query, ctx.region);
    const clampedActive = matches.length > 0 ? Math.min(ctx.activeIndex, matches.length - 1) : -1;
    const selectedAirport = AIRPORTS_DATASET.find((item) => item.code === ctx.selectedCode) ?? null;
    const recentAirports = ctx.recentCodes
      .map((code) => AIRPORTS_DATASET.find((item) => item.code === code))
      .filter((entry): entry is AirportEntry => entry !== undefined);

    return (
      <section
        id="tsx-autocomplete"
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="mb-1">Airport Typeahead Autocomplete</h1>
            <p className="m-0 text-sm text-slate-600">
              Debounced server search (<code className="text-xs">phx-debounce="150"</code>) across{" "}
              {AIRPORTS_DATASET.length} global hubs with keyboard navigation and recent pills.
            </p>
          </div>
          <span className="inline-flex items-center rounded-full border border-brand/25 bg-teal-50 px-3 py-1 font-mono text-xs font-semibold text-brand-dark">
            {matches.length} {matches.length === 1 ? "match" : "matches"}
          </span>
        </div>

        <div className="mt-5 flex flex-wrap gap-1.5" role="group" aria-label="Filter by region">
          {REGIONS.map((region) => {
            const active = ctx.region === region;
            return (
              <button
                key={region}
                type="button"
                phx-click="set-region"
                phx-value-region={region}
                className={
                  active
                    ? "rounded-full border-brand bg-brand px-3 py-1 text-xs font-semibold text-white hover:border-brand-dark hover:bg-brand-dark"
                    : "rounded-full px-3 py-1 text-xs font-medium text-slate-600"
                }>
                {region}
              </button>
            );
          })}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-5">
          <div className="space-y-3 lg:col-span-3">
            <form phx-change="search" phx-submit="search" className="relative">
              <label htmlFor="autocomplete-input">Search by city, country, or IATA code</label>
              <div className="flex items-center gap-2">
                <input
                  id="autocomplete-input"
                  type="text"
                  name="query"
                  value={ctx.query}
                  phx-debounce="150"
                  phx-keydown="navigate"
                  placeholder="Try Tokyo, LHR, Zurich, or Singapore..."
                  autocomplete="off"
                  role="combobox"
                  aria-expanded="true"
                  aria-controls="autocomplete-results"
                />
                {ctx.query.length > 0 && (
                  <button
                    id="autocomplete-clear-btn"
                    type="button"
                    phx-click="clear-query"
                    className="shrink-0 px-3 py-2 text-xs">
                    Clear
                  </button>
                )}
              </div>
            </form>

            <p className="m-0 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>Keyboard:</span>
              <kbd className="rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] text-slate-700">
                ↑ / ↓
              </kbd>
              <span>highlight</span>
              <kbd className="rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] text-slate-700">
                Enter
              </kbd>
              <span>select</span>
              <kbd className="rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] text-slate-700">
                Esc
              </kbd>
              <span>clear</span>
            </p>

            {matches.length === 0 ? (
              <div
                id="autocomplete-empty"
                className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-5 py-6 text-center">
                <p className="m-0 text-sm font-semibold text-slate-800">
                  No airports matched "{ctx.query}"{ctx.region !== "All" ? ` in ${ctx.region}` : ""}
                  .
                </p>
                <p className="mt-1 mb-3 text-xs text-slate-500">
                  Try searching by 3-letter IATA code, city name, or reset the region filter.
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  {["SFO", "Tokyo", "Zurich", "Singapore"].map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      phx-click="quick-query"
                      phx-value-query={suggestion}
                      className="rounded-full px-3 py-1 text-xs text-brand-dark hover:border-brand">
                      Try "{suggestion}"
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <ul
                id="autocomplete-results"
                role="listbox"
                className="m-0 flex list-none flex-col gap-1.5 p-0">
                {matches.map((entry, idx) => {
                  const isHighlighted = idx === clampedActive;
                  const isSelected = ctx.selectedCode === entry.code;
                  return (
                    <li
                      key={entry.code}
                      role="option"
                      aria-selected={isSelected ? "true" : "false"}>
                      <button
                        type="button"
                        phx-click="select"
                        phx-value-code={entry.code}
                        className={
                          isSelected
                            ? "flex w-full items-center justify-between gap-3 rounded-xl border border-brand bg-teal-50/70 px-4 py-2.5 text-left shadow-none"
                            : isHighlighted
                            ? "flex w-full items-center justify-between gap-3 rounded-xl border border-slate-300 bg-slate-100 px-4 py-2.5 text-left shadow-none"
                            : "flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-left shadow-none hover:border-brand/50 hover:bg-slate-50"
                        }>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-xs font-bold text-brand">
                              <HighlightMatch text={entry.code} query={ctx.query} />
                            </span>
                            <span className="truncate text-sm font-semibold text-slate-900">
                              <HighlightMatch text={entry.city} query={ctx.query} />
                            </span>
                            <span className="truncate text-xs text-slate-500">
                              <HighlightMatch text={entry.country} query={ctx.query} />
                            </span>
                          </div>
                          <div className="mt-0.5 truncate text-xs text-slate-500">
                            <HighlightMatch text={entry.airport} query={ctx.query} />
                          </div>
                        </div>
                        <span className="shrink-0 font-mono text-[11px] text-slate-500">
                          {entry.utcOffset}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <aside className="space-y-4 lg:col-span-2">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <span className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                Selected Hub
              </span>
              {selectedAirport ? (
                <div id="autocomplete-selected-card" className="mt-2 space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="m-0 text-xl font-bold text-slate-900">{selectedAirport.city}</h2>
                    <span className="rounded-lg bg-brand px-2.5 py-0.5 font-mono text-sm font-bold text-white">
                      {selectedAirport.code}
                    </span>
                  </div>
                  <p className="m-0 text-sm text-slate-700">{selectedAirport.airport}</p>
                  <dl className="m-0 grid grid-cols-2 gap-2 border-t border-slate-200 pt-3 text-xs">
                    <div>
                      <dt className="text-slate-500">Country</dt>
                      <dd className="m-0 font-semibold text-slate-800">
                        {selectedAirport.country}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Region</dt>
                      <dd className="m-0 font-semibold text-slate-800">{selectedAirport.region}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Timezone</dt>
                      <dd className="m-0 font-mono font-semibold text-brand-dark">
                        {selectedAirport.utcOffset}
                      </dd>
                    </div>
                  </dl>
                </div>
              ) : (
                <p className="mt-2 mb-0 text-sm text-slate-500">
                  Click any matching airport to inspect details.
                </p>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">Recent Selections</span>
                <span className="font-mono text-[11px] text-slate-400">
                  {recentAirports.length} saved
                </span>
              </div>
              {recentAirports.length === 0 ? (
                <p className="m-0 text-xs text-slate-500">No recent selections yet.</p>
              ) : (
                <div id="autocomplete-recents" className="flex flex-wrap gap-1.5">
                  {recentAirports.map((item) => (
                    <span
                      key={item.code}
                      className="inline-flex items-center overflow-hidden rounded-full border border-brand/30 bg-teal-50 text-xs font-medium text-brand-dark">
                      <button
                        type="button"
                        phx-click="select"
                        phx-value-code={item.code}
                        className="rounded-none border-0 bg-transparent px-2.5 py-1 text-xs font-semibold text-brand-dark shadow-none hover:bg-teal-100">
                        {item.code} · {item.city}
                      </button>
                      <button
                        type="button"
                        phx-click="remove-recent"
                        phx-value-code={item.code}
                        aria-label={`Remove ${item.code} from recent`}
                        className="rounded-none border-0 border-l border-brand/20 bg-transparent px-2 py-1 text-xs text-slate-500 shadow-none hover:bg-teal-100 hover:text-rose-600">
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </aside>
        </div>
      </section>
    );
  },
});
