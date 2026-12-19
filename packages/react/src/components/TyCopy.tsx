import React, { useEffect, useRef } from 'react';
import { hostProps } from '../utils/host-props.js';
import { textAttrs } from '../utils/text-attrs.js';
import { useBooleanProperty } from '../utils/use-boolean-prop.js';

type BuiltinFlavor = 'primary' | 'success' | 'danger' | 'warning' | 'neutral';
type ShadedFlavor = BuiltinFlavor | `${BuiltinFlavor}+` | `${BuiltinFlavor}-`;

export interface TyCopyProps extends Omit<React.HTMLAttributes<HTMLElement>, 'onChange'> {
  /** Text to copy */
  value?: string;
  
  /** Field label */
  label?: string;
  
  /** Component size */
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  
  /** Semantic styling variant */
  flavor?: ShadedFlavor | (string & {});
  
  /** Display format */
  format?: 'text' | 'code';
  
  /** Wrap and show the full value instead of one ellipsized line */
  multiline?: boolean;

  /** Scroll long content sideways instead of clipping with an ellipsis */
  horizontalScroll?: boolean;
  
  /** Disable the field */
  disabled?: boolean;
  
  /** Required field */
  required?: boolean;

  /** Fired after the value is copied to the clipboard */
  onCopySuccess?: (event: CustomEvent) => void;

  /** Fired when copying to the clipboard fails */
  onCopyError?: (event: CustomEvent) => void;
  /** Built-in text, default "Copy to clipboard" */
  copyLabel?: string;
  /** Built-in text, default "Copied!" */
  copiedLabel?: string;
  /** Built-in text, default "Copy failed" */
  copyFailedLabel?: string;
}

export const TyCopy = React.forwardRef<HTMLElement, TyCopyProps>(
  ({ 
    value,
    label,
    size,
    flavor,
    format,
    multiline,
    horizontalScroll,
    disabled,
    required,
    onCopySuccess,
    onCopyError,
    copyLabel, copiedLabel, copyFailedLabel, ...props
  }, ref) => {
    const elementRef = useRef<HTMLElement>(null);

    useEffect(() => {
      if (ref && elementRef.current) {
        if (typeof ref === 'function') {
          ref(elementRef.current);
        } else {
          ref.current = elementRef.current;
        }
      }
    }, [ref]);

    useEffect(() => {
      const el = elementRef.current;
      if (!el) return;
      const bound: Array<[string, EventListener]> = [];
      if (onCopySuccess) {
        const h = (e: Event) => onCopySuccess(e as CustomEvent);
        el.addEventListener('copy-success', h); bound.push(['copy-success', h]);
      }
      if (onCopyError) {
        const h = (e: Event) => onCopyError(e as CustomEvent);
        el.addEventListener('copy-error', h); bound.push(['copy-error', h]);
      }
      return () => bound.forEach(([n, h]) => el.removeEventListener(n, h));
    }, [onCopySuccess, onCopyError]);

    const isMultiline = useBooleanProperty(elementRef, 'multiline', multiline);
    const isHorizontalScroll = useBooleanProperty(elementRef, 'horizontalScroll', horizontalScroll);
    const isDisabled = useBooleanProperty(elementRef, 'disabled', disabled);
    const isRequired = useBooleanProperty(elementRef, 'required', required);

    const webComponentProps: Record<string, any> = {
      ...hostProps(props),
      ...textAttrs({ copyLabel, copiedLabel, copyFailedLabel }),
      ref: elementRef,
    };

    if (value) webComponentProps.value = value;
    if (label) webComponentProps.label = label;
    if (size) webComponentProps.size = size;
    if (flavor) webComponentProps.flavor = flavor;
    if (format) webComponentProps.format = format;

    if (isMultiline) webComponentProps.multiline = '';
    if (isHorizontalScroll) webComponentProps['horizontal-scroll'] = '';
    if (isDisabled) webComponentProps.disabled = '';
    if (isRequired) webComponentProps.required = '';

    return React.createElement('ty-copy', webComponentProps);
  }
);

TyCopy.displayName = 'TyCopy';
