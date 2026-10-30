import { useEffect, useId, useRef, useState } from 'react';

/**
 * Dropdown con el estilo del registro (el <select> nativo pinta la lista con los colores del sistema
 * operativo: letras blancas sobre fondo blanco en este panel oscuro). Se usa con teclado: flechas,
 * Enter, Escape y Tab.
 *
 * opciones: [{ value, label, descripcion? }]
 */
export default function SelectorOpciones({ opciones, value, onChange, placeholder = 'Elige uno…', ariaLabel }) {
  const [abierto, setAbierto] = useState(false);
  const [activo, setActivo] = useState(-1);
  const [haciaArriba, setHaciaArriba] = useState(false);
  const contenedor = useRef(null);
  const lista = useRef(null);
  const id = useId();
  const elegida = opciones.find((o) => o.value === value);

  useEffect(() => {
    if (!abierto) return undefined;
    const cerrarAfuera = (e) => {
      if (!contenedor.current?.contains(e.target)) setAbierto(false);
    };
    document.addEventListener('mousedown', cerrarAfuera);
    return () => document.removeEventListener('mousedown', cerrarAfuera);
  }, [abierto]);

  useEffect(() => {
    if (abierto && activo >= 0) lista.current?.children[activo]?.scrollIntoView({ block: 'nearest' });
  }, [abierto, activo]);

  const abrir = () => {
    // La tarjeta del registro recorta lo que se sale (overflow: hidden): si abajo no cabe la lista,
    // se abre hacia arriba.
    const trigger = contenedor.current?.getBoundingClientRect();
    const limite = contenedor.current?.closest('.regw-card')?.getBoundingClientRect() ?? { top: 0, bottom: window.innerHeight };
    if (trigger) {
      const abajo = Math.min(limite.bottom, window.innerHeight) - trigger.bottom;
      const arriba = trigger.top - Math.max(limite.top, 0);
      setHaciaArriba(abajo < 270 && arriba > abajo);
    }
    setActivo(Math.max(0, opciones.findIndex((o) => o.value === value)));
    setAbierto(true);
  };

  const elegir = (opcion) => {
    onChange(opcion.value);
    setAbierto(false);
  };

  const teclado = (e) => {
    if (!abierto && ['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
      e.preventDefault();
      abrir();
      return;
    }
    if (!abierto) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActivo((i) => Math.min(opciones.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActivo((i) => Math.max(0, i - 1)); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (opciones[activo]) elegir(opciones[activo]); }
    else if (e.key === 'Escape' || e.key === 'Tab') setAbierto(false);
  };

  return (
    <div className={`regw-select${abierto ? ' is-open' : ''}${haciaArriba ? ' is-up' : ''}`} ref={contenedor}>
      <button
        type="button"
        className="regw-select-trigger"
        aria-haspopup="listbox"
        aria-expanded={abierto}
        aria-controls={`${id}-lista`}
        aria-label={ariaLabel}
        onClick={() => (abierto ? setAbierto(false) : abrir())}
        onKeyDown={teclado}
      >
        <span className={elegida ? '' : 'regw-select-placeholder'}>{elegida?.label ?? placeholder}</span>
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m4 6 4 4 4-4" />
        </svg>
      </button>

      {abierto && (
        <ul className="regw-select-list" role="listbox" id={`${id}-lista`} ref={lista} aria-label={ariaLabel}>
          {opciones.map((o, i) => (
            <li
              key={o.value}
              role="option"
              aria-selected={o.value === value}
              className={`regw-select-option${i === activo ? ' is-active' : ''}${o.value === value ? ' is-selected' : ''}`}
              onMouseEnter={() => setActivo(i)}
              onMouseDown={(e) => { e.preventDefault(); elegir(o); }}
            >
              <span className="regw-select-label">{o.label}</span>
              {o.descripcion && <span className="regw-select-desc">{o.descripcion}</span>}
              {o.value === value && (
                <svg className="regw-select-check" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m3.5 8.5 3 3 6-7" />
                </svg>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
