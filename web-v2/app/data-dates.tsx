type Props = {
  modelDate?:string;
  factorDate?:string;
  loading:boolean;
  failed:boolean;
};

export default function DataDates({modelDate,factorDate,loading,failed}:Props){
  const earlier=modelDate && factorDate && modelDate<factorDate;
  return <div className="model-date" aria-live="polite">
    {loading ? "Loading…" : failed ? "Data unavailable" :
      earlier ? "This view ends before the latest published factor date." :
      "Models run through the last date with published factor data."}
  </div>;
}
