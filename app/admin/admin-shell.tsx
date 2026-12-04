"use client";

import { Navbar } from "@/app/navbar";
import { FloatingNavigation } from "@/app/floating-navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import styles from "./admin.module.css";

const sectionLabels = {
  home: "Visão geral",
  products: "Produtos",
  categories: "Categorias",
  relatorios: "Relatórios",
  tables: "Mesas",
  users: "Usuários",
  caixa: "Caixa",
  settings: "Configuração",
};

export type AdminSection = keyof typeof sectionLabels;

const menuSections = ["relatorios", "tables", "users", "caixa", "settings"] as const;
const shortcuts = ["home", "products", "tables", "relatorios"] as const;

function MenuIcon({ section }: { section: AdminSection }) {
  switch (section) {
    case "home":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 3h8v8H3zM13 3h8v5h-8zM13 10h8v11h-8zM3 13h8v8H3z" fill="currentColor" />
        </svg>
      );
    case "products":
    case "categories":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M3 7l9-4 9 4-9 4-9-4zM3 7v10l9 4 9-4V7M12 11v10" />
        </svg>
      );
    case "relatorios":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M4 20V10M12 20V4M20 20V14M3 20h18" />
        </svg>
      );
    case "tables":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8">
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <path d="M3 10h18M9 5v14M15 5v14" />
        </svg>
      );
    case "users":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8">
          <circle cx="12" cy="8" r="4" />
          <path d="M4 20c1.8-3 4.6-5 8-5s6.2 2 8 5" />
        </svg>
      );
    case "caixa":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8">
          <rect x="4" y="4" width="16" height="16" rx="2" />
          <path d="M8 8h8M8 12h8M8 16h5" />
        </svg>
      );
    case "settings":
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M4 6h16M4 12h16M4 18h16" />
          <circle cx="9" cy="6" r="2" />
          <circle cx="15" cy="12" r="2" />
          <circle cx="11" cy="18" r="2" />
        </svg>
      );
  }
}

function CompanyBrand({ logo, name }: { logo: string | null; name: string }) {
  if (!logo && !name) return null;
  return (
    <div className="company-brand">
      {logo && <img src={logo} alt={name ? "" : "Logo da empresa"} />}
      {name && <span>{name}</span>}
    </div>
  );
}

type NavigationProps = {
  section: AdminSection;
  onNavigate: (section: AdminSection) => void;
};

function isProductSection(section: AdminSection) {
  return section === "products" || section === "categories";
}

function AdminMenu({ section, onNavigate, sidebar = false }: NavigationProps & { sidebar?: boolean }) {
  const [productsOpen, setProductsOpen] = useState(true);
  const productLinksId = useId();

  function item(id: AdminSection, label = sectionLabels[id], nested = false) {
    const active = section === id;
    return (
      <button
        key={id}
        type="button"
        className={`nav-item${nested ? " nav-sub" : ""}${active ? " active" : ""}`}
        aria-current={active ? "page" : undefined}
        onClick={() => onNavigate(id)}
      >
        {!nested && <span className="nav-icon"><MenuIcon section={id} /></span>}
        {label}
      </button>
    );
  }

  return (
    <>
      {item("home")}
      {sidebar ? (
        <>
          <button
            type="button"
            className={`nav-item${isProductSection(section) ? " active" : ""}`}
            aria-expanded={productsOpen}
            aria-controls={productLinksId}
            onClick={() => {
              setProductsOpen(!productsOpen);
              if (!isProductSection(section)) onNavigate("products");
            }}
          >
            <span className="nav-icon"><MenuIcon section="products" /></span>
            Produtos
          </button>
          <div id={productLinksId} className={styles.productLinks} hidden={!productsOpen}>
            {item("products", "Lista de produtos", true)}
            {item("categories", "Categorias", true)}
          </div>
        </>
      ) : (
        <>
          {item("products")}
          {item("categories", "Categorias", true)}
        </>
      )}
      {menuSections.map((id) => item(id))}
    </>
  );
}

type AdminShellProps = NavigationProps & {
  companyLogo: string | null;
  companyName: string;
  children: ReactNode;
};

export function AdminShell({ section, onNavigate, companyLogo, companyName, children }: AdminShellProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const mobile = window.matchMedia("(max-width: 900px)");
    function closeOnDesktop() {
      if (!mobile.matches) menu.current?.close();
    }
    mobile.addEventListener("change", closeOnDesktop);
    return () => mobile.removeEventListener("change", closeOnDesktop);
  }, []);

  function navigate(next: AdminSection) {
    menu.current?.close();
    onNavigate(next);
    window.scrollTo(0, 0);
  }

  return (
    <>
      <Navbar leadingAction={
        <button
          type="button"
          ref={menuButton}
          className={styles.menuTrigger}
          aria-label="Abrir menu administrativo"
          aria-haspopup="dialog"
          aria-expanded={menuOpen}
          aria-controls="admin-mobile-menu"
          onClick={() => {
            menu.current?.showModal();
            setMenuOpen(true);
          }}
        >
          <span aria-hidden="true" />
          <span aria-hidden="true" />
          <span aria-hidden="true" />
        </button>
      } />

      <div className={`admin-layout ${styles.layout}`}>
        <nav className={`admin-sidebar ${styles.sidebar}`} aria-label="Administração">
          <CompanyBrand logo={companyLogo} name={companyName} />
          <AdminMenu section={section} onNavigate={navigate} sidebar />
        </nav>
        <main id="admin-content" className={`admin-content ${styles.content}`}>
          {children}
        </main>
      </div>

      <FloatingNavigation label="Atalhos do administrativo">
        {shortcuts.map((id) => {
          const active = section === id || (id === "products" && isProductSection(section));
          return (
            <button
              key={id}
              type="button"
              aria-current={active ? "page" : undefined}
              onClick={() => navigate(id)}
            >
              <MenuIcon section={id} />
              {id === "home" ? "Início" : sectionLabels[id]}
            </button>
          );
        })}
      </FloatingNavigation>

      <dialog
        id="admin-mobile-menu"
        ref={menu}
        className={styles.drawer}
        aria-labelledby="admin-mobile-menu-title"
        onClose={() => {
          setMenuOpen(false);
          menuButton.current?.focus({ preventScroll: true });
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) menu.current?.close();
        }}
      >
        <div className={styles.drawerBody}>
          <div className={styles.drawerHeader}>
            <h2 id="admin-mobile-menu-title">Administração</h2>
            <button type="button" className="btn btn-ghost" onClick={() => menu.current?.close()}>
              Fechar
            </button>
          </div>
          <CompanyBrand logo={companyLogo} name={companyName} />
          <nav className={styles.drawerNav} aria-label="Seções do administrativo">
            <AdminMenu section={section} onNavigate={navigate} />
          </nav>
        </div>
      </dialog>
    </>
  );
}
