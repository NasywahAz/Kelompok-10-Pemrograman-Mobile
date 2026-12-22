import { COLORS } from "./colors";

export const THEME = {
  colors: COLORS,
  spacing: {
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 24,
    xxl: 32,
  },
  radius: {
    sm: 8,
    md: 12,
    lg: 18,
    xl: 24,
    pill: 999,
  },
  typography: {
    caption: 12,
    body: 14,
    title: 18,
    heading: 24,
  },
  hitTarget: 44,
} as const;
