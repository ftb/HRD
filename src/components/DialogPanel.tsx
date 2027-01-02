"use client";

import { useRef, type HTMLAttributes, type ReactNode } from "react";
import { useDialogFocus } from "@/components/useDialogFocus";

interface DialogPanelProps extends Omit<HTMLAttributes<HTMLDivElement>, "role" | "aria-modal" | "aria-labelledby"> {
  /** Called on Escape; the same function the close button calls. */
  onClose: () => void;
  /** The `id` of the heading that names the dialog. */
  labelledBy: string;
  children: ReactNode;
}

/**
 * The panel of a modal dialog (the white box over the dark backdrop). It is announced as a dialog with the heading
 * as its name, takes the focus when it opens, keeps Tab inside, closes on Escape and gives the focus back to the
 * button that opened it. Mount it only while the dialog is open.
 */
export function DialogPanel({ onClose, labelledBy, children, ...rest }: DialogPanelProps) {
  const ref = useRef<HTMLDivElement>(null);
  useDialogFocus(ref, onClose);
  return (
    <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={labelledBy} {...rest}>
      {children}
    </div>
  );
}
