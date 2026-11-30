"use client";

import { useEffect, useMemo, useState } from "react";
import styles from "./agenda.module.css";

type AgendaEvent = {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  time?: string;
  location?: string;
  description?: string;
  category?: string;
};

// Inclua aqui as ações confirmadas do CEREST no formato YYYY-MM-DD.
// Não há eventos cadastrados nesta versão inicial; nenhum compromisso é presumido.
const events: AgendaEvent[] = [];

const weekdays = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const monthFormatter = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" });
const fullDateFormatter = new Intl.DateTimeFormat("pt-BR", {
  weekday: "long", day: "numeric", month: "long", year: "numeric",
});

function dateKey(date: Date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}

export default function AgendaCalendar() {
  const today = new Date();
  const [visibleMonth, setVisibleMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const [selectedDate, setSelectedDate] = useState(() => dateKey(today));\n  const [events, setEvents] = useState<AgendaEvent[]>([]);\n\n  useEffect(() => {\n    let active = true;\n    const month = `${visibleMonth.getFullYear()}-${String(visibleMonth.getMonth() + 1).padStart(2, "0")}`;\n    const load = () => fetch(`/api/agenda?month=${month}`, { cache: "no-store" })\n      .then(response => response.ok ? response.json() : Promise.reject(new Error("Falha ao carregar agenda")))\n      .then(data => { if (active) setEvents(data.events ?? []); })\n      .catch(() => { if (active) setEvents([]); });\n    load();\n    const interval = window.setInterval(load, 60000);\n    window.addEventListener("focus", load);\n    return () => { active = false; window.clearInterval(interval); window.removeEventListener("focus", load); };\n  }, [visibleMonth]);

  const days = useMemo(() => {
    const firstWeekday = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1).getDay();
    const daysInMonth = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 0).getDate();
    const cells: Array<Date | null> = Array.from({ length: firstWeekday }, () => null);
    for (let day = 1; day <= daysInMonth; day++) {
      cells.push(new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), day));
    }
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [visibleMonth]);

  const eventsByDate = useMemo(() => {
    const grouped = new Map<string, AgendaEvent[]>();
    for (const event of events) grouped.set(event.date, [...(grouped.get(event.date) ?? []), event]);
    return grouped;
  }, []);

  const selectedEvents = eventsByDate.get(selectedDate) ?? [];
  const selectedDateObject = new Date(
    Number(selectedDate.slice(0, 4)),
    Number(selectedDate.slice(5, 7)) - 1,
    Number(selectedDate.slice(8, 10)),
  );

  function changeMonth(offset: number) {
    setVisibleMonth(current => new Date(current.getFullYear(), current.getMonth() + offset, 1));
  }

  return (
    <div className={styles.calendarLayout}>
      <section className={styles.calendar} aria-label="Calendário mensal de ações">
        <div className={styles.calendarHeader}>
          <div>
            <span className={styles.calendarLabel}>Visualização mensal</span>
            <h3 aria-live="polite">{monthFormatter.format(visibleMonth)}</h3>
          </div>
          <div className={styles.monthControls}>
            <button type="button" onClick={() => changeMonth(-1)} aria-label="Mês anterior">‹</button>
            <button type="button" onClick={() => setVisibleMonth(new Date(today.getFullYear(), today.getMonth(), 1))}>Hoje</button>
            <button type="button" onClick={() => changeMonth(1)} aria-label="Próximo mês">›</button>
          </div>
        </div>
        <div className={styles.weekdays} aria-hidden="true">
          {weekdays.map(day => <span key={day}>{day}</span>)}
        </div>
        <div className={styles.days}>
          {days.map((date, index) => {
            if (!date) return <span className={styles.emptyDay} key={`empty-${index}`} aria-hidden="true" />;
            const key = dateKey(date);
            const dayEvents = eventsByDate.get(key) ?? [];
            const isToday = key === dateKey(today);
            const isSelected = key === selectedDate;
            return (
              <button
                className={[
                  styles.day,
                  isToday ? styles.today : "",
                  isSelected ? styles.selected : "",
                  dayEvents.length ? styles.hasEvents : "",
                ].filter(Boolean).join(" ")}
                key={key}
                type="button"
                onClick={() => setSelectedDate(key)}
                aria-pressed={isSelected}
                aria-label={`${date.getDate()} de ${monthFormatter.format(date)}${dayEvents.length ? `, ${dayEvents.length} ação(ões) programada(s)` : ", sem ações cadastradas"}`}
              >
                <span>{date.getDate()}</span>
                {dayEvents.length > 0 && <i aria-hidden="true" />}
              </button>
            );
          })}
        </div>
        <div className={styles.calendarFooter}>
          <span><i className={styles.todayDot} /> Hoje</span>
          <span><i className={styles.eventDot} /> Ação programada</span>
        </div>
      </section>

      <aside className={styles.details} aria-live="polite">
        <span className={styles.calendarLabel}>Programação do dia</span>
        <h3>{fullDateFormatter.format(selectedDateObject)}</h3>
        {selectedEvents.length ? (
          <div className={styles.eventList}>
            {selectedEvents.map(event => (
              <article className={styles.event} key={event.id}>
                {event.category && <span className={styles.category}>{event.category}</span>}
                <h4>{event.title}</h4>
                {event.time && <p><b>Horário:</b> {event.time}</p>}
                {event.location && <p><b>Local:</b> {event.location}</p>}
                {event.description && <p>{event.description}</p>}
              </article>
            ))}
          </div>
        ) : (
          <div className={styles.emptyState}>
            <span className={styles.emptyIcon} aria-hidden="true">▦</span>
            <h4>Nenhuma ação cadastrada</h4>
            <p>Não há atividade publicada para esta data no momento. Se a programação for atualizada, ela aparecerá neste calendário.</p>
          </div>
        )}
      </aside>
    </div>
  );
}
