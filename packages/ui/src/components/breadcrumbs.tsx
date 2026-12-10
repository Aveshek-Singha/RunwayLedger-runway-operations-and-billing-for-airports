import styles from "./breadcrumbs.module.css";
import type { LinkComponent } from "./app-shell";

export type Crumb = { label: string; href?: string };

export function Breadcrumbs({ items, linkComponent: Link = "a" as unknown as LinkComponent }: { items: Crumb[]; linkComponent?: LinkComponent }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className={styles.list}>
        {items.map((item, index) => {
          const last = index === items.length - 1;
          return (
            <li key={`${item.label}-${index}`} className={styles.item}>
              {last || !item.href ? (
                <span className={styles.current} aria-current={last ? "page" : undefined}>{item.label}</span>
              ) : (
                <Link href={item.href} className={styles.link}>{item.label}</Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
