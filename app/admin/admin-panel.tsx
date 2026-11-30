"use client";

import { useCallback, useEffect, useState } from "react";
import styles from "./admin.module.css";

type EventItem = { id:string; date:string; title:string; time?:string|null; category?:string|null; location?:string|null; description?:string|null };
type Draft = { date:string; title:string; time:string; category:string; location:string; description:string };
const empty:Draft = {date:"",title:"",time:"",category:"",location:"",description:""};
async function api(path:string, init:RequestInit={}) {
  const response = await fetch(path, {...init, credentials:"same-origin", headers:{"content-type":"application/json",...init.headers}});
  const data = await response.json().catch(()=>({}));
  if (!response.ok) throw new Error(data.error || "Não foi possível concluir a operação.");
  return data;
}
const formatDate=(value:string)=>new Intl.DateTimeFormat("pt-BR",{timeZone:"UTC",day:"2-digit",month:"long",year:"numeric"}).format(new Date(value+"T12:00:00Z"));

export default function AdminPanel() {
  const [authenticated,setAuthenticated]=useState(false);
  const [checking,setChecking]=useState(true);
  const [username,setUsername]=useState("cerest.tiangua");
  const [password,setPassword]=useState("");
  const [events,setEvents]=useState<EventItem[]>([]);
  const [draft,setDraft]=useState<Draft>(empty);
  const [editing,setEditing]=useState<string|null>(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");

  const loadEvents=useCallback(async()=>{
    const data=await api("/api/admin/events");
    setEvents(data.events || []);
  },[]);
  useEffect(()=>{
    api("/api/admin/session").then(async data=>{
      if(data.authenticated){setAuthenticated(true);await loadEvents();}
    }).catch(()=>{}).finally(()=>setChecking(false));
  },[loadEvents]);

  async function login(e:React.FormEvent){
    e.preventDefault();setBusy(true);setError("");
    try{
      await api("/api/admin/login",{method:"POST",body:JSON.stringify({username,password})});
      setPassword("");setAuthenticated(true);await loadEvents();
    }catch(err){setError(err instanceof Error?err.message:"Falha no login.");}
    finally{setBusy(false);}
  }
  async function logout(){
    await api("/api/admin/logout",{method:"POST"}).catch(()=>{});
    setAuthenticated(false);setEvents([]);setDraft(empty);setEditing(null);
  }
  function edit(item:EventItem){
    setEditing(item.id);setDraft({date:item.date,title:item.title,time:item.time||"",category:item.category||"",location:item.location||"",description:item.description||""});
    setMessage("");setError("");
    document.getElementById("agenda-form")?.scrollIntoView({behavior:"smooth",block:"start"});
  }
  async function save(e:React.FormEvent){
    e.preventDefault();setBusy(true);setError("");setMessage("");
    try{
      await api(editing?"/api/admin/events/"+editing:"/api/admin/events",{method:editing?"PUT":"POST",body:JSON.stringify(draft)});
      setDraft(empty);setEditing(null);await loadEvents();setMessage("Ação salva e publicada na agenda.");
    }catch(err){setError(err instanceof Error?err.message:"Não foi possível salvar.");}
    finally{setBusy(false);}
  }
  async function remove(id:string){
    if(!window.confirm("Excluir esta ação da agenda? Esta operação não pode ser desfeita."))return;
    setError("");setMessage("");
    try{await api("/api/admin/events/"+id,{method:"DELETE"});await loadEvents();setMessage("Ação excluída.");}
    catch(err){setError(err instanceof Error?err.message:"Não foi possível excluir.");}
  }

  if(checking)return <div className={styles.notice}>Verificando acesso seguro…</div>;
  if(!authenticated)return <div className={styles.loginCard}>
    <div className={styles.cardHeading}><span className={styles.eyebrow}>Área da equipe</span><h2>Entrar na administração</h2><p>Somente pessoas autorizadas podem publicar e gerenciar ações.</p></div>
    <form onSubmit={login} className={styles.form}>
      <label>Usuário<input autoComplete="username" value={username} onChange={e=>setUsername(e.target.value)} required /></label>
      <label>Senha<input type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required /></label>
      {error&&<p className={styles.error} role="alert">{error}</p>}
      <button className={styles.primary} disabled={busy}>{busy?"Entrando…":"Acessar painel"}</button>
    </form>
  </div>;

  return <div className={styles.dashboard}>
    <div className={styles.toolbar}><div><span className={styles.eyebrow}>Painel administrativo</span><h2>Gerenciar ações</h2><p>As alterações publicadas ficam disponíveis no calendário público.</p></div><button className={styles.secondary} onClick={logout}>Sair</button></div>
    {message&&<p className={styles.success} role="status">{message}</p>}
    {error&&<p className={styles.error} role="alert">{error}</p>}
    <div className={styles.columns}>
      <section className={styles.formCard} id="agenda-form">
        <h3>{editing?"Editar ação":"Cadastrar nova ação"}</h3>
        <form className={styles.form} onSubmit={save}>
          <label>Título da ação<input maxLength={180} value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})} placeholder="Ex.: Ação educativa em saúde do trabalhador" required /></label>
          <div className={styles.two}>
            <label>Data<input type="date" value={draft.date} onChange={e=>setDraft({...draft,date:e.target.value})} required /></label>
            <label>Horário<input type="time" value={draft.time} onChange={e=>setDraft({...draft,time:e.target.value})} /></label>
          </div>
          <label>Categoria<input value={draft.category} onChange={e=>setDraft({...draft,category:e.target.value})} placeholder="Campanha, capacitação, visita…" /></label>
          <label>Local<input value={draft.location} onChange={e=>setDraft({...draft,location:e.target.value})} placeholder="Local da atividade" /></label>
          <label>Descrição<textarea rows={4} value={draft.description} onChange={e=>setDraft({...draft,description:e.target.value})} placeholder="Informações adicionais para os visitantes" /></label>
          <div className={styles.actions}><button className={styles.primary} disabled={busy}>{busy?"Salvando…":editing?"Salvar alterações":"Publicar ação"}</button>{editing&&<button type="button" className={styles.secondary} onClick={()=>{setEditing(null);setDraft(empty);}}>Cancelar</button>}</div>
        </form>
      </section>
      <section className={styles.listCard}>
        <div className={styles.listHeading}><h3>Ações cadastradas</h3><span>{events.length}</span></div>
        {events.length===0?<p className={styles.empty}>Nenhuma ação cadastrada. Use o formulário para publicar a primeira atividade.</p>:
          <div className={styles.eventList}>{events.map(item=><article className={styles.event} key={item.id}>
            <div className={styles.eventTop}><time>{formatDate(item.date)}{item.time?" · "+item.time:""}</time><div><button onClick={()=>edit(item)} className={styles.textButton}>Editar</button><button onClick={()=>remove(item.id)} className={styles.deleteButton}>Excluir</button></div></div>
            <h4>{item.title}</h4>{item.category&&<span className={styles.category}>{item.category}</span>}{item.location&&<p><b>Local:</b> {item.location}</p>}{item.description&&<p>{item.description}</p>}
          </article>)}</div>}
      </section>
    </div>
  </div>;
}
