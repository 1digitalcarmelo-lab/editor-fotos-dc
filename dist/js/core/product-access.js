// Contrato de acceso de la Suite. No crea permisos ni modifica suscripciones.
const PRO_ACCESS_STATES = ['product_full', 'bundle_full', 'suite_full', 'trial_active'];

export function isProAccessState(state) {
  return PRO_ACCESS_STATES.includes(state);
}

export function canAccessProduct(access, { allowFree = false } = {}) {
  return access?.can_access === true &&
    (isProAccessState(access.access_state) || (allowFree && access.access_state === 'free_active'));
}

export async function getProductAccess(client, productSlug) {
  const out = await getProductAccessRaw(client, productSlug);
  const row = Array.isArray(out?.data) ? out.data[0] : out?.data;
  if (!out?.error && row?.can_access === true) dcPlanWatch(client, productSlug);
  return out;
}

async function getProductAccessRaw(client, productSlug) {
  const params = { p_product_slug: productSlug };
  // dc_open_product_access = v2 + arranca la prueba de 30 días la primera vez que se abre la herramienta.
  const opened = await client.rpc('dc_open_product_access', params);
  if (opened.error?.code !== 'PGRST202') return opened;
  const result = await client.rpc('get_my_product_access_v2', params);
  // Compatibilidad solo si V2 no existe en el esquema. Errores de permiso,
  // red o servidor se devuelven tal cual, sin intentar otro camino de acceso.
  if (result.error?.code === 'PGRST202') {
    return client.rpc('get_my_product_access', params);
  }
  return result;
}

// Aviso "Tu plan vence en X días": carga el script compartido de la Suite solo con la sesión ya verificada
// (no aparece en páginas públicas) y le registra la RPC; nunca pasa tokens.
function dcPlanWatch(client, slug) {
  try {
    if (!document.querySelector('script[data-herramienta]')) {
      const s = document.createElement('script');
      s.src = 'https://suite.digitalcarmelo.com/suite-pruebas.js?v=20261221';
      s.setAttribute('data-herramienta', slug);
      document.head.appendChild(s);
    }
    const o = { productSlug: slug, trialAccess: false, rpc: (n, a) => client.rpc(n, a) };
    if (window.DCSuiteBeta) window.DCSuiteBeta.watch(o); else (window.DCSuiteBetaQueue ||= []).push(o);
  } catch (_) { /* sin aviso */ }
}
