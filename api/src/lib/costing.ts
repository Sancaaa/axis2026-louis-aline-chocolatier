/**
 * Kitchen Costing Math:
 * 1. Weighted Average Cost (WAC) for fluctuating raw materials & yield-stable goods.
 * 2. Dynamic Effective Unit COGS for molded pralines (defect cost absorbed into good units).
 */

export function calcWeightedAverageCost(
  currentQty: number,
  currentAvgCost: number,
  addedQty: number,
  addedTotalCostIdr: number
): number {
  const safeCurrentQty = Math.max(0, currentQty);
  const totalQty = safeCurrentQty + addedQty;
  if (totalQty <= 0) return currentAvgCost;
  const totalValue = safeCurrentQty * currentAvgCost + addedTotalCostIdr;
  return totalValue / totalQty;
}

export interface MoldBatchCostResult {
  effectiveUnitCostIdr: number;
  defectCostIdr: number;
  yieldRatePct: number;
}

export function calcMoldBatchCosting(
  totalMaterialCostIdr: number,
  goodQty: number,
  defectQty: number
): MoldBatchCostResult {
  const safeGood = Math.max(1, goodQty);
  const totalProduced = Math.max(1, goodQty + Math.max(0, defectQty));
  // Effective COGS absorbs defect material cost into good sellable units
  const effectiveUnitCostIdr = Math.round(totalMaterialCostIdr / safeGood);
  // Defect cost tracked separately for kitchen yield analytics & finance visibility
  const defectCostIdr = defectQty > 0 ? Math.round((totalMaterialCostIdr * defectQty) / totalProduced) : 0;
  const yieldRatePct = Math.round((goodQty / totalProduced) * 1000) / 10;
  return { effectiveUnitCostIdr, defectCostIdr, yieldRatePct };
}
