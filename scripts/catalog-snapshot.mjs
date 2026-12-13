// Only aggregate integer buckets may enter a release build. The first release
// (or a temporarily unavailable stats host) uses the deterministic fallback.
let ranks = {};
try {
  const response = await fetch('https://kssmi.com/api/product-heat.php?catalog=1', {
    signal: AbortSignal.timeout(5000), redirect: 'error'
  });
  if (response.ok && response.headers.get('content-type')?.includes('application/json')) {
    const data = await response.json();
    const clean = (values,max) => Object.fromEntries(Object.entries(values || {}).filter(([k,v])=>
      /^KS-\d{4,8}$/.test(k) && Number.isInteger(v) && v>0 && v<=max).slice(0,4000));
    ranks = {heat:clean(data.heat ?? data,10),exposure:clean(data.exposure,3)};
  }
} catch { console.error('No heat snapshot available. Using catalogue defaults.'); }
process.stdout.write(JSON.stringify(ranks));
