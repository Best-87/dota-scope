import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { GHOST_CLICK_SHIELD_MS } from '../../utils/ghostClickGuard';
import { computeSelectPanelPosition, type SelectPanelPosition } from '../../utils/selectPosition';

export interface CustomSelectOption<T extends string | number> {
  value: T;
  label: string;
  disabled?: boolean;
}

interface Props<T extends string | number> {
  value: T;
  options: CustomSelectOption<T>[];
  onChange: (value: T) => void;
  className?: string;
  ariaLabel?: string;
  title?: string;
}

/** DotaScope-styled replacement for native <select> (no Android/iOS native sheet). */
export function CustomSelect<T extends string | number>({ value, options, onChange, className = '', ariaLabel, title }: Props<T>) {
  const [open, setOpen] = useState(false);
  const [shield, setShield] = useState(false);
  const shieldTimer = useRef<number | null>(null);
  const [pos, setPos] = useState<SelectPanelPosition>({ left: 0, top: 0, width: 200 });
  const btnRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const id = useId();
  const selected = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => () => { if (shieldTimer.current) window.clearTimeout(shieldTimer.current); }, []);

  const anchor = () => {
    if (!btnRef.current) return;
    const r = btnRef.current.getBoundingClientRect();
    setPos(computeSelectPanelPosition(
      { left: r.left, top: r.top, bottom: r.bottom, width: r.width },
      { width: window.innerWidth, height: window.innerHeight },
      options.length,
    ));
  };

  const toggle = () => {
    if (!open) anchor();
    setOpen((v) => !v);
  };

  // Re-ancla tras el primer pintado del panel: si el layout se movió
  // entre el tap y el render (arte del banner cargando, animación de
  // página), el panel queda pegado a su botón y no flotando debajo.
  useLayoutEffect(() => {
    if (open) anchor();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: PointerEvent) => {
      if (!btnRef.current?.contains(e.target as Node) && !panelRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); btnRef.current?.focus(); } };
    const onScroll = () => setOpen(false);
    document.addEventListener('pointerdown', onDoc);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onScroll);
    // Panel is position:fixed at open-time coordinates: any scroll would
    // leave it floating over unrelated cards, so close instead.
    window.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => { document.removeEventListener('pointerdown', onDoc); document.removeEventListener('keydown', onKey); window.removeEventListener('resize', onScroll); window.removeEventListener('scroll', onScroll, { capture: true }); };
  }, [open]);

  const onButtonKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const i = options.findIndex((o) => o.value === value);
      const next = options[(i + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length];
      if (next) onChange(next.value);
    }
  };

  return (
    <>
      <button
        ref={btnRef} type="button" title={title} aria-label={ariaLabel}
        aria-haspopup="listbox" aria-expanded={open} aria-controls={id}
        onClick={(e) => { e.stopPropagation(); toggle(); }} onKeyDown={onButtonKey}
        className={`inline-flex items-center justify-between gap-2 text-left cursor-pointer ${className}`}
      >
        <span className="truncate">{selected?.label}</span>
        <ChevronDown className={`w-4 h-4 shrink-0 text-[#D6AD55] transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && createPortal(
        <div
          ref={panelRef} id={id} role="listbox" aria-label={ariaLabel}
          className="fixed z-[90] max-h-[320px] overflow-y-auto rounded-xl border border-[#D6AD55]/40 bg-[#14100B] shadow-[0_18px_40px_-12px_rgba(0,0,0,0.9)] p-1.5"
          style={{ left: pos.left, top: pos.top, bottom: pos.bottom, width: pos.width }}
        >
          {options.map((o) => {
            const active = o.value === value;
            return (
              <button
                key={String(o.value)} type="button" role="option" aria-selected={active} disabled={o.disabled}
                onClick={(e) => {
                  // El panel es fixed sobre contenido clicable (p. ej. las
                  // tarjetas de Picks que navegan a Draft). Al desmontarse
                  // en el tap, el WebView puede despachar un click
                  // sintético al elemento de debajo: escudo breve que lo
                  // absorbe para que elegir una opción nunca active lo
                  // que había detrás del panel.
                  e.preventDefault();
                  e.stopPropagation();
                  onChange(o.value);
                  setOpen(false);
                  setShield(true);
                  if (shieldTimer.current) window.clearTimeout(shieldTimer.current);
                  shieldTimer.current = window.setTimeout(() => setShield(false), GHOST_CLICK_SHIELD_MS);
                  btnRef.current?.focus();
                }}
                className={`w-full flex items-center justify-between gap-2 px-3 min-h-[42px] rounded-lg text-[13px] text-left transition ${o.disabled ? 'text-[#EDE6D6]/35 cursor-not-allowed' : active ? 'bg-[#D6AD55]/15 text-[#ECCA7D] font-semibold' : 'text-[#EDE6D6] hover:bg-white/5'}`}
              >
                <span className="truncate">{o.label}</span>
                {active && <Check className="w-4 h-4 shrink-0 text-[#D6AD55]" />}
              </button>
            );
          })}
        </div>,
        document.body,
      )}
      {shield && createPortal(
        <div
          aria-hidden="true"
          className="fixed inset-0 z-[95]"
          onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); }}
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}
        />,
        document.body,
      )}
    </>
  );
}
/** Mobile-only tab selector: full-width button with current tab + chevron,
 *  opening the same semi-transparent dark/gold dropdown as Mis Héroes.
 *  Desktop keeps its tab row (hidden below lg there, this hidden at lg+). */
export function MobileTabSelect<T extends string | number>({ value, options, onChange, ariaLabel }: Props<T>) {
  return (
    <CustomSelect
      value={value}
      options={options}
      onChange={onChange}
      ariaLabel={ariaLabel}
      className="lg:hidden w-full min-h-[48px] px-4 py-3 rounded-xl border border-[#D6AD55]/35 bg-[#14100B] text-sm font-semibold text-[#EDE6D6] shadow-sm"
    />
  );
}

export default CustomSelect;
