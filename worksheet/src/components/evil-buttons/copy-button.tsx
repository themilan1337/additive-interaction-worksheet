"use client";
// Copy Button from Evil Buttons, https://www.evilbuttons.com/docs/copy-button
// Apache License 2.0, see ../../../licenses/evil-buttons-LICENSE.txt.
// Modified: theme colours replace the fixed dark gradient; no border, a tonal fill and a focus outline;
// Hugeicons instead of the inline SVG icons. See ../../../THIRD_PARTY.md.

import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { cn } from "@/lib/utils";
import { Icon } from "@/components/kit/icon";

export interface CopyButtonProps extends Omit<
  React.ButtonHTMLAttributes<HTMLButtonElement>,
  | "value"
  | "onCopy"
  | "onDrag"
  | "onDragStart"
  | "onDragEnd"
  | "onAnimationStart"
> {
  /** Text written to the clipboard. */
  value: string;
  /** Milliseconds before the button returns to its idle state. */
  timeout?: number;
  /** Label shown before copying. */
  copyLabel?: React.ReactNode;
  /** Label shown after a successful copy. */
  copiedLabel?: React.ReactNode;
  /** Label shown when the clipboard write fails. */
  errorLabel?: React.ReactNode;
  /** Show the copied text in a small chip above the button after copying. */
  showValue?: boolean;
  /** Fired with the copied text after a successful write. */
  onCopy?: (value: string) => void;
}

type CopyState = "idle" | "copied" | "error";

const SWAP = { type: "spring", stiffness: 420, damping: 30 } as const;

/** Clipboard API first, then the legacy selection fallback for insecure pages. */
async function writeClipboard(text: string) {
  if (navigator.clipboard?.writeText && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  const ok = document.execCommand("copy");
  textarea.remove();
  if (!ok) throw new Error("Copy command was rejected");
}

const ICON_NAMES = { idle: "copy", copied: "check", error: "close" } as const;

const STATES: CopyState[] = ["idle", "copied", "error"];

export const CopyButton = React.forwardRef<HTMLButtonElement, CopyButtonProps>(
  (
    {
      value,
      timeout = 1500,
      copyLabel = "Copy",
      copiedLabel = "Copied",
      errorLabel = "Failed",
      showValue = true,
      onCopy,
      className,
      onClick,
      type = "button",
      ...props
    },
    ref,
  ) => {
    const [state, setState] = React.useState<CopyState>("idle");
    const timeoutRef = React.useRef<number | undefined>(undefined);

    React.useEffect(() => () => window.clearTimeout(timeoutRef.current), []);

    const handleClick = async (event: React.MouseEvent<HTMLButtonElement>) => {
      onClick?.(event);
      if (event.defaultPrevented) return;

      try {
        await writeClipboard(value);
        setState("copied");
        onCopy?.(value);
      } catch {
        setState("error");
      }

      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = window.setTimeout(() => setState("idle"), timeout);
    };

    const labels: Record<CopyState, React.ReactNode> = {
      idle: copyLabel,
      copied: copiedLabel,
      error: errorLabel,
    };

    return (
      <button
        ref={ref}
        type={type}
        onClick={handleClick}
        data-state={state}
        className={cn(
          "relative inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] px-4 text-sm font-medium outline-none select-none",
          // Changed: theme colours instead of the fixed dark gradient, so it fits light and dark pages.
          "bg-muted text-foreground transition-[scale,background-color] duration-200 hover:bg-accent active:scale-[0.97] motion-reduce:active:scale-100",
          "focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50",
          "data-[state=error]:text-destructive",
          className,
        )}
        {...props}
      >
        <AnimatePresence>
          {showValue && state === "copied" ? (
            <motion.span
              aria-hidden
              className="pointer-events-none absolute bottom-full left-1/2 mb-2 max-w-56 -translate-x-1/2 truncate rounded-md bg-foreground px-2 py-1 font-mono text-[11px] leading-4 text-background"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -2 }}
              transition={{ duration: 0.15, ease: "easeOut" }}
            >
              {value}
            </motion.span>
          ) : null}
        </AnimatePresence>

        {/* All icons stay mounted and crossfade in place, so nothing reflows. */}
        <span aria-hidden className="grid size-4 shrink-0">
          {STATES.map((key) => (
            <motion.span
              key={key}
              className="col-start-1 row-start-1 size-4"
              initial={false}
              animate={
                state === key
                  ? { opacity: 1, scale: 1 }
                  : { opacity: 0, scale: 0.5 }
              }
              transition={SWAP}
            >
              <Icon name={ICON_NAMES[key]} className="size-4" />
            </motion.span>
          ))}
        </span>

        {/* Every label is stacked in one cell; the widest sets the width. */}
        <span className="grid">
          {STATES.map((key) => (
            <motion.span
              key={key}
              aria-hidden={state !== key}
              className="col-start-1 row-start-1 whitespace-nowrap"
              initial={false}
              animate={
                state === key ? { opacity: 1, y: 0 } : { opacity: 0, y: 6 }
              }
              transition={{ duration: 0.15, ease: "easeOut" }}
            >
              {labels[key]}
            </motion.span>
          ))}
        </span>

        <span role="status" className="sr-only">
          {state === "copied"
            ? "Copied to clipboard"
            : state === "error"
              ? "Copy failed"
              : ""}
        </span>
      </button>
    );
  },
);

CopyButton.displayName = "CopyButton";
