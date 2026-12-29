import type { ReactNode } from "react";

const Svg = ({ children, size = 20 }: { children: ReactNode; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false">{children}</svg>
);
export const Back = () => <Svg><path d="M15 5l-7 7 7 7" /></Svg>;
export const Forward = () => <Svg><path d="M9 5l7 7-7 7" /></Svg>;
export const Check = () => <Svg size={18}><path d="M5 12.5l4.5 4.5L19 7.5" /></Svg>;
export const Mic = () => <Svg><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" /></Svg>;
export const Camera = () => <Svg><path d="M4 8h3l1.6-2.5h6.8L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" /><circle cx="12" cy="13" r="3.5" /></Svg>;
