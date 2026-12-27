import { useId, useLayoutEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";

// Keep in step with the .disclosure-arrow transition in styles.css.
const duration = 260;
const easing = "cubic-bezier(.33, 0, .2, 1)";

// Points right when closed. CSS turns it down inside a button with aria-expanded="true".
export function DisclosureArrow({ size = 16 }) {
  return <ChevronRight className="disclosure-arrow" size={size} aria-hidden="true" />;
}

// Slides its content open and shut. Closed content is removed once the slide ends.
// Put padding and margins on the children: on this element they would stop it from closing fully.
export function Collapse({ as: Element = "div", open, className = "", children, ...props }) {
  const panel = useRef(null);
  const wasOpen = useRef(open);
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);

  useLayoutEffect(() => {
    if (wasOpen.current === open) return;
    wasOpen.current = open;
    const element = panel.current;
    const height = () => element.getBoundingClientRect().height;

    // A click during a slide turns it around from where it is.
    const [interrupted] = element.getAnimations();
    const from = interrupted
      ? { height: `${height()}px`, opacity: getComputedStyle(element).opacity }
      : { height: `${open ? 0 : height()}px`, opacity: open ? 0 : 1 };
    interrupted?.cancel();
    const to = { height: `${open ? height() : 0}px`, opacity: open ? 1 : 0 };

    element.style.overflow = "clip";
    const animation = element.animate([from, to], {
      duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : duration,
      easing,
      fill: "forwards",
    });
    animation.onfinish = () => {
      if (!open) {
        setMounted(false);
        return;
      }
      animation.cancel();
      element.style.overflow = "";
    };
  }, [open]);

  if (!mounted) return null;
  return <Element {...props} ref={panel} className={`collapse ${className}`} inert={!open}>{children}</Element>;
}

export function Disclosure({ label, open, onToggle, className, children }) {
  const id = useId();
  return (
    <div className={className}>
      <button type="button" className="disclosure-toggle" aria-expanded={open} aria-controls={open ? id : undefined}
        onClick={() => onToggle(!open)}>
        <DisclosureArrow /> {label}
      </button>
      <Collapse id={id} open={open}>{children}</Collapse>
    </div>
  );
}

// Repeated clicks on an expandable row should not flash a text selection.
// Its open details and its dialogs keep normal double-click selection.
export function preventRepeatClickSelection(event) {
  if (event.detail > 1 && !event.target.closest("dialog, .collapse")) event.preventDefault();
}
