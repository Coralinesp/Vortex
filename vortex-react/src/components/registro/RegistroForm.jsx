import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  fetchSuscripciones,
  registrarEmpresa,
  loginUsuario,
  iniciarSuscripcionStripe,
  createPayPalOrder,
  consultarRncPublico,
} from '../../services/registerApi.js';
import { PASSWORD_RULES, formatCedulaRncInput, formatPhoneInput, parsePlanFeatures } from '../../utils/registroHelpers.js';
import LegalModal from './LegalModal.jsx';
import { IDS_PLANES_AUTOSERVICIO } from '../../data/plans.js';
import { TERMS_SECTIONS, PRIVACY_SECTIONS } from '../../data/legalModal.js';
import { GIROS_REGISTRO, TIPOS_NEGOCIO } from '../../data/tiposNegocio.js';
import SelectorOpciones from './SelectorOpciones.jsx';

const STEP_LABELS = { empresa: 'Empresa', usuario: 'Usuario', suscripcion: 'Suscripción', pago: 'Pago' };
const STRIPE_PENDING_KEY = 'vortex_registro_stripe_pending';
const PAYPAL_PENDING_KEY = 'vortex_registro_paypal_pending';

const INITIAL_FORM = {
  name: '',
  telefono: '',
  documentoFiscal: '',
  // A qué se dedica (obligatorio): con "Otro" se elige además qué vende.
  giro: '',
  tipoNegocio: '',
  nombreAdmin: '',
  email: '',
  password: '',
  confirmPassword: '',
  suscripcionId: null,
};

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M20 6 9 17l-5-5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function EyeIcon({ open }) {
  if (open) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3.5 3.5l17 17M10.6 10.7a3 3 0 0 0 4.2 4.2M7.4 7.6C5 9.1 3.3 11.2 2 12c1.4 2.4 5 7 10 7 1.8 0 3.4-.6 4.8-1.4M12.5 5c5 0 8.6 4.6 10 7-.5.9-1.3 2-2.4 3" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12c1.4-2.4 5-7 10-7s8.6 4.6 10 7c-1.4 2.4-5 7-10 7s-8.6-4.6-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

/* Lo que dice la DGII del RNC escrito. */
function EstadoRncDgii({ consulta }) {
  if (consulta.estado === 'buscando') return <span className="regw-rnc">Verificando con la DGII…</span>;
  if (consulta.estado === 'noEncontrado') {
    return <span className="regw-rnc is-error">Este RNC no aparece en el padrón de la DGII.</span>;
  }
  if (consulta.estado !== 'encontrado') return null;
  const { nombre, estado, permiteRegistro } = consulta.datos;
  if (!permiteRegistro) {
    return <span className="regw-rnc is-error">{nombre} · {estado} en la DGII: no se puede registrar con este RNC.</span>;
  }
  return (
    <span className={`regw-rnc ${estado === 'ACTIVO' ? 'is-ok' : 'is-warn'}`}>
      {estado === 'ACTIVO' ? '✓ ' : ''}{nombre} · {estado === 'ACTIVO' ? 'Activo en la DGII' : `${estado} en la DGII`}
    </span>
  );
}

export default function RegistroForm() {
  const [searchParams] = useSearchParams();
  const planDesdeUrl = Number(searchParams.get('plan')) || null;

  const [form, setForm] = useState(() => ({ ...INITIAL_FORM, email: searchParams.get('email') || '' }));
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [legalModal, setLegalModal] = useState(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isPasswordFocused, setIsPasswordFocused] = useState(false);

  const [suscripciones, setSuscripciones] = useState([]);
  const [loadingPlans, setLoadingPlans] = useState(true);
  const [plansError, setPlansError] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [cuenta, setCuenta] = useState(null); // { empresaId, usuarioId, sucursalId } tras crear la cuenta

  const [metodoPago, setMetodoPago] = useState('tarjeta');
  const [procesandoPago, setProcesandoPago] = useState(false);

  const [stepIndex, setStepIndex] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetchSuscripciones()
      .then((data) => {
        // Solo los planes de autoservicio (Básico y Profesional): Empresarial es "a cotizar" y se
        // contrata por Contacto -- antes aparecía acá con el precio del backend, distinto de lo
        // que anuncia la página de planes.
        if (!cancelled) setSuscripciones(data.filter((plan) => IDS_PLANES_AUTOSERVICIO.includes(plan.id)));
      })
      .catch((err) => {
        if (!cancelled) setPlansError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoadingPlans(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Si llegamos desde "Empezar ahora" de un plan en /planes (?plan=2), ese plan ya viene
  // elegido y el paso de "Suscripción" del wizard se salta -- solo falta llenar los datos y
  // pagar. `planValido` evita saltarnos el paso con un id que no existe (link viejo/roto).
  const planValido = !loadingPlans && suscripciones.some((p) => p.id === planDesdeUrl);
  const omitirPasoPlan = Boolean(planDesdeUrl) && planValido;

  useEffect(() => {
    if (planValido && !form.suscripcionId) {
      setForm((prev) => ({ ...prev, suscripcionId: planDesdeUrl }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planValido]);

  const PASOS = omitirPasoPlan ? ['empresa', 'usuario', 'pago'] : ['empresa', 'usuario', 'suscripcion', 'pago'];
  const fase = PASOS[Math.min(stepIndex, PASOS.length - 1)];
  const TOTAL_PASOS = PASOS.length;

  // RNC (9 dígitos) consultado en el padrón de la DGII mientras se escribe. La cédula no se
  // consulta. El backend lo vuelve a validar al registrar.
  const rncEscrito = form.documentoFiscal.replace(/\D/g, '');
  const [consultaRnc, setConsultaRnc] = useState({ estado: 'idle', rnc: '' });
  useEffect(() => {
    if (rncEscrito.length !== 9) {
      setConsultaRnc({ estado: 'idle', rnc: '' });
      return undefined;
    }
    let cancelado = false;
    setConsultaRnc({ estado: 'buscando', rnc: rncEscrito });
    const t = setTimeout(async () => {
      const r = await consultarRncPublico(rncEscrito);
      if (cancelado) return;
      setConsultaRnc({ ...r, rnc: rncEscrito });
      // Si todavía no escribió el nombre, se llena con el de la DGII.
      if (r.estado === 'encontrado' && r.datos?.permiteRegistro) {
        setForm((prev) => (prev.name.trim() ? prev : { ...prev, name: r.datos.nombre }));
      }
    }, 350);
    return () => {
      cancelado = true;
      clearTimeout(t);
    };
  }, [rncEscrito]);
  const rncRechazado = consultaRnc.rnc === rncEscrito
    && (consultaRnc.estado === 'noEncontrado' || (consultaRnc.estado === 'encontrado' && !consultaRnc.datos?.permiteRegistro));

  function handleChange(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  const passwordRules = PASSWORD_RULES.map((rule) => ({ ...rule, ok: rule.test(form.password) }));
  const passwordsMatch = form.password && form.confirmPassword ? form.password === form.confirmPassword : null;
  const planSeleccionado = suscripciones.find((p) => p.id === form.suscripcionId);

  function handleNext() {
    setError('');

    if (fase === 'empresa') {
      if (!form.name || !form.documentoFiscal || !form.telefono) return setError('Completa los datos de la empresa.');
      const soloDigitos = form.documentoFiscal.replace(/\D/g, '');
      if (soloDigitos.length !== 9 && soloDigitos.length !== 11) {
        return setError('Ingresa un RNC válido (9 dígitos) o una cédula válida (11 dígitos).');
      }
      if (soloDigitos.length === 9) {
        if (consultaRnc.estado === 'buscando') return setError('Estamos verificando tu RNC con la DGII, espera un momento.');
        if (consultaRnc.estado === 'noEncontrado') return setError('Ese RNC no aparece en el padrón de la DGII. Verifícalo o regístrate con tu cédula.');
        if (rncRechazado) return setError(`Ese RNC está ${consultaRnc.datos.estado} en la DGII. No se puede registrar una empresa con él.`);
      }
      if (!form.giro) return setError('Elige a qué se dedica tu negocio.');
      if (!form.tipoNegocio) return setError('Elige qué vende tu negocio.');
      return setStepIndex((i) => i + 1);
    }

    if (fase === 'usuario') {
      if (!form.nombreAdmin || !form.email || !form.password || !form.confirmPassword) return setError('Completa los campos de usuario.');
      if (!passwordRules.every((rule) => rule.ok)) return setError('Contraseña no segura.');
      if (!passwordsMatch) return setError('Las contraseñas no coinciden.');
      if (!acceptedTerms) return setError('Debes aceptar los términos.');

      // Con el plan ya preseleccionado no hay paso de "Suscripción" que mostrar -- se crea la
      // cuenta de una vez y se pasa directo a pago.
      if (omitirPasoPlan) return crearCuentaYContinuar();
      return setStepIndex((i) => i + 1);
    }
  }

  // Se crea la cuenta de verdad (Empresa + Usuario admin) y se inicia sesión, para que el paso
  // de pago pueda llamar a /api/Pagos/* con una sesión real.
  async function crearCuentaYContinuar() {
    setError('');
    if (!form.suscripcionId) return setError('Selecciona un plan.');

    setSubmitting(true);
    try {
      // POST /api/Empresa/registrar devuelve el RegisterEmpresaResponse directo, sin envoltorio
      // { data: ... } -- a diferencia de los servicios con axios del sistema original.
      const datos = (await registrarEmpresa(form)) ?? {};
      await loginUsuario({ email: form.email, password: form.password });
      setCuenta({ empresaId: datos.empresaId, usuarioId: datos.usuarioId, sucursalId: datos.sucursalId });
      setStepIndex(PASOS.indexOf('pago'));
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const origin = window.location.origin;
  const cancelUrl = `${origin}/registro?pagoCancelado=true`;

  async function handleStripe() {
    setError('');
    setProcesandoPago(true);
    try {
      const resultado = await iniciarSuscripcionStripe({
        empresaId: cuenta.empresaId,
        usuarioId: cuenta.usuarioId,
        suscripcionId: planSeleccionado.id,
        successUrl: `${origin}/registro/pago/stripe`,
        cancelUrl,
      });
      if (!resultado?.url) throw new Error('No se pudo iniciar la suscripción con Stripe.');

      sessionStorage.setItem(
        STRIPE_PENDING_KEY,
        JSON.stringify({ ...cuenta, planId: planSeleccionado.id, monto: Number(planSeleccionado.precio) })
      );
      window.location.href = resultado.url;
    } catch (err) {
      setError(err.message);
      setProcesandoPago(false);
    }
  }

  async function handlePayPal() {
    setError('');
    setProcesandoPago(true);
    try {
      const orden = await createPayPalOrder({
        amount: Number(planSeleccionado.precio),
        currency: 'USD',
        returnUrl: `${origin}/registro/pago/paypal`,
        cancelUrl,
      });
      const approveLink = orden?.links?.find((l) => l.rel === 'approve')?.href;
      if (!approveLink) throw new Error('PayPal no devolvió un enlace de aprobación válido.');

      sessionStorage.setItem(
        PAYPAL_PENDING_KEY,
        JSON.stringify({ ...cuenta, planId: planSeleccionado.id, monto: Number(planSeleccionado.precio) })
      );
      window.location.href = approveLink;
    } catch (err) {
      setError(err.message);
      setProcesandoPago(false);
    }
  }

  return (
    <div className="regw-form-panel">
      <img className="regw-logo" src="/assets/vortex (1).png" alt="Vortex" />

      <h1 className="regw-title">Regístrate</h1>

      <div className="regw-progress">
        <div className="regw-progress-row">
          <span>
            Paso {stepIndex + 1} de {TOTAL_PASOS}
          </span>
          <span>{STEP_LABELS[fase]}</span>
        </div>
        <div className="regw-track">
          <div className="regw-fill" style={{ width: `${((stepIndex + 1) / TOTAL_PASOS) * 100}%` }}></div>
        </div>
      </div>

      {(error || plansError) && <div className="regw-error">{error || plansError}</div>}

      <form
        className="regw-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (fase === 'suscripcion') crearCuentaYContinuar();
          else if (fase === 'empresa' || fase === 'usuario') handleNext();
        }}
      >
        {fase === 'empresa' && (
          <>
            {omitirPasoPlan && planSeleccionado && (
              <p className="regw-hint">
                Plan elegido: <b>{planSeleccionado.nombre}</b> — RD${Number(planSeleccionado.precio).toLocaleString('es-DO')}/mes
              </p>
            )}
            <label className="regw-field">
              <span>Nombre de la empresa</span>
              <input type="text" placeholder="Ej: Comercial Pérez SRL" value={form.name} onChange={(e) => handleChange('name', e.target.value)} />
            </label>
            <label className="regw-field">
              <span>Teléfono de contacto</span>
              <input
                type="tel"
                placeholder="Ej: 809-000-0000"
                value={form.telefono}
                onChange={(e) => handleChange('telefono', formatPhoneInput(e.target.value))}
              />
            </label>
            <label className="regw-field">
              <span>RNC / Cédula de la empresa</span>
              <input
                type="text"
                placeholder="Ej: 1-31-23456-7"
                maxLength={13}
                value={form.documentoFiscal}
                onChange={(e) => handleChange('documentoFiscal', formatCedulaRncInput(e.target.value))}
              />
              <span className="regw-hint">¿Todavía no tienes RNC? Puedes registrarte con tu cédula.</span>
              <EstadoRncDgii consulta={consultaRnc} />
            </label>
            <div className="regw-field">
              <span>¿A qué se dedica tu negocio?</span>
              <SelectorOpciones
                ariaLabel="¿A qué se dedica tu negocio?"
                opciones={GIROS_REGISTRO}
                value={form.giro}
                onChange={(valor) => {
                  const giro = GIROS_REGISTRO.find((g) => g.value === valor);
                  setForm((prev) => ({ ...prev, giro: valor, tipoNegocio: giro?.tipo ?? '' }));
                }}
              />
              <span className="regw-hint">Adapta Vortex a tu negocio (menú, módulos, inventario). No se puede cambiar después sin escribirnos.</span>
            </div>
            {form.giro === 'otro' && (
              <div className="regw-field">
                <span>¿Qué vende tu negocio?</span>
                <SelectorOpciones
                  ariaLabel="¿Qué vende tu negocio?"
                  opciones={TIPOS_NEGOCIO}
                  value={form.tipoNegocio}
                  onChange={(valor) => handleChange('tipoNegocio', valor)}
                />
              </div>
            )}
          </>
        )}

        {fase === 'usuario' && (
          <>
            <label className="regw-field">
              <span>Tu nombre</span>
              <input type="text" placeholder="Ej: María Pérez" value={form.nombreAdmin} onChange={(e) => handleChange('nombreAdmin', e.target.value)} />
            </label>
            <label className="regw-field">
              <span>Email administrativo</span>
              <input type="email" placeholder="admin@tunegocio.com" value={form.email} onChange={(e) => handleChange('email', e.target.value)} />
            </label>
            <label className="regw-field">
              <span>Contraseña</span>
              <div className="regw-input-wrap">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={form.password}
                  onFocus={() => setIsPasswordFocused(true)}
                  onChange={(e) => handleChange('password', e.target.value)}
                />
                <button type="button" className="regw-eye" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
                  <EyeIcon open={showPassword} />
                </button>
              </div>
            </label>
            <label className="regw-field">
              <span>Confirmar contraseña</span>
              <div className="regw-input-wrap">
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  className={passwordsMatch === false ? 'is-error' : ''}
                  value={form.confirmPassword}
                  onChange={(e) => handleChange('confirmPassword', e.target.value)}
                />
                <button
                  type="button"
                  className="regw-eye"
                  onClick={() => setShowConfirmPassword((v) => !v)}
                  aria-label={showConfirmPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                >
                  <EyeIcon open={showConfirmPassword} />
                </button>
              </div>
              {passwordsMatch !== null && (
                <span className={`regw-match ${passwordsMatch ? 'ok' : 'err'}`}>
                  {passwordsMatch ? '✓ Las contraseñas coinciden' : '✕ Las contraseñas no coinciden'}
                </span>
              )}
            </label>

            {isPasswordFocused && (
              <div className="regw-pass-rules">
                {passwordRules.map((rule) => (
                  <span className={`regw-pass-rule${rule.ok ? ' is-ok' : ''}`} key={rule.key}>
                    <CheckIcon />
                    {rule.key}
                  </span>
                ))}
              </div>
            )}

            <label className="regw-terms">
              <input type="checkbox" checked={acceptedTerms} onChange={(e) => setAcceptedTerms(e.target.checked)} />
              Acepto los{' '}
              <button type="button" className="regw-link regw-link-btn" onClick={() => setLegalModal('terminos')}>
                términos y condiciones
              </button>{' '}
              y la{' '}
              <button type="button" className="regw-link regw-link-btn" onClick={() => setLegalModal('privacidad')}>
                política de privacidad
              </button>
              .
            </label>
          </>
        )}

        {fase === 'suscripcion' && (
          <>
            <p className="regw-hint">El pago no se efectúa ahora, solo queremos saber tu interés.</p>
            {loadingPlans && <p className="regw-hint">Cargando planes…</p>}
            {!loadingPlans && !plansError && suscripciones.length === 0 && (
              <div className="regw-error">
                No hay planes disponibles en este momento. Intenta de nuevo en unos minutos o escríbenos desde Contacto.
              </div>
            )}
            {!loadingPlans && (
              <div className="regw-plans" role="radiogroup" aria-label="Plan de interés">
                {suscripciones.map((plan) => {
                  const selected = form.suscripcionId === plan.id;
                  const features = parsePlanFeatures(plan.descripcion);
                  return (
                    <div
                      key={plan.id}
                      className={`regw-plan${selected ? ' is-selected' : ''}`}
                      role="radio"
                      aria-checked={selected}
                      tabIndex={0}
                      onClick={() => handleChange('suscripcionId', plan.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleChange('suscripcionId', plan.id);
                        }
                      }}
                    >
                      <div className="regw-plan-top">
                        <span className="regw-plan-radio" aria-hidden="true"></span>
                        <span className="regw-plan-name">{plan.nombre}</span>
                        <span className="regw-plan-price">RD${Number(plan.precio).toLocaleString('es-DO')}/mes</span>
                      </div>
                      {features.length > 0 && (
                        <ul className="regw-plan-features">
                          {features.map((feature) => (
                            <li key={feature}>{feature}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {fase === 'pago' && planSeleccionado && (
          <>
            <p className="regw-hint">
              Te llevaremos a una página segura -- no se te cobra ahora, arrancas un mes gratis del plan{' '}
              <b>{planSeleccionado.nombre}</b>.
            </p>

            <div
              className={`regw-plan${metodoPago === 'tarjeta' ? ' is-selected' : ''}`}
              role="radio"
              aria-checked={metodoPago === 'tarjeta'}
              tabIndex={0}
              onClick={() => setMetodoPago('tarjeta')}
            >
              <div className="regw-plan-top">
                <span className="regw-plan-radio" aria-hidden="true"></span>
                <span className="regw-plan-name">Tarjeta de crédito o débito</span>
              </div>
              <p className="regw-hint" style={{ paddingLeft: 28 }}>
                Un mes gratis, luego RD${Number(planSeleccionado.precio).toLocaleString('es-DO')}/mes — vía Stripe
              </p>
            </div>

            <div
              className={`regw-plan${metodoPago === 'paypal' ? ' is-selected' : ''}`}
              role="radio"
              aria-checked={metodoPago === 'paypal'}
              tabIndex={0}
              onClick={() => setMetodoPago('paypal')}
            >
              <div className="regw-plan-top">
                <span className="regw-plan-radio" aria-hidden="true"></span>
                <span className="regw-plan-name">PayPal</span>
              </div>
              <p className="regw-hint" style={{ paddingLeft: 28 }}>
                Paga con tu cuenta de PayPal
              </p>
            </div>
          </>
        )}

        <div className="regw-actions">
          {fase !== 'empresa' && fase !== 'pago' && (
            <button type="button" className="regw-btn regw-btn--outline" onClick={() => setStepIndex((i) => i - 1)}>
              Atrás
            </button>
          )}
          {fase === 'pago' && (
            <button
              type="button"
              className="regw-btn regw-btn--outline"
              onClick={() => setStepIndex((i) => i - 1)}
              disabled={procesandoPago}
            >
              Atrás
            </button>
          )}

          {(fase === 'empresa' || fase === 'usuario') && (
            <button className="regw-btn regw-btn--primary" type="submit" disabled={submitting}>
              {fase === 'usuario' && omitirPasoPlan ? (submitting ? 'Creando cuenta…' : 'Continuar') : 'Siguiente'}
              {!(fase === 'usuario' && omitirPasoPlan) && (
                <svg viewBox="0 0 15 13" fill="none" aria-hidden="true">
                  <path stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.6" d="m10.083 11.417 4-5.334m0 0-4-5.333m4 5.333H.75" />
                </svg>
              )}
            </button>
          )}
          {fase === 'suscripcion' && (
            <button className="regw-btn regw-btn--primary" type="submit" disabled={submitting || suscripciones.length === 0}>
              {submitting ? 'Creando cuenta…' : 'Continuar'}
            </button>
          )}
          {fase === 'pago' && (
            <button
              type="button"
              className="regw-btn regw-btn--primary"
              disabled={procesandoPago}
              onClick={metodoPago === 'tarjeta' ? handleStripe : handlePayPal}
            >
              {procesandoPago
                ? 'Redirigiendo…'
                : metodoPago === 'tarjeta'
                  ? 'Empezar mi mes gratis con Stripe'
                  : 'Continuar con PayPal'}
            </button>
          )}
        </div>
      </form>

      {legalModal === 'terminos' && (
        <LegalModal
          title="Términos y Condiciones"
          subtitle="Términos y Condiciones de Uso"
          sections={TERMS_SECTIONS}
          onClose={() => setLegalModal(null)}
          onAccept={() => {
            setAcceptedTerms(true);
            setLegalModal(null);
          }}
        />
      )}
      {legalModal === 'privacidad' && (
        <LegalModal
          title="Política de Privacidad"
          subtitle="Política de Privacidad"
          sections={PRIVACY_SECTIONS}
          onClose={() => setLegalModal(null)}
        />
      )}
    </div>
  );
}
