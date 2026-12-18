/** Store only the named allocation and the displayed risk estimate, never the underlying model or uploaded files. */
export type PortfolioPosition = {ticker: string; name: string; sector: string; value: number};
export type SavedPortfolio = {
  id: string;
  name: string;
  asOf: string;
  source: string;
  method: string;
  proposalRisk?: {annualVolatility:number; sessions:number; model:string; grossCoverage:number|null};
  holdings: PortfolioPosition[];
};
export const portfolioStorageKey = "factorscope.portfolios.v1";
type Store = Pick<Storage, "getItem" | "setItem">;

const isName = (name: unknown): name is string => typeof name === "string" && !!name.trim();
const nameKey = (name: string) => name.trim().replace(/\s+/g," ").toLowerCase();
function checkPortfolio(item: SavedPortfolio) {
  if (!item || !isName(item.id) || !isName(item.name) || !isName(item.source) || !isName(item.method)
      || !/^\d{4}-\d{2}-\d{2}$/.test(item.asOf) || !Array.isArray(item.holdings)) return false;
  const risk=item.proposalRisk;
  if (risk!==undefined && (!risk || !isName(risk.model) || !Number.isInteger(risk.sessions) || risk.sessions<1
      || !Number.isFinite(risk.annualVolatility) || risk.annualVolatility<0
      || (risk.grossCoverage!==null && (!Number.isFinite(risk.grossCoverage) || risk.grossCoverage<0 || risk.grossCoverage>1)))) return false;
  const seen = new Set<string>();
  let total = 0;
  for (const h of item.holdings) {
    if (!h || !isName(h.ticker) || typeof h.name !== "string" || typeof h.sector !== "string"
        || !Number.isFinite(h.value) || seen.has(h.ticker)) return false;
    seen.add(h.ticker);
    total += h.value;
  }
  return seen.has("CASH") && seen.size > 1 && Number.isFinite(total) && total > 0;
}

export function readPortfolios(storage: Store): SavedPortfolio[] {
  const raw = storage.getItem(portfolioStorageKey);
  if (raw === null) return [];
  const items = JSON.parse(raw);
  if (!Array.isArray(items) || !items.every(checkPortfolio)
      || new Set(items.map(item=>item.id)).size !== items.length) {
    throw Error("Saved portfolios could not be read.");
  }
  return items;
}

/** Keep all stock rows, including eligible zero weights. Unmodeled holdings keep their original dollars. */
export function createPortfolio(
  info: Omit<SavedPortfolio, "holdings">,
  original: PortfolioPosition[],
  weights: Record<string,number>,
  covered: string[],
): SavedPortfolio {
  const capital = original.reduce((sum,h)=>sum+h.value,0);
  const modeled = new Set(covered);
  const holdings = original.filter(h=>h.ticker !== "CASH").map(({ticker,name,sector,value}) => ({
    ticker, name, sector, value: modeled.has(ticker) ? weights[ticker] * capital : value,
  }));
  const tickers = new Set(holdings.map(h=>h.ticker));
  if (Object.entries(weights).some(([t,w])=>!Number.isFinite(w) || (w !== 0 && !tickers.has(t))))
    throw Error("The proposed positions do not match this portfolio.");
  const cash = capital - holdings.reduce((sum,h)=>sum+h.value,0);
  holdings.push({ticker:"CASH", name:"Cash and collateral", sector:"Cash", value:cash});
  const item = {...info,name:info.name.trim(),holdings};
  if (!item.name || item.name.length > 60) throw Error("Enter a portfolio name of up to 60 characters.");
  if (!checkPortfolio(item)) throw Error("Check the proposed weights and portfolio value.");
  return item;
}

export function savePortfolio(storage: Store, item: SavedPortfolio, reserved: string[] = []) {
  if (!checkPortfolio(item)) throw Error("Check the proposed holdings.");
  const items = readPortfolios(storage);
  const names = ["Default Portfolio","AI Theme Portfolio","US Equity · hindsight","My portfolio",...reserved,...items.map(p=>p.name)];
  if (items.some(p=>p.id===item.id) || names.some(n=>nameKey(n)===nameKey(item.name))) {
    throw Error("This name is already in use. Choose another name.");
  }
  const next = [...items,item];
  storage.setItem(portfolioStorageKey,JSON.stringify(next));
  return next;
}

export function removePortfolio(storage: Store, id: string) {
  const next = readPortfolios(storage).filter(item=>item.id!==id);
  storage.setItem(portfolioStorageKey, JSON.stringify(next));
  return next;
}

/** A stored allocation can be compared on the active book's capital only if its fixed weights still match. */
export function compatibleWeights(saved: SavedPortfolio, current: {ticker:string;value:number}[], covered: string[]) {
  const active = new Set(current.map(h=>h.ticker));
  if (saved.holdings.some(h=>h.value!==0 && h.ticker!=="CASH" && !active.has(h.ticker))) return null;
  const savedCapital = saved.holdings.reduce((sum,h)=>sum+h.value,0);
  const capital = current.reduce((sum,h)=>sum+h.value,0);
  if (!(savedCapital>0 && capital>0)) return null;
  const target = new Map(saved.holdings.map(h=>[h.ticker,h.value/savedCapital]));
  const modeled = new Set(covered);
  const weights: Record<string,number> = {};
  for (const h of current) {
    if (h.ticker==="CASH") continue;
    const weight = target.get(h.ticker) ?? 0;
    if (modeled.has(h.ticker)) weights[h.ticker]=weight;
    else if (Math.abs(weight-h.value/capital)>1e-10) return null;
  }
  return weights;
}
