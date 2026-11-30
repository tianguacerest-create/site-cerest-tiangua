import type { Metadata } from "next";
import { PageHero, ContactBand } from "../components";
import AgendaCalendar from "./agenda-calendar";
import styles from "./agenda.module.css";

export const metadata: Metadata = {
  title: "Agenda",
  description: "Consulte o calendário mensal de ações, atividades e eventos do CEREST Tianguá.",
};

export default function AgendaPage() {
  return (
    <>
      <PageHero
        label="Programação do CEREST"
        title="Agenda de ações"
        intro="Acompanhe as atividades, campanhas, capacitações e ações de Saúde do Trabalhador programadas pelo CEREST Tianguá."
      />
      <section className={`${styles.section} wrap`}>
        <div className={styles.intro}>
          <div>
            <span className="eyebrow">Calendário mensal</span>
            <h2>O que acontece no CEREST</h2>
            <p>Escolha um dia no calendário para consultar as atividades previstas. Use as setas para navegar entre os meses.</p>
          </div>
          <div className={styles.legend}><span aria-hidden="true" /> Dia com ação programada</div>
        </div>
        <AgendaCalendar />
        <p className={styles.note}>A programação pode sofrer alterações. Para confirmar uma atividade ou obter mais informações, entre em contato com a equipe do CEREST.</p>
      </section>
      <ContactBand />
    </>
  );
}
