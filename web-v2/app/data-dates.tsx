import type {MarketPayload} from "@/lib/analytics";

type Props = {
  payload:MarketPayload|null;
  holdingsDate?:string;
  modelDate?:string;
  snapshot:boolean;
  loading:boolean;
  failed:boolean;
  statistical?:boolean;
};

export default function DataDates({payload,holdingsDate,modelDate,snapshot,loading,failed,statistical}:Props){
  const source=payload?.series.SPY?.exchange==="Uploaded"?"Uploaded":"Yahoo";
  const dates:[string,string|null|undefined,string][]=[
    ["Holdings",snapshot?"Undated":holdingsDate,"Date of the selected holdings"],
    ["Prices",payload?.priceThrough,source+" adjusted SPY close before alignment"],
    ["French factors",payload?.academicFactors?.through,"Latest published session in the factor files"],
    [statistical?"Statistical model":"Risk cutoff",modelDate,statistical?"Selected snapshot or latest covered model date":"Last aligned trading session for the selected portfolio"]
  ];
  return <div className="data-dates" role="group" aria-label="Portfolio data dates">
    {dates.map(([label,value,title])=><span key={label} title={title}>{label}
      {value&&value!=="Undated"?<time dateTime={value}>{value}</time>:<b>{value||"—"}</b>}
    </span>)}
    {(loading||failed)&&<span className="data-flag">{loading?"Loading…":"Data unavailable"}</span>}
  </div>;
}
