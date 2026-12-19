import React, { useEffect, useRef, useCallback } from 'react';
import { hostProps } from '../utils/host-props.js';
import { textAttrs } from '../utils/text-attrs.js';
import { useBooleanProperty } from '../utils/use-boolean-prop.js';

type BuiltinFlavor = 'primary' | 'success' | 'danger' | 'warning' | 'neutral';
type ShadedFlavor = BuiltinFlavor | `${BuiltinFlavor}+` | `${BuiltinFlavor}-`;

// CSS custom properties that cascade into the shadow DOM for full color control
export interface TyTagCSSProperties extends React.CSSProperties {
  '--ty-tag-bg'?: string;
  '--ty-tag-color'?: string;
  '--ty-tag-border-color'?: string;
}

export interface TyTagProps extends Omit<React.HTMLAttributes<HTMLElement>, 'style' | 'onClick'> {
  flavor?: ShadedFlavor | (string & {});
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  /** Square corners instead of fully rounded */
  noPill?: boolean;
  clickable?: boolean;
  dismissible?: boolean;
  disabled?: boolean;
  value?: string;
  style?: TyTagCSSProperties;
  // click is a composed CustomEvent from the web component — React's onClick picks it up
  onClick?: (event: CustomEvent) => void;
  /** The tag's × was pressed (`dismiss`) */
  onDismiss?: (event: CustomEvent) => void;
  /** @deprecated Use `onDismiss`. Works until 2.0. */
  onTagDismiss?: (event: CustomEvent) => void;
  children?: React.ReactNode;
  /** Built-in text, default "Remove tag" */
  removeLabel?: string;
}

export const TyTag = React.forwardRef<HTMLElement, TyTagProps>(
  ({ children, onClick, onDismiss, onTagDismiss, noPill, clickable, dismissible, disabled, removeLabel, ...props }, ref) => {
    const elementRef = useRef<HTMLElement>(null);

    const handleDismiss = useCallback((event: CustomEvent) => {
      onDismiss?.(event);
      onTagDismiss?.(event);
    }, [onDismiss, onTagDismiss]);

    // dismiss is a custom event — React doesn't know about it, so we need a manual listener
    useEffect(() => {
      const element = elementRef.current;
      if (!element || !(onDismiss || onTagDismiss)) return;

      element.addEventListener('dismiss', handleDismiss as EventListener);
      return () => {
        element.removeEventListener('dismiss', handleDismiss as EventListener);
      };
    }, [handleDismiss, onDismiss, onTagDismiss]);

    useEffect(() => {
      if (ref && elementRef.current) {
        if (typeof ref === 'function') {
          ref(elementRef.current);
        } else {
          ref.current = elementRef.current;
        }
      }
    }, [ref]);

    const isNoPill = useBooleanProperty(elementRef, 'noPill', noPill);
    const isClickable = useBooleanProperty(elementRef, 'clickable', clickable);
    const isDismissible = useBooleanProperty(elementRef, 'dismissible', dismissible);
    const isDisabled = useBooleanProperty(elementRef, 'disabled', disabled);

    return React.createElement(
      'ty-tag',
      {
        ...hostProps(props),
        ...textAttrs({ removeLabel }),
        // click is dispatched as composed CustomEvent by the web component — React's
        // synthetic onClick already catches it, so we just pass it through as onClick
        ...(onClick && { onClick }),
        ...(isNoPill && { 'no-pill': "" }),
        ...(isClickable && { clickable: "" }),
        ...(isDismissible && { dismissible: "" }),
        ...(isDisabled && { disabled: "" }),
        ref: elementRef,
      },
      children
    );
  }
);

TyTag.displayName = 'TyTag';