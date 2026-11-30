import type { Metadata } from "next";
import { PageHero } from "../components";
import AdminPanel from "./admin-panel";
import styles from "./admin.module.css";

export const metadata: Metadata = {
  title: "Administração da Agenda",
  description: "Área restrita para gerenciamento da programação do CEREST Tianguá.",
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return <>
    <PageHero label="Acesso restrito" title="Administração da Agenda" intro="Gerencie as ações, campanhas, capacitações e atividades publicadas no calendário do CEREST." />
    <section className={`${styles.section} wrap`}>
      <AdminPanel />
    </section>
  </>;
}
