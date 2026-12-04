import type { ReactNode } from "react";
import styles from "./floating-navigation.module.css";

export function FloatingNavigation({ label, children }: { label: string; children: ReactNode }) {
  return <nav className={styles.bar} aria-label={label}>{children}</nav>;
}
