import React, { useEffect, useRef } from 'react';
import { useBooleanProperty } from '../utils/use-boolean-prop.js';

export interface TyIconProps extends React.HTMLAttributes<HTMLElement> {
  /** Icon name from the icon registry (e.g., 'home', 'star', 'settings') */
  name: string;

  /** Icon size - relative (em-based) or absolute (pixel-based) */
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '12' | '14' | '16' | '18' | '20' | '24' | '32' | '48';

  /** Enable spinning animation */
  spin?: boolean;

  /** Enable pulse animation */
  pulse?: boolean;

  /** Animation tempo/speed */
  tempo?: 'slow' | 'fast';

  /** Mirror the glyph in a right-to-left context (arrows, send, log-out) */
  flipRtl?: boolean;

  /** Additional CSS classes */
  className?: string;
}

export const TyIcon = React.forwardRef<HTMLElement, TyIconProps>(
  ({ name, size, spin, pulse, tempo, flipRtl, className, ...props }, ref) => {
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

    const isSpin = useBooleanProperty(elementRef, 'spin', spin);
    const isPulse = useBooleanProperty(elementRef, 'pulse', pulse);
    const isFlipRtl = useBooleanProperty(elementRef, 'flipRtl', flipRtl);

    const webComponentProps: Record<string, any> = {
      ...props,
      name,
      ref: elementRef,
    };

    if (size) {
      webComponentProps.size = size;
    }

    if (isSpin) webComponentProps.spin = '';
    if (isPulse) webComponentProps.pulse = '';
    if (isFlipRtl) webComponentProps['flip-rtl'] = '';

    if (tempo) {
      webComponentProps.tempo = tempo;
    }

    if (className) {
      webComponentProps.class = className;  // HTML attribute is 'class', not 'className'
    }

    return React.createElement('ty-icon', webComponentProps);
  }
);

TyIcon.displayName = 'TyIcon';
