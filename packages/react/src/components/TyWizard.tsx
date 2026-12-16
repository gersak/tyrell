import React, { useEffect, useRef } from 'react';
import { hostProps } from '../utils/host-props.js';

export interface TyWizardProps extends Omit<React.HTMLAttributes<HTMLElement>, 'onChange'> {
  /** Wizard width (px or %) */
  width?: string;

  /** Panel height, header excluded. Unset: panels size to the tallest step. */
  height?: string;

  /** ID of currently active step */
  active?: string;

  /** Comma-separated IDs of completed steps */
  completed?: string;

  /** Step indicator layout */
  orientation?: 'horizontal' | 'vertical';

  /** Step change (`ty-wizard-step-change`), named like TyTabs' and TySortable's onChange */
  onChange?: (event: CustomEvent<WizardStepChangeDetail>) => void;

  /** @deprecated Use `onChange`. Works until 2.0. */
  onStepChange?: (event: CustomEvent<WizardStepChangeDetail>) => void;

  /** Wizard content (TyStep components) */
  children?: React.ReactNode;
}

export interface WizardStepChangeDetail {
  activeId: string;
  activeIndex: number;
  previousId: string | null;
  previousIndex: number | null;
  direction: 'forward' | 'backward' | 'none';
}

export const TyWizard = React.forwardRef<HTMLElement, TyWizardProps>(
  ({
    children,
    width,
    height,
    active,
    completed,
    orientation,
    onChange,
    onStepChange,
    ...props
  }, ref) => {
    const elementRef = useRef<HTMLElement>(null);

    useEffect(() => {
      const element = elementRef.current;
      if (!element) return;

      const handleStepChange = (event: Event) => {
        onChange?.(event as CustomEvent<WizardStepChangeDetail>);
        onStepChange?.(event as CustomEvent<WizardStepChangeDetail>);
      };

      element.addEventListener('ty-wizard-step-change', handleStepChange);

      return () => {
        element.removeEventListener('ty-wizard-step-change', handleStepChange);
      };
    }, [onChange, onStepChange]);

    useEffect(() => {
      if (ref && elementRef.current) {
        if (typeof ref === 'function') {
          ref(elementRef.current);
        } else {
          ref.current = elementRef.current;
        }
      }
    }, [ref]);

    const webComponentProps: Record<string, any> = {
      ...hostProps(props),
      ref: elementRef,
    };

    if (width) webComponentProps.width = width;
    if (height) webComponentProps.height = height;
    if (active) webComponentProps.active = active;
    if (completed) webComponentProps.completed = completed;
    if (orientation) webComponentProps.orientation = orientation;

    return React.createElement(
      'ty-wizard',
      webComponentProps,
      children
    );
  }
);

TyWizard.displayName = 'TyWizard';
