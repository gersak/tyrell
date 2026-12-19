import React, { useEffect, useRef, useCallback } from 'react';
import { hostProps } from '../utils/host-props.js';
import { textAttrs } from '../utils/text-attrs.js';
import { needsPropertyBridge } from '../utils/react-version.js';
import { useBooleanProperty } from '../utils/use-boolean-prop.js';

type BuiltinFlavor = 'primary' | 'success' | 'danger' | 'warning' | 'neutral';
type ShadedFlavor = BuiltinFlavor | `${BuiltinFlavor}+` | `${BuiltinFlavor}-`;

export interface TyCalendarChangeEventDetail {
  /** Selected month (1-12) */
  month: number;
  /** Selected year (4-digit) */
  year: number;
  /** Selected day (1-31) */
  day: number;
  /** Action that triggered the change: "select" */
  action: 'select';
  /** Source of the change: "day-click" */
  source: 'day-click';
  /** Complete day context from the calendar month */
  dayContext: any;
}

export interface TyCalendarNavigateEventDetail {
  /** Navigation target month (1-12) */
  month: number;
  /** Navigation target year (4-digit) */
  year: number;
  /** Action that triggered the navigation: "navigate" */
  action: 'navigate';
  /** Source of the change: "navigation" */
  source: 'navigation';
}

export interface TyCalendarProps extends Omit<React.HTMLAttributes<HTMLElement>, 'onChange'> {
  /** Selected year (4-digit) */
  year?: number | string;
  
  /** Selected month (1-12) */
  month?: number | string;
  
  /** Selected day (1-31) */
  day?: number | string;
  
  /** Hide the month/year navigation bar. Shown by default — this is the
   *  opt-out, for when you drive the displayed month yourself. */
  hideNavigation?: boolean;
  
  /** Stateless mode - no internal state management */
  stateless?: boolean;
  
  /** Calendar size */
  size?: 'sm' | 'md' | 'lg';

  /** Visual flavor for the selected/today day cells (nav stays neutral chrome) */
  flavor?: ShadedFlavor | (string & {});

  /** Locale for date formatting */
  locale?: string;
  
  /** Calendar width */
  width?: string | number;
  
  /** Earliest selectable date ("YYYY-MM-DD", or an ISO instant: its local day) — earlier days disabled, navigation clamped */
  min?: string;

  /** Latest selectable date ("YYYY-MM-DD", or an ISO instant: its local day) — later days disabled, navigation clamped */
  max?: string;

  /** Minimum calendar width */
  minWidth?: string | number;
  
  /** Maximum calendar width */
  maxWidth?: string | number;
  
  /** Form field name for form submission */
  name?: string;

  /** A day must be picked before the form submits */
  required?: boolean;
  
  /** The selected day. Reads what TyDatePicker reads: "YYYY-MM-DD", "YYYY-MM-DDTHH:mm[:ss]" (that day), an ISO instant with Z/offset, epoch milliseconds or a Date (its local day); the element's value and form value stay "YYYY-MM-DD". */
  value?: string | number | Date;
  
  /** Function to render custom day content */
  dayContentFn?: (dayContext: any) => HTMLElement | string;
  
  /** Function to determine day CSS classes */
  dayClassesFn?: (dayContext: any) => string[];
  
  /** Custom CSS injection for render functions */
  customCSS?: string;
  
  /** Callback when a date is selected */
  onChange?: (event: CustomEvent<TyCalendarChangeEventDetail>) => void;
  
  /** Callback when navigation changes month/year */
  onNavigate?: (event: CustomEvent<TyCalendarNavigateEventDetail>) => void;

  /** Callback when a day cell is clicked (fires alongside change) */
  onDayClick?: (event: CustomEvent) => void;
  /** Built-in text, default "Previous month" */
  prevMonthLabel?: string;
  /** Built-in text, default "Next month" */
  nextMonthLabel?: string;
  /** Built-in text, default "Previous year" */
  prevYearLabel?: string;
  /** Built-in text, default "Next year" */
  nextYearLabel?: string;
  /** Built-in text, default "Choose month and year" */
  monthsViewLabel?: string;
  /** Built-in text, default "Back to days" */
  daysViewLabel?: string;
}

