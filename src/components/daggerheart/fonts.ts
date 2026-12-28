import { Big_Shoulders_Display } from "next/font/google";

/** Cifre condensate dell'insegna: solo per i numeri che si leggono al tavolo. */
export const dhCifraFont = Big_Shoulders_Display({
  subsets: ["latin"],
  weight: "800",
  variable: "--font-dh-cifra",
  display: "swap",
  fallback: ["Oswald", "Impact", "sans-serif"],
  adjustFontFallback: false,
});
