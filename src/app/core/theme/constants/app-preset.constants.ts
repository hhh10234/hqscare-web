import { definePreset } from '@primeuix/themes';
import Aura from '@primeuix/themes/aura';

/**
 * PrimeNG Theme Preset (Design Tokens).
 * Single source of truth for primitive, semantic, and component tokens.
 * Compliant with WCAG AA contrast standards for Light and Dark color schemes.
 */
export const AppPreset = definePreset(Aura, {
  semantic: {
    primary: {
      50: '{green.50}',
      100: '{green.100}',
      200: '{green.200}',
      300: '{green.300}',
      400: '{green.400}',
      500: '{green.500}',
      600: '{green.600}',
      700: '{green.700}',
      800: '{green.800}',
      900: '{green.900}',
      950: '{green.950}',
    },
    focusRing: {
      width: '2px',
      style: 'solid',
      color: '{primary.color}',
      offset: '2px',
    },
    disabledOpacity: '0.6',
    formField: {
      borderRadius: '6px',
      focusRing: {
        width: '0',
        style: 'none',
        color: 'transparent',
        offset: '0',
        shadow: '0 0 0 3px color-mix(in srgb, {primary.color}, transparent 75%)',
      },
    },
    colorScheme: {
      light: {
        surface: {
          0: '#ffffff',
          50: '{slate.50}',
          100: '{slate.100}',
          200: '{slate.200}',
          300: '{slate.300}',
          400: '{slate.400}',
          500: '{slate.500}',
          600: '{slate.600}',
          700: '{slate.700}',
          800: '{slate.800}',
          900: '{slate.900}',
          950: '{slate.950}',
        },
        primary: {
          color: '{primary.800}',
          contrastColor: '#ffffff',
          hoverColor: '{primary.900}',
          activeColor: '{primary.950}',
        },
        content: {
          background: '{surface.0}',
        },
        text: {
          color: '{surface.800}',
          mutedColor: '{surface.600}',
        },
        formField: {
          borderColor: '{surface.500}',
          hoverBorderColor: '{surface.600}',
          focusBorderColor: '{primary.color}',
          invalidBorderColor: '{red.600}',
          disabledBackground: '{surface.200}',
          disabledColor: '{surface.500}',
        },
        highlight: {
          background: '{primary.50}',
          color: '{primary.800}',
          focusBackground: '{primary.100}',
          focusColor: '{primary.800}',
        },
      },
      dark: {
        surface: {
          0: '#ffffff',
          50: '{slate.50}',
          100: '{slate.100}',
          200: '{slate.200}',
          300: '{slate.300}',
          400: '{slate.400}',
          500: '{slate.500}',
          600: '{slate.600}',
          700: '{slate.700}',
          800: '{slate.800}',
          900: '{slate.900}',
          950: '{slate.950}',
        },
        primary: {
          color: '{primary.400}',
          contrastColor: '{slate.950}',
          hoverColor: '{primary.300}',
          activeColor: '{primary.200}',
        },
        content: {
          background: '{surface.900}',
        },
        text: {
          color: '{surface.100}',
          mutedColor: '{surface.400}',
        },
        formField: {
          borderColor: '{surface.400}',
          hoverBorderColor: '{surface.300}',
          focusBorderColor: '{primary.color}',
          invalidBorderColor: '{red.400}',
          disabledBackground: '{surface.800}',
          disabledColor: '{surface.400}',
        },
        highlight: {
          background: 'color-mix(in srgb, {primary.400}, transparent 84%)',
          color: '{primary.400}',
          focusBackground: 'color-mix(in srgb, {primary.400}, transparent 76%)',
          focusColor: '{primary.400}',
        },
      },
    },
  },
  components: {
    dialog: {
      root: {
        borderRadius: '12px',
      },
    },
    card: {
      root: {
        borderRadius: '8px',
        shadow: 'none',
      },
    },
    button: {
      root: {
        borderRadius: '6px',
      },
      colorScheme: {
        light: {
          root: {
            danger: {
              background: '{red.700}',
              hoverBackground: '{red.800}',
              activeBackground: '{red.900}',
              borderColor: '{red.700}',
              hoverBorderColor: '{red.800}',
              activeBorderColor: '{red.900}',
              color: '#ffffff',
            },
          },
          outlined: {
            danger: {
              borderColor: '{red.600}',
              color: '{red.700}',
            },
          },
          text: {
            danger: {
              color: '{red.700}',
            },
          },
        },
        dark: {
          root: {
            danger: {
              background: '{red.600}',
              hoverBackground: '{red.700}',
              activeBackground: '{red.800}',
              borderColor: '{red.600}',
              hoverBorderColor: '{red.700}',
              activeBorderColor: '{red.800}',
              color: '#ffffff',
              hoverColor: '#ffffff',
              activeColor: '#ffffff',
            },
          },
          outlined: {
            danger: {
              borderColor: '{red.400}',
              color: '{red.400}',
            },
          },
          text: {
            danger: {
              color: '{red.400}',
            },
          },
        },
      },
    },
    datatable: {
      colorScheme: {
        light: {
          header: {
            background: '{surface.100}',
          },
          headerCell: {
            background: '{surface.100}',
          },
        },
        dark: {
          header: {
            background: '{surface.800}',
          },
          headerCell: {
            background: '{surface.800}',
          },
        },
      },
    },
    message: {
      colorScheme: {
        light: {
          success: {
            background: 'color-mix(in srgb, {green.50}, transparent 5%)',
            borderColor: '{green.200}',
            color: '{green.800}',
          },
          warn: {
            background: 'color-mix(in srgb, {amber.50}, transparent 5%)',
            borderColor: '{amber.200}',
            color: '{amber.900}',
          },
          error: {
            background: 'color-mix(in srgb, {red.50}, transparent 5%)',
            borderColor: '{red.200}',
            color: '{red.800}',
          },
          info: {
            background: 'color-mix(in srgb, {blue.50}, transparent 5%)',
            borderColor: '{blue.200}',
            color: '{blue.800}',
          },
        },
        dark: {
          success: {
            background: 'color-mix(in srgb, {green.500}, transparent 84%)',
            borderColor: 'color-mix(in srgb, {green.700}, transparent 64%)',
            color: '{green.400}',
          },
          warn: {
            background: 'color-mix(in srgb, {amber.500}, transparent 84%)',
            borderColor: 'color-mix(in srgb, {amber.700}, transparent 64%)',
            color: '{amber.400}',
          },
          error: {
            background: 'color-mix(in srgb, {red.500}, transparent 84%)',
            borderColor: 'color-mix(in srgb, {red.700}, transparent 64%)',
            color: '{red.400}',
          },
          info: {
            background: 'color-mix(in srgb, {blue.500}, transparent 84%)',
            borderColor: 'color-mix(in srgb, {blue.700}, transparent 64%)',
            color: '{blue.400}',
          },
        },
      },
    },
    tag: {
      colorScheme: {
        light: {
          success: {
            background: 'color-mix(in srgb, {green.50}, transparent 5%)',
            color: '{green.800}',
          },
          warn: {
            background: 'color-mix(in srgb, {amber.50}, transparent 5%)',
            color: '{amber.900}',
          },
          danger: {
            background: 'color-mix(in srgb, {red.50}, transparent 5%)',
            color: '{red.800}',
          },
          info: {
            background: 'color-mix(in srgb, {blue.50}, transparent 5%)',
            color: '{blue.800}',
          },
        },
        dark: {
          success: {
            background: 'color-mix(in srgb, {green.500}, transparent 84%)',
            color: '{green.400}',
          },
          warn: {
            background: 'color-mix(in srgb, {amber.500}, transparent 84%)',
            color: '{amber.400}',
          },
          danger: {
            background: 'color-mix(in srgb, {red.500}, transparent 84%)',
            color: '{red.400}',
          },
          info: {
            background: 'color-mix(in srgb, {blue.500}, transparent 84%)',
            color: '{blue.400}',
          },
        },
      },
    },
  },
});
