export const stages = ['Observe', 'Features', 'Models', 'Calibrate', 'Forecast']
export const families = { xr: 'X-rays', fl: 'Flare history', ar: 'Active regions' }
export const validProbability = value => Number.isFinite(value) && value >= 0 && value <= 1

// A model card can outlive a deployment in an open tab. Never pair another
// run's feature names or calibration curve with a newly polled forecast.
export function engineData(now, model) {
  const snapshot = now.error ? null : now.data
  const valid = validProbability(snapshot?.probability) && snapshot.horizon_h === 24 &&
    Date.parse(snapshot.valid_until) - Date.parse(snapshot.issued) === 86400000
  const forecast = valid ? snapshot : null
  const match = forecast?.model_run && model?.mlflow_run_id === forecast.model_run
  const architecture = match && model.kind === 'ens_lr_mono' ? model.architecture : null
  const trace = forecast?.inference
  const ready = Array.isArray(architecture?.features) && architecture.features.length > 0 &&
    architecture.isotonic?.length > 1 && Array.isArray(architecture.first_tree) &&
    Number.isInteger(trace?.first_leaf) && trace.values?.length === architecture.features.length &&
    trace.values.every(v=>v===null || Number.isFinite(v)) &&
    trace.standardized?.length === trace.values.length && trace.standardized.every(Number.isFinite) &&
    [trace.raw,trace.logistic,trace.lightgbm].every(validProbability) &&
    Math.abs(trace.raw-(trace.lightgbm+trace.logistic)/2) < 1e-10
  return { forecast, trace: ready ? trace : null, architecture: ready ? architecture : null,
    model: match ? model : null, loading: !now.error && !now.data }
}

export function featureUnit(name) {
  if (/^xr_(now|max|mean|bg)/.test(name)) return 'log₁₀(W/m²)'
  if (/^xr_(trend|excess|std)/.test(name)) return 'dex'
  if (name.includes('hours') || name === 'ar_age_h') return 'h'
  if (name.includes('area')) return 'µHem'
  if (name.includes('lam')) return 'M+ / day'
  if (name === 'ar_extent_max') return '°'
  if (name === 'xr_valid_24h' || name === 'ar_p_mcintosh') return 'fraction'
  if (/^ar_(mag|zur|pen|comp)/.test(name)) return 'score'
  return 'count'
}

// Preserve topology and leaf numbering from LightGBM. Allocate space by
// subtree size so an unbalanced tree stays legible at narrow aspect ratios.
export function treeLayout(tree,leaf) {
  let n=0, maxDepth=0
  const nodes=[]
  function visit(branch,depth) {
    maxDepth = Math.max(depth,maxDepth)
    const children = Array.isArray(branch) ? branch.map(child=>visit(child,depth+1)) : []
    const x = children.length ? (children[0].x+children[1].x)/2 : n++
    const node = {x,depth,children,active:children.length ? children.some(c=>c.active) : branch===leaf}
    nodes.push(node)
    return node
  }
  visit(tree,0)
  for (const node of nodes) {
    node.point = [-.945+node.x/Math.max(n-1,1)*1.17,.695-node.depth/Math.max(maxDepth,1)*.63,0]
  }
  return nodes
}
