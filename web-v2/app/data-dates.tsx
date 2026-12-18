type Props = {
  modelDate?:string;
  loading:boolean;
  failed:boolean;
  statistical?:boolean;
};

export default function DataDates({modelDate,loading,failed,statistical}:Props){
  return <div className="model-date" aria-live="polite">
    {loading ? "Loading…" : failed ? "Data unavailable" : <>
      {statistical ? "Statistical model through" : "Model through"}
      {modelDate ? <time dateTime={modelDate}>{modelDate}</time> : <span>—</span>}
    </>}
  </div>;
}