export const TyCalendar = React.forwardRef<HTMLElement, TyCalendarProps>(
  ({ 
    year,
    month,
    day,
    hideNavigation,
    stateless,
    size,
    flavor,
    locale,
    width,
    min,
    max,
    minWidth,
    maxWidth,
    name,
    required,
    value,
    dayContentFn,
    dayClassesFn,
    customCSS,
    onChange,
    onNavigate,
    onDayClick,
    prevMonthLabel, nextMonthLabel, prevYearLabel, nextYearLabel, monthsViewLabel, daysViewLabel, ...props 
  }, ref) => {
    const elementRef = useRef<HTMLElement>(null);
    // Epoch milliseconds and a Date go to the element as an ISO instant:
    // React 18 writes the attribute, where a digit string is no date.
    const elementValue = typeof value === 'number' || value instanceof Date
      ? (Number.isFinite(new Date(value).getTime()) ? new Date(value).toISOString() : '')
      : value;

    useEffect(() => {
      if (ref && elementRef.current) {
        if (typeof ref === 'function') {
          ref(elementRef.current);
        } else {
          ref.current = elementRef.current;
        }
      }
    }, [ref]);

    const handleChange = useCallback((event: Event) => {
      const customEvent = event as CustomEvent<TyCalendarChangeEventDetail>;
      if (onChange) {
        onChange(customEvent);
      }
    }, [onChange]);

    const handleNavigate = useCallback((event: Event) => {
      const customEvent = event as CustomEvent<TyCalendarNavigateEventDetail>;
      if (onNavigate) {
        onNavigate(customEvent);
      }
    }, [onNavigate]);

    const handleDayClick = useCallback((event: Event) => {
      if (onDayClick) onDayClick(event as CustomEvent);
    }, [onDayClick]);

    useEffect(() => {
      const element = elementRef.current;
      if (!element) return;

      const listeners: Array<[string, EventListener]> = [];

      if (onChange) {
        element.addEventListener('change', handleChange);
        listeners.push(['change', handleChange]);
      }
      
      if (onNavigate) {
        element.addEventListener('navigate', handleNavigate);
        listeners.push(['navigate', handleNavigate]);
      }

      if (onDayClick) {
        element.addEventListener('day-click', handleDayClick);
        listeners.push(['day-click', handleDayClick]);
      }

      return () => {
        listeners.forEach(([eventName, handler]) => {
          element.removeEventListener(eventName, handler);
        });
      };
    }, [handleChange, handleNavigate, handleDayClick, onChange, onNavigate, onDayClick]);

    // Set function/object properties directly on the element. Required on
    // React 18, which can't bridge non-string props onto custom elements.
    // React 19+ handles function/object prop-to-property bridging natively.
    useEffect(() => {
      if (!needsPropertyBridge) return;
      const element = elementRef.current;
      if (!element) return;

      // Day content function property (preferred over attribute)
      if (dayContentFn) {
        (element as any).dayContentFn = dayContentFn;
      } else {
        (element as any).dayContentFn = null;
      }

      // Day classes function property (preferred over attribute)
      if (dayClassesFn) {
        (element as any).dayClassesFn = dayClassesFn;
      } else {
        (element as any).dayClassesFn = null;
      }

      if (customCSS) {
        (element as any).customCSS = customCSS;
      } else {
        (element as any).customCSS = null;
      }
    }, [dayContentFn, dayClassesFn, customCSS]);

    const webComponentProps: Record<string, any> = {
      ...hostProps(props),
      ...textAttrs({ prevMonthLabel, nextMonthLabel, prevYearLabel, nextYearLabel, monthsViewLabel, daysViewLabel }),
      ref: elementRef,
    };

    if (year !== undefined) {
      webComponentProps.year = year.toString();
    }

    if (month !== undefined) {
      webComponentProps.month = month.toString();
    }

    if (day !== undefined) {
      webComponentProps.day = day.toString();
    }

    const isHideNavigation = useBooleanProperty(elementRef, 'hideNavigation', hideNavigation);
    const isStateless = useBooleanProperty(elementRef, 'stateless', stateless);
    const isRequired = useBooleanProperty(elementRef, 'required', required);

    if (isHideNavigation) webComponentProps['hide-navigation'] = '';
    if (isStateless) webComponentProps.stateless = '';
    // true, not '': React 19 assigns the element's boolean `required` property
    if (isRequired) webComponentProps.required = true;

    if (size) {
      webComponentProps.size = size;
    }

    if (flavor) {
      webComponentProps.flavor = flavor;
    }

    if (locale) {
      webComponentProps.locale = locale;
    }

    if (width !== undefined) {
      webComponentProps.width = width.toString();
    }

    if (min) {
      webComponentProps.min = min;
    }

    if (max) {
      webComponentProps.max = max;
    }

    if (minWidth !== undefined) {
      webComponentProps['min-width'] = minWidth.toString();
    }

    if (maxWidth !== undefined) {
      webComponentProps['max-width'] = maxWidth.toString();
    }

    if (name) {
      webComponentProps.name = name;
    }

    if (elementValue) {
      webComponentProps.value = elementValue;
    }

    return React.createElement('ty-calendar', webComponentProps);
  }
);

TyCalendar.displayName = 'TyCalendar';