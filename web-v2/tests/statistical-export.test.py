import importlib.util, unittest
from pathlib import Path
import numpy as np
root=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('exporter',root/'scripts/refresh-statistical-model.py')
exporter=importlib.util.module_from_spec(spec);spec.loader.exec_module(exporter)
class Correlations(unittest.TestCase):
 def test_matched_dates_and_signed_values(self):
  rng=np.random.default_rng(24);f=rng.normal(size=(250,20));c=rng.normal(size=(250,6));c[:,0]=-f[:,1];c[:,1]=4
  dates=np.arange('2025-01-01','2025-09-08',dtype='datetime64[D]').astype(str).tolist()
  published=dict(zip(dates,c));published['2099-01-01']=np.ones(6)*999
  result=exporter.conventional_relationships(dates,f,published)
  self.assertEqual(result['endDate'],dates[-1]);self.assertEqual(result['observations'],250)
  self.assertAlmostEqual(result['correlations'][1,0],-1);self.assertTrue(np.isnan(result['correlations'][:,1]).all())
  expected=np.corrcoef(np.column_stack([f,c[:,[0,2,3,4,5]]]),rowvar=False)[:20,20:]
  np.testing.assert_allclose(result['correlations'][:,[0,2,3,4,5]],expected,atol=1e-14)
  del published[dates[10]];self.assertIsNone(exporter.conventional_relationships(dates,f,published))
 def test_published_comparison_against_archived_scores(self):
  private=root.parent/'research-imports';model=private/'statistical-coverage-2026-11-26/models/2026-07-10.json'
  if not model.exists():self.skipTest('Private research data not installed')
  import json
  b=json.loads(model.read_text());published=exporter.french_returns(private/'factor-quality-audit/F-F_Research_Data_5_Factors_2x3_daily.csv',private/'factor-quality-audit/F-F_Momentum_Factor_daily.csv')
  for snapshot in b['snapshots']:
   scores=np.load(private/f"Axioma_Visual_Variants_2026-10-18/results/checkpoints/REIT_2026-07-10_{snapshot['variant']}_EW63.npz")['pret']
   conventional=np.array([published[d] for d in snapshot['dates']])
   expected=np.corrcoef(np.column_stack([scores,conventional]),rowvar=False)[:20,20:]
   np.testing.assert_allclose(snapshot['conventional']['correlations'],expected,atol=1e-10)
if __name__=='__main__':unittest.main()
