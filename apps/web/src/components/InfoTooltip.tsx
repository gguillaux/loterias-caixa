import { HelpCircle } from 'lucide-react';
import { isValidElement, useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { GLOSSARY, type ConceptId } from '../i18n/glossary';
import { useI18n } from '../i18n/I18nContext';

interface InfoTipProps {
  concept?: ConceptId;
  title?: string;
  body?: string;
  example?: string;
  children?: ReactNode;
  className?: string;
  interactiveChild?: boolean;
}

interface TooltipCoords {
  top: number;
  left: number;
  placement: 'top' | 'bottom';
}

export function InfoTip({
  concept,
  title,
  body,
  example,
  children,
  className,
  interactiveChild,
}: InfoTipProps) {
  const { locale } = useI18n();
  const tooltipId = useId();
  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<TooltipCoords | null>(null);

  const entry = concept ? GLOSSARY[locale][concept] : undefined;
  const resolvedTitle = title ?? entry?.title ?? '';
  const resolvedIcon = entry?.icon;
  const resolvedBody = body ?? entry?.summary ?? '';
  const resolvedExample = example ?? entry?.example;
  const hasInteractiveChild =
    interactiveChild ?? (isValidElement(children) && children.type === 'button');

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const tooltipW = Math.min(310, window.innerWidth - 24);
    const centerX = rect.left + rect.width / 2;
    const left = Math.max(12, Math.min(window.innerWidth - tooltipW - 12, centerX - tooltipW / 2));
    const preferTop = rect.top > 180;
    setCoords({
      top: preferTop ? rect.top - 10 : rect.bottom + 10,
      left,
      placement: preferTop ? 'top' : 'bottom',
    });
  }, []);

  const show = () => {
    updatePosition();
    setOpen(true);
  };

  const hide = () => {
    setOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onScrollOrResize = () => updatePosition();
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [open, updatePosition]);

  return (
    <>
      <span
        ref={triggerRef}
        className={`tooltip-trigger ${className ?? ''}`}
        tabIndex={hasInteractiveChild ? undefined : 0}
        aria-describedby={open ? tooltipId : undefined}
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={show}
        onBlur={hide}
        onClick={(e) => {
          // Allow touch/click toggling on icon-only triggers without hijacking button parents
          if (!children) {
            e.stopPropagation();
            if (open) hide();
            else show();
          }
        }}
      >
        {children ?? <HelpCircle size={13} className="tooltip-icon" aria-hidden="true" />}
      </span>

      {open &&
        coords &&
        resolvedBody &&
        createPortal(
          <div
            id={tooltipId}
            role="tooltip"
            className={`tooltip-portal tooltip-${coords.placement}`}
            style={{ top: coords.top, left: coords.left }}
          >
            {resolvedTitle && (
              <div className="tooltip-title">
                {resolvedIcon ? `${resolvedIcon} ` : ''}
                {resolvedTitle}
              </div>
            )}
            <div className="tooltip-body">{resolvedBody}</div>
            {resolvedExample && <div className="tooltip-example">{resolvedExample}</div>}
          </div>,
          document.body,
        )}
    </>
  );
}

interface ConceptLabelProps {
  concept: ConceptId;
  label: ReactNode;
  className?: string;
}

export function ConceptLabel({ concept, label, className }: ConceptLabelProps) {
  return (
    <InfoTip concept={concept} className={`concept-label ${className ?? ''}`}>
      <span>{label}</span>
      <HelpCircle size={13} className="tooltip-icon" aria-hidden="true" />
    </InfoTip>
  );
}
