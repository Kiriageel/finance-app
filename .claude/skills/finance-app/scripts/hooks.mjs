export async function resolve(spec, ctx, next) {
  if (spec.endsWith('/supabaseClient') || spec.endsWith('/supabaseClient.js')) {
    return { url: new URL('./mock-supabase.mjs', import.meta.url).href, shortCircuit: true };
  }
  if (spec.startsWith('.') && !/\.[mc]?js$/.test(spec)) {
    try { return await next(spec + '.js', ctx); } catch {}
  }
  return next(spec, ctx);
}
