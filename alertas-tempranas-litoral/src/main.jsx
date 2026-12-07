import React, { useEffect, useMemo, useState, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  LogOut, Users, LayoutDashboard, ShieldCheck, GraduationCap,
  BookOpen, HeartHandshake, Database, RefreshCw, FilterX,
  AlertTriangle, FileDown, Search, UserRound, ChevronDown, BarChart3
} from 'lucide-react'
import { supabase } from './supabase'
import FollowupHistoryButton from './FollowupHistory'
import TeacherProfile from './TeacherProfile'
import ETDHPanel from './ETDHPanel'
import AcademicReport from './AcademicReport'
import SortableTable from './SortableTable'
import StyledSelect from './StyledSelect'
import './styles.css'

const SHEET_ID = '1PCA-H_KFyTOb_d1ry35dtDkYcCBIEshtDlyP3WSM1OU'
const SHEET_GID = '954460571'
const SHEET_CSV_URLS = [
  `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv&gid=${SHEET_GID}`,
  `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&gid=${SHEET_GID}`
]

function smoothSvgPath(points){
  if(!points.length)return ''
  if(points.length===1)return 'M '+points[0][0]+' '+points[0][1]
  let d='M '+points[0][0]+' '+points[0][1]
  for(let i=0;i<points.length-1;i++){
    const [x0,y0]=points[i]
    const [x1,y1]=points[i+1]
    const mid=(x0+x1)/2
    d+=' C '+mid+' '+y0+', '+mid+' '+y1+', '+x1+' '+y1
  }
  return d
}

const normalize = (value='') => String(value)
  .normalize('NFD').replace(/[\u0300-\u036f]/g,'')
  .toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'')

function parseCSV(text){
  const rows=[]; let row=[]; let cell=''; let quoted=false
  for(let i=0;i<text.length;i++){
    const c=text[i], n=text[i+1]
    if(c==='"' && quoted && n==='"'){ cell+='"'; i++; continue }
    if(c==='"'){ quoted=!quoted; continue }
    if(c===',' && !quoted){ row.push(cell); cell=''; continue }
    if((c==='\n' || c==='\r') && !quoted){
      if(c==='\r' && n==='\n') i++
      row.push(cell); cell=''
      if(row.some(v=>String(v).trim()!=='')) rows.push(row)
      row=[]
      continue
    }
    cell+=c
  }
  if(cell || row.length){ row.push(cell); rows.push(row) }
  if(rows.length<2) return []
  const headers=rows[0].map((h,i)=> normalize(h) || `col_${i}`)
  return rows.slice(1).map(r=>{
    const o={_sourceFieldCount:headers.length}
    headers.forEach((h,i)=>o[h]=(r[i]??'').trim())
    return o
  })
}

function pick(obj, aliases){
  for(const a of aliases){
    const k=normalize(a)
    if(obj?.[k]!==undefined && obj[k]!=='') return obj[k]
  }
  return ''
}

function pickFuzzy(obj, aliases, tokenGroups=[]){
  const exact=pick(obj,aliases)
  if(exact!=='') return exact
  const entries=Object.entries(obj||{})
  for(const tokens of tokenGroups){
    const found=entries.find(([k,v])=>{
      if(v===undefined || v===null || String(v).trim()==='') return false
      const nk=normalize(k)
      return tokens.every(t=>nk.includes(normalize(t)))
    })
    if(found) return found[1]
  }
  return ''
}

function hasFuzzyField(obj, aliases, tokenGroups=[]){
  const keys=Object.keys(obj||{}).map(normalize)
  if(aliases.some(a=>keys.includes(normalize(a)))) return true
  return tokenGroups.some(tokens=>keys.some(k=>tokens.every(t=>k.includes(normalize(t)))))
}

function num(v){
  if(v===null || v===undefined || v==='') return 0
  const raw=String(v).replace(/%/g,'').replace(/\./g, m=>m).replace(',','.')
  const n=parseFloat(raw)
  return Number.isFinite(n)?n:0
}

function pct(v){
  const n=num(v)
  if(String(v).includes('%')) return n
  return n<=1 ? n*100 : n
}

function normalizePeriod(v){
  const raw=String(v??'').trim()
  if(!raw) return '2026-2'
  let m=raw.match(/^(\d{4})[-\/]0?([12])(?:[-\/]\d{1,2})?(?:\s.*)?$/)
  if(m) return `${m[1]}-${Number(m[2])}`
  m=raw.match(/^(\d{4})\s*[-_]\s*0?([12])$/)
  if(m) return `${m[1]}-${Number(m[2])}`
  return raw
}

function expectedEvaluationPercentage(row){
  const corte=Number(row?.corte||0)
  const virtual=normalize(row?.modalidad).includes('virtual')
  if(virtual){
    if(corte===1) return 40
    if(corte===2) return 100
    return row?.sinReporte ? 40 : null
  }
  if(corte===1) return 30
  if(corte===2) return 60
  if(corte===3) return 100
  return row?.sinReporte ? 30 : null
}

function normalizeRecord(row){
  const estudiante=pickFuzzy(row,
    ['Nombre_completo','estudiante','nombre_estudiante','nombre','estudiante_nombre','nombre_completo','nombre_estudiante_completo','estudiante_completo'],
    [['nombre','estudiante'],['estudiante']]
  )
  const documento=pickFuzzy(row,
    ['Numero_identificacion','documento','identificacion','cedula','numero_documento'],
    [['documento'],['identificacion'],['cedula']]
  )
  const programa=pickFuzzy(row,
    ['Nombre_programa','nombre_programa','programa','programa_academico'],
    [['nombre','programa'],['programa']]
  )
  const snies=pickFuzzy(row,['snies','codigo_snies'],[['snies']])
  const docente=pickFuzzy(row,['docente','nombre_docente','profesor'],[['nombre','docente'],['docente'],['profesor']])
  const asignatura=pickFuzzy(row,['Nombre_asignatura','asignatura','materia','curso'],[['nombre','asignatura'],['asignatura'],['materia']])
  const codigoAsignatura=pickFuzzy(row,['Codigo_asignatura','codigo_asignatura'],[['codigo','asignatura']])
  const codigoCurso=pickFuzzy(row,['Codigo_curso','codigo_curso'],[['codigo','curso']])
  const modalidad=pickFuzzy(row,['modalidad'],[['modalidad']])
  const bloqueRaw=pickFuzzy(row,['bloque'],[['bloque']])
  const bloque=String(bloqueRaw).trim().replace(/\\.0+$/,'')
  const periodo=normalizePeriod(pickFuzzy(row,['Nombre_periodo','periodo'],[['nombre','periodo'],['periodo']]))

  const porcentajeRaw=pickFuzzy(row,
    ['Porcentaje_evaluado','porcentaje_evaluacion','evaluado','porcentaje'],
    [['porcentaje','evalu'],['porcentaje']]
  )
  const promedioRaw=pickFuzzy(row,
    ['Promedio_evaluacion','promedio_evaluacion','promedio','nota','nota_actual','acumulado'],
    [['promedio','evalu'],['promedio'],['nota','actual'],['acumulado']]
  )
  const perdidoRaw=String(pickFuzzy(row,
    ['Perdió','perdio','perdido','en_riesgo','riesgo'],
    [['perdio'],['perdido'],['riesgo']]
  )).toLowerCase()

  const porcentaje=pct(porcentajeRaw)
  const promedio=num(promedioRaw)
  const tieneCampoPorcentaje=hasFuzzyField(row,
    ['porcentaje_evaluado','porcentaje_evaluacion','evaluado','porcentaje'],
    [['porcentaje','evalu'],['porcentaje']]
  )
  const tieneCampoPromedio=hasFuzzyField(row,
    ['promedio_evaluacion','promedio','nota','nota_actual','acumulado'],
    [['promedio','evalu'],['promedio'],['nota','actual'],['acumulado']]
  )

  const corteRaw=pickFuzzy(row,['Corte','corte'],[['corte']])
  const corte=String(corteRaw).trim().replace(/\.0+$/,'')
  const estadoBienestar=pickFuzzy(row,['estado_bienestar','estado_seguimiento','estado'],[['estado','bienestar'],['estado','seguimiento']])
  const observaciones=pickFuzzy(row,['observaciones','observacion','seguimiento'],[['observacion'],['seguimiento']])
  const asesor=pickFuzzy(row,['asesor','asesor_asignado'],[['asesor']])

  const virtual=normalize(modalidad).includes('virtual')
  const bloque1=String(bloque).trim()==='1'
  const bloque2=String(bloque).trim()==='2'
  const corteNum=Number(corte||0)

  // Un registro sin evaluación no se clasifica como pérdida.
  // Esto aplica tanto a presencialidad como a virtualidad.
  const sinReporte=tieneCampoPorcentaje && tieneCampoPromedio &&
    porcentaje===0 && promedio===0

  // La pérdida por corte se calcula después de normalizar toda la base,
  // porque Promedio_evaluacion en cortes 2 y 3 es acumulado y requiere restar
  // el acumulado del corte anterior.
  let minimoEsperado=null
  let aporteCorte=null
  let minimoCorte=null
  let enRiesgo=false
  let enRiesgoAcumulado=false
  let evaluacionCorteCompleta=false
  let esResultadoFinal=false
  let notaFinalValida=false
  let perdidoFinal=false

  return {
    ...row, estudiante, documento, programa, snies, docente, asignatura, asignaturaUnificada:subjectGroupName(asignatura), codigoAsignatura, codigoCurso,
    modalidad, bloque, corte, periodo, porcentaje, promedio, minimoEsperado, aporteCorte, minimoCorte, enRiesgo, enRiesgoAcumulado, evaluacionCorteCompleta,
    esResultadoFinal, notaFinalValida, perdidoFinal,
    sinReporte, estadoBienestar, observaciones, asesor,
    _porcentajeRaw:porcentajeRaw, _promedioRaw:promedioRaw
  }
}

function applyCutRiskRules(records){
  const byAcademicKey=new Map()

  const academicKey=r=>[
    String(r.documento||r.estudiante||'').trim(),
    String(r.codigoAsignatura||normalize(r.asignatura)||'').trim(),
    String(r.programa||'').trim(),
    normalize(r.modalidad||''),
    String(r.bloque||'').trim()
  ].join('||')

  for(const r of records){
    const key=academicKey(r)
    if(!byAcademicKey.has(key))byAcademicKey.set(key,[])
    byAcademicKey.get(key).push(r)
  }

  for(const rows of byAcademicKey.values()){
    rows.sort((a,b)=>Number(a.corte||0)-Number(b.corte||0) || Number(a.porcentaje||0)-Number(b.porcentaje||0))

    for(const r of rows){
      const corte=Number(r.corte||0)
      const virtual=normalize(r.modalidad).includes('virtual')
      const expectedPct=virtual?(corte===1?40:corte===2?100:null):(corte===1?30:corte===2?60:corte===3?100:null)
      const minCumulative=virtual?(corte===1?1.2:corte===2?3.0:null):(corte===1?0.9:corte===2?1.8:corte===3?3.0:null)
      const minCut=virtual?(corte===1?1.2:corte===2?1.8:null):(corte===1?0.9:corte===2?0.9:corte===3?1.2:null)

      r.minimoEsperado=minCumulative
      r.minimoCorte=minCut
      r.evaluacionCorteCompleta=expectedPct!==null && Number(r.porcentaje||0)>=expectedPct
      r.enRiesgoAcumulado=!r.sinReporte && r.evaluacionCorteCompleta && minCumulative!==null && Number(r.promedio||0)<minCumulative
      r.aporteCorte=null
      r.enRiesgo=false

      // Resultado definitivo de la asignatura.
      // Virtual: Corte 2 al 100 % dentro de cada bloque (40 % + 60 %).
      // Presencial: Corte 3 al 100 %.
      // La escala válida es de 0,0 a 5,0 y se aprueba desde 3,0.
      r.esResultadoFinal=!r.sinReporte && r.evaluacionCorteCompleta &&
        ((virtual && corte===2) || (!virtual && corte===3))
      r.notaFinalValida=r.esResultadoFinal && Number(r.promedio)>=0 && Number(r.promedio)<=5
      r.perdidoFinal=r.notaFinalValida && Number(r.promedio)<3

      if(r.sinReporte || !r.evaluacionCorteCompleta || minCut===null)continue

      if(corte===1){
        r.aporteCorte=Number(r.promedio||0)
        r.enRiesgo=r.aporteCorte<minCut
        continue
      }

      const previous=rows
        .filter(x=>Number(x.corte||0)===corte-1)
        .sort((a,b)=>Number(b.porcentaje||0)-Number(a.porcentaje||0))[0]

      if(previous && Number.isFinite(Number(previous.promedio))){
        r.aporteCorte=Number((Number(r.promedio||0)-Number(previous.promedio||0)).toFixed(4))
        r.enRiesgo=r.aporteCorte<minCut
      }else{
        // Si falta el corte anterior, no se inventa el aporte del corte actual.
        // Se conserva únicamente la alerta acumulada como respaldo.
        r.enRiesgo=r.enRiesgoAcumulado
      }
    }
  }
  return records
}

function assignBasePrograms(records){
  const byStudentPeriod=new Map()
  const studentPeriodKey=r=>[
    String(r.documento||r.estudiante||'').trim(),
    String(r.periodo||'').trim()
  ].join('||')

  for(const r of records){
    const studentKey=studentPeriodKey(r)
    if(!studentKey.replace(/\|/g,''))continue
    if(!byStudentPeriod.has(studentKey))byStudentPeriod.set(studentKey,new Map())
    const programs=byStudentPeriod.get(studentKey)
    const program=String(r.programa||'Sin programa').trim()
    if(!programs.has(program))programs.set(program,{subjects:new Set(),courses:new Set(),rows:0})
    const stats=programs.get(program)
    const subjectId=String(r.codigoAsignatura||r.asignaturaUnificada||r.asignatura||'').trim()
    const courseId=String(r.codigoCurso||'').trim()
    if(subjectId)stats.subjects.add(subjectId)
    if(courseId)stats.courses.add(courseId)
    stats.rows++
  }

  const baseByStudentPeriod=new Map()
  for(const [studentKey,programs] of byStudentPeriod){
    const ranked=[...programs.entries()].sort((a,b)=>
      b[1].subjects.size-a[1].subjects.size ||
      b[1].courses.size-a[1].courses.size ||
      b[1].rows-a[1].rows ||
      String(a[0]).localeCompare(String(b[0]),'es')
    )
    if(ranked.length)baseByStudentPeriod.set(studentKey,ranked[0][0])
  }

  return records.map(r=>{
    const programaOriginal=String(r.programa||'').trim()
    const programaBase=baseByStudentPeriod.get(studentPeriodKey(r))||programaOriginal
    return {
      ...r,
      programaOriginal,
      programaBase,
      programa:programaBase
    }
  })
}

function Login({ onLogin }) {
  const [email,setEmail]=useState('')
  const [password,setPassword]=useState('')
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  async function submit(e){
    e.preventDefault(); setBusy(true); setError('')
    const {data,error}=await supabase.auth.signInWithPassword({email,password})
    setBusy(false)
    if(error) return setError('Correo o contraseña incorrectos.')
    onLogin(data.session)
  }
  return <div className="auth-shell">
    <form className="card login-card" onSubmit={submit}>
      <div className="brand-badge">L</div>
      <h1>Alertas Tempranas</h1>
      <p className="muted">Corporación de Educación Superior del Litoral</p>
      <label>Correo institucional</label>
      <input type="email" value={email} onChange={e=>setEmail(e.target.value)} required/>
      <label>Contraseña</label>
      <input type="password" value={password} onChange={e=>setPassword(e.target.value)} required/>
      {error&&<p className="error">{error}</p>}
      <button className="primary" disabled={busy}>{busy?'Ingresando…':'Ingresar'}</button>
    </form>
  </div>
}

function ForcePasswordChange({user,onDone,isRecovery=false}){
  const [password,setPassword]=useState('')
  const [confirm,setConfirm]=useState('')
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  async function submit(e){
    e.preventDefault(); setError('')
    if(password.length<8) return setError('La contraseña debe tener mínimo 8 caracteres.')
    if(password!==confirm) return setError('Las contraseñas no coinciden.')
    setBusy(true)
    const {error:updateError}=await supabase.auth.updateUser({password})
    if(updateError){setBusy(false);return setError(updateError.message)}
    const {error:profileError}=await supabase.from('profiles').update({must_change_password:false}).eq('id',user.id)
    setBusy(false)
    if(profileError) return setError(profileError.message)
    onDone()
  }
  return <div className="auth-shell"><form className="card login-card" onSubmit={submit}>
    <ShieldCheck size={38}/><h2>{isRecovery?'Restablece tu contraseña':'Crea tu contraseña'}</h2>
    <p className="muted">{isRecovery?'Ingresa una nueva contraseña para recuperar tu acceso.':'Debes crear tu contraseña personal antes de continuar.'}</p>
    <label>Nueva contraseña</label><input type="password" value={password} onChange={e=>setPassword(e.target.value)} required/>
    <label>Confirmar contraseña</label><input type="password" value={confirm} onChange={e=>setConfirm(e.target.value)} required/>
    {error&&<p className="error">{error}</p>}
    <button className="primary" disabled={busy}>{busy?'Guardando…':'Guardar y continuar'}</button>
  </form></div>
}

function AdminUsers(){
  const [email,setEmail]=useState(''),[name,setName]=useState(''),[role,setRole]=useState('viewer')
  const [msg,setMsg]=useState(''),[busy,setBusy]=useState(false),[users,setUsers]=useState([]),[loading,setLoading]=useState(true),[actionBusy,setActionBusy]=useState('')
  const [bulkRows,setBulkRows]=useState([])
  const [bulkBusy,setBulkBusy]=useState(false)
  const [bulkMsg,setBulkMsg]=useState('')
  const [bulkResults,setBulkResults]=useState([])

  async function callAdmin(body){
    const {data,error}=await supabase.functions.invoke('create-user',{body})
    if(error){
      let detail=error.message||'No se pudo completar la operación.'
      try{
        const ctx=error.context
        if(ctx?.json){
          const payload=await ctx.json()
          detail=payload?.error||detail
        }else if(ctx instanceof Response){
          const payload=await ctx.clone().json()
          detail=payload?.error||detail
        }
      }catch{}
      throw new Error(detail)
    }
    if(data?.error) throw new Error(data.error)
    return data
  }
  async function loadUsers(){
    setLoading(true)
    try{const data=await callAdmin({action:'list'});setUsers(data?.users||[])}
    catch(err){setMsg(String(err?.message||err))}
    finally{setLoading(false)}
  }
  useEffect(()=>{loadUsers()},[])

  async function createUser(e){
    e.preventDefault();setMsg('');setBusy(true)
    try{
      await callAdmin({action:'create',email,name,role,redirectTo:window.location.origin})
      setMsg('Invitación enviada por correo. El usuario deberá crear su contraseña al ingresar.')
      setEmail('');setName('');setRole('viewer');await loadUsers()
    }catch(err){setMsg(String(err?.message||err))}
    finally{setBusy(false)}
  }
  async function changeRole(userId,nextRole){
    setActionBusy(userId+'role');setMsg('')
    try{await callAdmin({action:'update_role',userId,role:nextRole});setUsers(x=>x.map(u=>u.id===userId?{...u,role:nextRole}:u));setMsg('Rol actualizado correctamente.')}
    catch(err){setMsg(String(err?.message||err))}
    finally{setActionBusy('')}
  }
  async function toggleAccess(u){
    setActionBusy(u.id+'access');setMsg('')
    try{await callAdmin({action:'set_access',userId:u.id,disabled:!u.disabled});setUsers(x=>x.map(v=>v.id===u.id?{...v,disabled:!v.disabled}:v));setMsg(u.disabled?'Acceso reactivado correctamente.':'Acceso desactivado correctamente.')}
    catch(err){setMsg(String(err?.message||err))}
    finally{setActionBusy('')}
  }
  async function resetAccess(u){
    setActionBusy(u.id+'reset');setMsg('')
    try{await callAdmin({action:'reset_access',email:u.email,redirectTo:window.location.origin});setMsg('Se envió el correo para restablecer el acceso a '+u.email+'.')}
    catch(err){setMsg(String(err?.message||err))}
    finally{setActionBusy('')}
  }
  function loadBulkFile(e){
    const file=e.target.files?.[0]
    e.target.value=''
    if(!file)return
    setBulkMsg('')
    const reader=new FileReader()
    reader.onload=()=>{
      try{
        const parsed=parseCSV(String(reader.result||''))
        const rows=parsed.map(r=>({
          name:String(r.nombre||r.name||'').trim(),
          email:String(r.correo||r.email||'').trim(),
          teacherName:String(r.docente||r.teacher_name||r.teacher||r.nombre||'').trim()
        })).filter(r=>r.name||r.email||r.teacherName)
        if(!rows.length)throw new Error('No se encontraron filas. Usa las columnas Nombre, Correo y Docente.')
        setBulkRows(rows)
      }catch(err){setBulkRows([]);setBulkMsg(String(err?.message||err))}
    }
    reader.readAsText(file,'utf-8')
  }
  function downloadTeacherTemplate(){
    const csv='Nombre,Correo,Docente\nNombre del profesor,correo@litoral.edu.co,Nombre exacto como aparece en la columna Docente'
    const blob=new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'})
    const a=document.createElement('a')
    a.href=URL.createObjectURL(blob)
    a.download='plantilla_usuarios_docentes.csv'
    a.click()
    URL.revokeObjectURL(a.href)
  }
  async function createBulkTeachers(){
    if(!bulkRows.length||bulkBusy)return
    setBulkBusy(true);setBulkMsg('');setBulkResults([])
    try{
      const {data,error}=await supabase.functions.invoke('bulk-create-teachers',{
        body:{users:bulkRows,redirectTo:window.location.origin}
      })
      if(error)throw error
      if(data?.error)throw new Error(data.error)
      if(!data || typeof data.created!=='number' || typeof data.failed!=='number' || !Array.isArray(data.results)){
        throw new Error('La función respondió, pero no devolvió el formato esperado. Revisa que bulk-create-teachers tenga desplegado el código actualizado.')
      }
      setBulkResults(data.results)
      setBulkMsg(`Cargue finalizado: ${data.created} usuarios creados y ${data.failed} con novedad.`)
      if(data.created>0)await loadUsers()
    }catch(err){
      setBulkMsg('No se pudo completar el cargue masivo: '+String(err?.message||err))
    }finally{setBulkBusy(false)}
  }
  function status(u){if(u.disabled)return {label:'Desactivado',cls:'off'};if(u.must_change_password)return {label:'Pendiente de activación',cls:'pending'};if(u.last_sign_in_at)return {label:'Activo',cls:'on'};return {label:'Invitado',cls:'invited'}}

  return <div className="admin-stack">
    <section className="card page-card">
      <div className="section-head"><div><h2>Administración de usuarios</h2><p className="muted">Crea usuarios y envía una invitación por correo para que definan su contraseña.</p></div><ShieldCheck/></div>
      <form className="grid-form" onSubmit={createUser}>
        <div><label>Nombre</label><input value={name} onChange={e=>setName(e.target.value)} required/></div>
        <div><label>Correo</label><input type="email" value={email} onChange={e=>setEmail(e.target.value)} required/></div>
        <div><label>Rol</label><StyledSelect value={role} onChange={e=>setRole(e.target.value)}><option value="viewer">Consulta</option><option value="bienestar">Bienestar</option><option value="coordinator">Coordinación</option><option value="admin">Administrador</option></StyledSelect></div>
        <div className="invite-note"><label>Acceso</label><p className="muted">El usuario recibirá un correo de invitación y creará su propia contraseña.</p></div>
        <button className="primary" disabled={busy}>{busy?'Enviando…':'Crear usuario y enviar invitación'}</button>
      </form>
      {msg&&<p className="notice">{msg}</p>}
    </section>
    <section className="card page-card">
      <div className="section-head"><div><h2>Cargue masivo de docentes</h2><p className="muted">Importa un CSV con Nombre, Correo y Docente. El campo Docente debe coincidir con el nombre usado en la fuente académica.</p></div><Users/></div>
      <div style={{display:'flex',gap:10,flexWrap:'wrap',alignItems:'center',marginBottom:14}}>
        <button type="button" className="refresh" onClick={downloadTeacherTemplate}><FileDown size={16}/>Descargar plantilla</button>
        <label className="primary inline" style={{cursor:'pointer'}}>Seleccionar CSV<input type="file" accept=".csv,text/csv" onChange={loadBulkFile} style={{display:'none'}}/></label>
        {bulkRows.length>0&&<button type="button" className="primary inline" onClick={createBulkTeachers} disabled={bulkBusy}>{bulkBusy?'Creando usuarios…':`Crear ${bulkRows.length} usuarios docentes`}</button>}
        {bulkRows.length>0&&<button type="button" className="ghost small" onClick={()=>{setBulkRows([]);setBulkMsg('');setBulkResults([])}} disabled={bulkBusy}>Cancelar</button>}
      </div>
      {bulkRows.length>0&&<div style={{overflowX:'auto'}}>
        <SortableTable className="data-table" rows={bulkRows.slice(0,20)} columns={[
          {key:'name',label:'Nombre'},
          {key:'email',label:'Correo'},
          {key:'teacherName',label:'Docente vinculado'}
        ]}/>
        {bulkRows.length>20&&<p className="muted">Vista previa de 20 de {bulkRows.length} registros.</p>}
      </div>}
      {bulkMsg&&<p className="notice">{bulkMsg}</p>}
      {bulkResults.length>0&&<div style={{overflowX:'auto',marginTop:12}}>
        <SortableTable className="data-table" rows={bulkResults} columns={[
          {key:'email',label:'Correo'},
          {key:'ok',label:'Resultado',sortValue:r=>r.ok?1:0,render:r=><span className={'status-badge '+(r.ok?'on':'off')}>{r.ok?'Creado':'Novedad'}</span>},
          {key:'detail',label:'Detalle',sortValue:r=>r.ok?'Invitación enviada':(r.error||'Sin detalle'),render:r=>r.ok?'Invitación enviada':r.error||'Sin detalle'}
        ]}/>
      </div>}
    </section>
    <section className="card page-card">
      <div className="section-head"><div><h2>Usuarios registrados</h2><p className="muted">Administra roles y accesos sin entrar a Supabase.</p></div><button className="refresh" onClick={loadUsers} disabled={loading}><RefreshCw size={16}/>{loading?'Actualizando…':'Actualizar'}</button></div>
      <div style={{overflowX:'auto'}}>
        <SortableTable
          className="data-table"
          rows={users}
          rowKey={u=>u.id}
          empty={loading?'Cargando usuarios…':'No hay usuarios registrados.'}
          columns={[
            {key:'full_name',label:'Usuario',sortValue:u=>u.full_name||u.email||'',render:u=><><strong>{u.full_name||'Sin nombre'}</strong><div className="muted user-email">{u.email}</div></>},
            {key:'role',label:'Rol',render:u=><StyledSelect className="role-select" value={u.role} disabled={actionBusy===u.id+'role'} onChange={e=>changeRole(u.id,e.target.value)}><option value="viewer">Consulta</option><option value="docente">Docente</option><option value="bienestar">Bienestar</option><option value="coordinator">Coordinación</option><option value="admin">Administrador</option></StyledSelect>},
            {key:'status',label:'Estado',sortValue:u=>status(u).label,render:u=><span className={'status-badge '+status(u).cls}>{status(u).label}</span>},
            {key:'last_sign_in_at',label:'Último ingreso',sortValue:u=>u.last_sign_in_at||'',render:u=>u.last_sign_in_at?new Date(u.last_sign_in_at).toLocaleString('es-CO'):'—'},
            {key:'actions',label:'Acciones',sortable:false,render:u=><div className="user-actions"><button className="ghost small" disabled={actionBusy===u.id+'reset'} onClick={()=>resetAccess(u)}>Restablecer acceso</button><button className={'ghost small '+(u.disabled?'success-action':'danger-action')} disabled={actionBusy===u.id+'access'} onClick={()=>toggleAccess(u)}>{u.disabled?'Reactivar':'Desactivar'}</button></div>}
          ]}
        />
      </div>
    </section>
  </div>
}

function FilterBar({data,filters,setFilters}){
  const uniq=k=>[...new Set(data.map(x=>String(x[k]??'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}))
  const field=(k,label,items)=> <label className="filter-field">{label}<div className="select-wrap"><StyledSelect multiple value={filters[k]} onChange={e=>setFilters({...filters,[k]:e.target.value})}><option value="">Todos</option>{items.map(v=><option key={v} value={v}>{v}</option>)}</StyledSelect></div></label>
  return <div className="filters card">
    <div className="filter-title"><Search size={17}/><b>Filtros</b></div>
    {field('periodo','Periodo',uniq('periodo').filter(x=>['2026-1','2026-2'].includes(x)||!/^2025/.test(x)))}
    {field('programa','Programa',uniq('programa').filter(p=>data.some(r=>String(r.programa||'').trim()===p)))}
    {field('modalidad','Modalidad',uniq('modalidad'))}
    {field('bloque','Bloque',uniq('bloque'))}
    {field('corte','Corte',filters.modalidad.length===1&&normalize(filters.modalidad[0]).includes('presencial')?['1','2','3']:filters.modalidad.length===1&&normalize(filters.modalidad[0]).includes('virtual')?['1','2']:['1','2','3'])}
    {field('docente','Docente',uniq('docente'))}
    <button className="ghost" onClick={()=>setFilters({periodo:[],programa:[],modalidad:[],bloque:[],corte:[],docente:[]})}><FilterX size={16}/>Limpiar</button>
  </div>
}

const groupRows=(data,key)=>Object.values(data.reduce((acc,r)=>{
  const name=r[key]||'Sin información'
  acc[name]??={name,total:0,students:new Set(),riskStudents:new Set()}
  acc[name].total++
  const student=String(r.documento||r.estudiante||'').trim()
  if(student){
    acc[name].students.add(student)
    if(r.perdidoFinal) acc[name].riskStudents.add(student)
  }
  return acc
},{})).map(x=>{
  const students=x.students.size
  const risk=x.riskStudents.size
  return {...x,students,risk,pct:students?Math.round(risk/students*100):0}
}).sort((a,b)=>b.pct-a.pct || b.risk-a.risk)

// Equivalencias académicas explícitas. No fusionar asignaturas solo por palabras comunes.
// Normalización de variantes tipográficas y sufijos de grupo/programa observados en Notas.
// Las equivalencias de contenido se limitan a denominaciones académicas afines conocidas.
const SUBJECT_EQUIVALENCES = {
  // Comunicaciones
  'taller_de_comunicaciones': 'Competencias Comunicativas',
  'competencias_comunicativas': 'Competencias Comunicativas',

  // Electiva I / TIC / Electiva Tecnológica
  'electiva_i': 'Tecnologías de Información y Comunicación',
  'electiva_1': 'Tecnologías de Información y Comunicación',
  'electiva_i_tic': 'Tecnologías de Información y Comunicación',
  'electiva_tecnologica_electiva_i_tic': 'Tecnologías de Información y Comunicación',
  'electiva_tecnologica': 'Tecnologías de Información y Comunicación',
  'tecnologia_de_la_informacion_y_comunicacion': 'Tecnologías de Información y Comunicación',
  'tecnologias_de_informacion_y_comunicacion': 'Tecnologías de Información y Comunicación',
  'tecnologia_de_informacion_y_comunicacion': 'Tecnologías de Información y Comunicación',
  'tecnologias_de_la_informacion_y_comunicacion': 'Tecnologías de Información y Comunicación',

  // Electiva II / Empresarial
  'electiva_ii': 'Electiva Empresarial',
  'electiva_2': 'Electiva Empresarial',
  'electiva_empresarial': 'Electiva Empresarial',

  // Electiva III / Internacionalización
  'electiva_iii': 'Electiva de Internacionalización',
  'electiva_3': 'Electiva de Internacionalización',
  'electiva_internacional': 'Electiva de Internacionalización',
  'electiva_internacionalizacion': 'Electiva de Internacionalización',
  'electiva_de_internacionalizacion': 'Electiva de Internacionalización',

  // Estadística
  'estadistica': 'Estadística',
  'bioestadistica': 'Estadística',
  'estadistica_aplicada_a_la_empresa': 'Estadística',

  // Diseño / Investigación I
  'diseno_proyecto': 'Diseño de Proyectos de Investigación',
  'diseno_proyectos': 'Diseño de Proyectos de Investigación',
  'diseno_de_proyecto': 'Diseño de Proyectos de Investigación',
  'diseno_de_proyectos': 'Diseño de Proyectos de Investigación',
  'diseno_de_proyectos_de_investigacion': 'Diseño de Proyectos de Investigación',
  'diseno_proyectos_de_investigacion': 'Diseño de Proyectos de Investigación',
  'investigacion_i': 'Diseño de Proyectos de Investigación',
  'catedra_litoralista_para_la_paz': 'Cátedra Litoralista',
  'catedra_litoralista': 'Cátedra Litoralista',
  'catedra_de_transformacion_social': 'Cátedra de Transformación Social',
  'catedra_transformacion_social': 'Cátedra de Transformación Social',
  'matematicas_basicas': 'Matemática Básica',
  'matematica_basica': 'Matemática Básica',
  'practicas': 'Prácticas Empresariales',
  'practica_empresarial': 'Prácticas Empresariales',
  'practicas_empresariales': 'Prácticas Empresariales',
  'cadena_de_suministros': 'Cadena de Suministros',
  'cadena_de_suministro': 'Cadena de Suministros',
  'sistema_de_gestion_de_calidad': 'Sistema de Gestión de Calidad',
  'sistemas_de_gestion_de_calidad': 'Sistema de Gestión de Calidad',
  'manejo_de_almacenes_e_inventarios': 'Manejo de Almacenes e Inventarios',
  'fundamentos_de_administracion': 'Fundamentos de Administración',
  'fundamentos_de_mercadeo': 'Fundamentos de Marketing',
  'fundamentos_de_marketing': 'Fundamentos de Marketing',
  'contabiidad_general': 'Contabilidad General',
  'contabilidad_general': 'Contabilidad General',
  'costos_y_presupuestos': 'Costos y Presupuestos',
  'costos_y_presupuesto': 'Costos y Presupuestos',
  'catedra_de_sostenibilidad': 'Cátedra de Sostenibilidad',
  'catedra_sostenibilidad': 'Cátedra de Sostenibilidad',
  'catedra_de_emprendimiento': 'Emprendimiento',
  'emprendimiento': 'Emprendimiento',
  'seminario_marca_branding': 'Seminario Marca - Branding'
}
function subjectBaseName(name){
  return String(name||'').trim()
    .replace(/^[.*·•\\s\\-_–—]+/u,'')
    .replace(/\\s*[\\-_–—]\\s*(?:TP[A-Z0-9]+|TL[A-Z0-9]+|MKTD|TPSST)\\s*$/iu,'')
    .replace(/\\s+(?:TP[A-Z0-9]+|TL[A-Z0-9]+|MKTD|TPSST)\\s*$/iu,'')
    .replace(/\\s+/gu,' ').trim()
}
function subjectGroupName(name){
  const original=subjectBaseName(name)
  const key=normalize(original)

  // Reglas académicas confirmadas por coordinación.
  // Se evalúan antes del catálogo exacto para absorber denominaciones compuestas
  // y variantes con nombres dobles, sufijos o aclaraciones entre guiones.

  // Electiva III = Electiva de Internacionalización
  if(
    key==='electiva_iii' ||
    key==='electiva_3' ||
    key.includes('electiva_iii') ||
    key.includes('electiva_internacional') ||
    key.includes('electiva_de_internacionalizacion') ||
    key.includes('electiva_internacionalizacion')
  ) return 'Electiva de Internacionalización'

  // Electiva II = Electiva Empresarial
  if(
    key==='electiva_ii' ||
    key==='electiva_2' ||
    key.includes('electiva_ii') ||
    key.includes('electiva_empresarial')
  ) return 'Electiva Empresarial'

  // Electiva I = Electiva Tecnológica = Tecnología de Información y Comunicación
  if(
    key==='electiva_i' ||
    key==='electiva_1' ||
    key.includes('electiva_tecnologica') ||
    key.includes('tecnologia_de_la_informacion_y_comunicacion') ||
    key.includes('tecnologia_de_informacion_y_comunicacion') ||
    key.includes('tecnologias_de_informacion_y_comunicacion') ||
    key.includes('tecnologias_de_la_informacion_y_comunicacion')
  ) return 'Tecnologías de Información y Comunicación'

  // Taller de Comunicaciones = Competencias Comunicativas
  if(
    key.includes('taller_de_comunicaciones') ||
    key.includes('competencias_comunicativas')
  ) return 'Competencias Comunicativas'

  // Estadística = Bioestadística = Estadística aplicada a la empresa
  if(
    key==='estadistica' ||
    key.includes('bioestadistica') ||
    key.includes('estadistica_aplicada_a_la_empresa')
  ) return 'Estadística'

  // Diseño de Proyecto = Diseño de Proyectos de Investigación = Investigación I
  if(
    key==='diseno_proyecto' ||
    key==='diseno_proyectos' ||
    key==='diseno_de_proyecto' ||
    key==='diseno_de_proyectos' ||
    key.includes('diseno_de_proyectos_de_investigacion') ||
    key.includes('diseno_proyectos_de_investigacion') ||
    key==='investigacion_i'
  ) return 'Diseño de Proyectos de Investigación'

  // Todas las variantes de Cátedra Litoralista se agrupan.
  if(key.includes('catedra_litoralista')) return 'Cátedra Litoralista'

  return SUBJECT_EQUIVALENCES[key] || original || 'Sin información'
}
function groupSubjects(data){
  const groups=new Map()
  for(const r of data){
    const name=subjectGroupName(r.asignatura)
    const key=normalize(name)
    if(!groups.has(key))groups.set(key,{name,total:0,risk:0,students:new Set(),variants:new Set(),riskStudents:new Set()})
    const g=groups.get(key)
    g.total++
    if(r.perdidoFinal)g.risk++
    const student=String(r.documento||r.estudiante||'').trim()
    if(student){g.students.add(student);if(r.perdidoFinal)g.riskStudents.add(student)}
    if(r.asignatura)g.variants.add(r.asignatura)
  }
  return [...groups.values()].map(g=>{
    const students=g.students.size
    const riskStudents=g.riskStudents.size
    return {
      name:g.name,total:g.total,risk:g.risk,students,riskStudents,
      variants:[...g.variants].sort((a,b)=>a.localeCompare(b,'es')).join(' · '),
      pct:students?Math.round(riskStudents/students*100):0
    }
  }).sort((a,b)=>b.pct-a.pct || b.riskStudents-a.riskStudents || a.name.localeCompare(b.name,'es'))
}

function SimpleTable({columns,rows,empty='No hay información para mostrar.'}){
  return <SortableTable columns={columns} rows={rows} empty={empty}/>
}

function Dashboard({profile}){
  const [tab,setTab]=useState('inicio')
  const [data,setData]=useState([])
  const [loading,setLoading]=useState(true)
  const [dataError,setDataError]=useState('')
  const [updated,setUpdated]=useState(null)
  const [followups,setFollowups]=useState({})
  const [followupError,setFollowupError]=useState('')
  const [editingFollowup,setEditingFollowup]=useState(null)
  const [savingFollowup,setSavingFollowup]=useState(false)
  const [deletingFollowup,setDeletingFollowup]=useState('')
  const [followupNotice,setFollowupNotice]=useState('')
  const [teacherObservations,setTeacherObservations]=useState({})
  const [editingTeacherObservation,setEditingTeacherObservation]=useState(null)
  const [savingTeacherObservation,setSavingTeacherObservation]=useState(false)
  const deleteFollowupLock=useRef(false)
  const [filters,setFilters]=useState({periodo:[],programa:[],modalidad:[],bloque:[],corte:[],docente:[]})
  const [studentStatus,setStudentStatus]=useState('todos')
  const [studentSearch,setStudentSearch]=useState('')
  const [studentSort,setStudentSort]=useState('alfabetico')
  const [programSort,setProgramSort]=useState('riesgo_desc')
  const [teacherSort,setTeacherSort]=useState('riesgo_desc')
  const [selectedTeacher,setSelectedTeacher]=useState('')
  const [subjectSort,setSubjectSort]=useState('riesgo_desc')
  const [bienestarSearch,setBienestarSearch]=useState('')
  const [pendingNotesSearch,setPendingNotesSearch]=useState('')
  const [pendingProgram,setPendingProgram]=useState('')
  const [pendingTeacher,setPendingTeacher]=useState('')
  const [riskChartModality,setRiskChartModality]=useState('')
  const [riskChartBlock,setRiskChartBlock]=useState('')
  const [riskChartMetric,setRiskChartMetric]=useState('pct')
  const [riskChartHover,setRiskChartHover]=useState(null)

  async function loadData(){
    setLoading(true);setDataError('')
    try{
      let parsed=[]; let lastError=''
      for(const url of SHEET_CSV_URLS){
        try{
          const res=await fetch(url,{cache:'no-store'})
          if(!res.ok) throw new Error(`HTTP ${res.status}`)
          const text=await res.text()
          if(text.trim().startsWith('<!DOCTYPE')||text.includes('<html')) throw new Error('respuesta HTML')
          const candidate=assignBasePrograms(applyCutRiskRules(parseCSV(text).map(normalizeRecord)))
          if(candidate.length >= 1000){ parsed=candidate; break }
          if(candidate.length){ lastError=`La fuente devolvió solo ${candidate.length} registros; se esperaba la pestaña completa de Notas. No se utilizará una hoja parcial.`; continue }
          lastError='La hoja respondió, pero no devolvió filas de datos.'
        }catch(e){ lastError=e.message }
      }
      if(!parsed.length) throw new Error(lastError||'No fue posible leer Google Sheets.')
      setData(parsed);setUpdated(new Date())
    }catch(err){
      setData([])
      setDataError(`No se pudieron cargar los datos: ${err.message}`)
    }finally{setLoading(false)}
  }
  useEffect(()=>{loadData()},[])
  async function loadFollowups(){
    const {data:rows,error}=await supabase.from('student_followups').select('student_key,estado,observaciones')
    if(error){setFollowupError('No se pudieron consultar los seguimientos: '+error.message);return}
    setFollowupError('')
    setFollowups(Object.fromEntries((rows||[]).map(r=>[r.student_key,r])))
  }
  useEffect(()=>{loadFollowups()},[])
  async function loadTeacherObservations(){
    const {data:rows,error}=await supabase.from('teacher_student_observations').select('teacher_id,student_key,observations,updated_at')
    if(error){
      if(profile?.role==='docente')setFollowupError('No se pudieron consultar las observaciones docentes: '+error.message)
      return
    }
    const own=(rows||[]).filter(r=>profile?.role!=='docente'||r.teacher_id===profile?.id)
    setTeacherObservations(Object.fromEntries(own.map(r=>[r.student_key,r])))
  }
  useEffect(()=>{loadTeacherObservations()},[profile?.id,profile?.role])
  const canEditFollowups=['admin','bienestar','coordinator'].includes(profile?.role)
  const canEditTeacherObservations=profile?.role==='docente'
  function followupKey(r){return String(r.documento||r.estudiante||'').trim()}
  async function saveFollowup(e){
    e.preventDefault()
    if(!editingFollowup||!canEditFollowups||deleteFollowupLock.current)return
    setSavingFollowup(true);setFollowupError('');setFollowupNotice('')
    const payload={student_key:editingFollowup.key,estado:editingFollowup.estado,observaciones:editingFollowup.observaciones,updated_by:profile.id,updated_at:new Date().toISOString()}
    const {error}=await supabase.from('student_followups').upsert(payload,{onConflict:'student_key'})
    setSavingFollowup(false)
    if(error){setFollowupError('No se pudo guardar: '+error.message);return}
    setFollowups(old=>({...old,[payload.student_key]:payload}))
    setEditingFollowup(null)
  }

  async function saveTeacherObservation(e){
    e.preventDefault()
    if(!editingTeacherObservation||!canEditTeacherObservations||savingTeacherObservation)return
    setSavingTeacherObservation(true);setFollowupError('');setFollowupNotice('')
    const payload={
      teacher_id:profile.id,
      student_key:editingTeacherObservation.key,
      observations:editingTeacherObservation.observations,
      updated_at:new Date().toISOString()
    }
    const {error}=await supabase.from('teacher_student_observations').upsert(payload,{onConflict:'teacher_id,student_key'})
    setSavingTeacherObservation(false)
    if(error){setFollowupError('No se pudo guardar la observación: '+error.message);return}
    setTeacherObservations(old=>({...old,[payload.student_key]:payload}))
    setEditingTeacherObservation(null)
    setFollowupNotice('Observación docente guardada correctamente.')
  }

  async function deleteFollowup(row){
    // Solo se elimina el seguimiento guardado de este estudiante, nunca notas o matrículas.
    const key=followupKey(row)
    if(!canEditFollowups||savingFollowup||deleteFollowupLock.current||!key)return
    if(!Object.prototype.hasOwnProperty.call(followups,key))return
    deleteFollowupLock.current=true
    setDeletingFollowup(key);setFollowupError('');setFollowupNotice('')
    try{
      const {data:saved,error:readError}=await supabase
        .from('student_followups')
        .select('student_key,estado,observaciones,updated_at')
        .eq('student_key',key)
        .maybeSingle()
      if(readError)throw readError
      if(!saved)throw new Error('No se encontró un seguimiento guardado. Recarga la página para actualizar el listado.')
      const confirmed=window.confirm(
        `¿Eliminar el seguimiento de ${row.estudiante||'este estudiante'}?\nIdentificación: ${key}\nEstado guardado: ${saved.estado}\n\nSe eliminarán el estado y las observaciones del seguimiento actual. Esta acción no se puede deshacer desde el panel. Una vez habilitado el historial en Supabase, se conserva allí el registro de esta eliminación.\n\nEl estudiante, sus notas y los datos de Google Sheets NO se eliminarán.`
      )
      if(!confirmed)return
      // La fecha impide borrar una versión que otra persona haya modificado mientras se confirma.
      let request=supabase.from('student_followups').delete().eq('student_key',key)
      request=saved.updated_at===null
        ? request.is('updated_at',null)
        : request.eq('updated_at',saved.updated_at)
      const {data:deleted,error}=await request.select('student_key')
      if(error)throw error
      if(!Array.isArray(deleted)||deleted.length!==1||deleted[0].student_key!==key){
        throw new Error('No se eliminó ningún seguimiento. Puede que el registro haya cambiado o falte habilitar el permiso de eliminación en Supabase. Recarga el listado antes de reintentar.')
      }
      setFollowups(previous=>{
        const next={...previous}
        delete next[key]
        return next
      })
      setEditingFollowup(previous=>previous?.key===key?null:previous)
      setFollowupNotice('Seguimiento eliminado correctamente. El estudiante y sus notas se conservan. Cualquier dato de seguimiento de la hoja de origen permanece sin cambios.')
    }catch(error){
      const detail=error?.code==='42501'
        ? 'Falta permiso para eliminar seguimientos. Verifica la política de eliminación en Supabase.'
        : String(error?.message||'No se pudo completar la eliminación.')
      setFollowupError('No se pudo eliminar: '+detail)
    }finally{
      deleteFollowupLock.current=false
      setDeletingFollowup('')
    }
  }

  async function logout(){await supabase.auth.signOut()}

  const programCode=value=>String(value||'').trim().match(/^[0-9]{5,6}(?=[ ]*[-–])/u)?.[0]||''
  const scopedData=useMemo(()=>{
    if(profile?.role!=='docente')return data
    const teacherName=String(profile?.teacher_name||profile?.full_name||'').trim()
    if(!teacherName)return []
    return data.filter(r=>normalize(r.docente)===normalize(teacherName))
  },[data,profile?.role,profile?.teacher_name,profile?.full_name])

  const filtered=useMemo(()=>scopedData.filter(r=>Object.entries(filters).every(([k,v])=>{
    const selected=Array.isArray(v)?v.filter(Boolean):String(v||'').trim()?[String(v).trim()]:[]
    if(!selected.length)return true
    if(k==='programa'){
      const recordCode=programCode(r.programa)
      return selected.some(item=>{
        const selectedCode=programCode(item)
        if(selectedCode&&recordCode)return selectedCode===recordCode
        return String(r.programa||'').trim()===String(item).trim()
      })
    }
    const recordValue=String(r[k]||'').trim()
    return selected.some(item=>recordValue===String(item).trim())
  })),[scopedData,filters])
  const reportable=filtered.filter(r=>!r.sinReporte)
  const finalRows=filtered.filter(r=>r.esResultadoFinal && r.notaFinalValida)
  const totalStudents=new Set(filtered.map(r=>r.documento||r.estudiante).filter(Boolean))
  const uniqueStudents=new Set(finalRows.map(r=>r.documento||r.estudiante).filter(Boolean))
  const riskStudents=new Set(finalRows.filter(r=>r.perdidoFinal).map(r=>r.documento||r.estudiante).filter(Boolean))
  const programs=new Set(finalRows.map(r=>r.programa).filter(Boolean))
  const programRows=groupRows(finalRows,'programa')
  const teacherRows=groupRows(finalRows,'docente')
  const subjectRows=groupSubjects(finalRows)
  const riskRows=finalRows.filter(r=>r.perdidoFinal)
  const riskStudentSummary=Object.values(riskRows.reduce((acc,r)=>{
    const key=String(r.documento||r.estudiante||'').trim()
    if(!key)return acc
    if(!acc[key])acc[key]={estudiante:r.estudiante,programa:r.programa,subjects:new Set()}
    if(!acc[key].programa && r.programa)acc[key].programa=r.programa
    if(r.asignatura)acc[key].subjects.add(subjectGroupName(r.asignatura))
    return acc
  },{})).map(r=>({...r,asignaturasEnRiesgo:r.subjects.size}))
    .sort((a,b)=>b.asignaturasEnRiesgo-a.asignaturasEnRiesgo || String(a.estudiante).localeCompare(String(b.estudiante),'es'))
  const riskSubjectDistribution=(()=>{
    const counts=riskStudentSummary.reduce((acc,r)=>{
      const n=Number(r.asignaturasEnRiesgo||0)
      if(n>0)acc[n]=(acc[n]||0)+1
      return acc
    },{})
    const maxCount=Math.max(0,...Object.keys(counts).map(Number))
    return Array.from({length:maxCount},(_,i)=>{
      const asignaturas=maxCount-i
      return {asignaturas,estudiantes:counts[asignaturas]||0}
    })
  })()
  const riskPct=uniqueStudents.size?Math.round(riskStudents.size/uniqueStudents.size*100):0
  const sortedProgramRows=[...programRows].sort((a,b)=>programSort==='alfabetico'
    ?String(a.name).localeCompare(String(b.name),'es')
    :b.risk-a.risk || String(a.name).localeCompare(String(b.name),'es'))
  const sortedTeacherRows=[...teacherRows].sort((a,b)=>teacherSort==='alfabetico'
    ?String(a.name).localeCompare(String(b.name),'es')
    :b.risk-a.risk || String(a.name).localeCompare(String(b.name),'es'))
  const selectedTeacherRows=selectedTeacher?filtered.filter(r=>String(r.docente||'').trim()===selectedTeacher):[]
  const sortedSubjectRows=[...subjectRows].sort((a,b)=>subjectSort==='alfabetico'
    ?String(a.name).localeCompare(String(b.name),'es')
    :b.riskStudents-a.riskStudents || String(a.name).localeCompare(String(b.name),'es'))
  const topRiskPrograms=[...programRows].sort((a,b)=>b.risk-a.risk).slice(0,6)
  const riskChartRows=reportable.filter(r=>{
    if(riskChartModality && normalize(r.modalidad)!==normalize(riskChartModality))return false
    if(riskChartBlock && String(r.bloque||'').trim()!==riskChartBlock)return false
    return true
  })
  const cutStats=Object.values(riskChartRows.reduce((acc,r)=>{
    const virtual=normalize(r.modalidad).includes('virtual')
    const modalityLabel=virtual?'Virtual':'Presencial'
    const blockLabel=virtual?(r.bloque||'Sin bloque'):''
    const cutLabel=r.corte||'Sin corte'
    const key=[modalityLabel,blockLabel,cutLabel].join('||')
    if(!acc[key]) acc[key]={modalidad:modalityLabel,bloque:blockLabel,corte:cutLabel,students:new Set(),risk:new Set()}
    const id=r.documento||r.estudiante
    if(id){acc[key].students.add(id);if(r.enRiesgo)acc[key].risk.add(id)}
    return acc
  },{})).map(x=>({
    ...x,
    name:x.modalidad==='Virtual'?('B'+x.bloque+' · C'+x.corte):('Corte '+x.corte),
    fullName:x.modalidad==='Virtual'?('Virtual · Bloque '+x.bloque+' · Corte '+x.corte):('Presencial · Corte '+x.corte),
    total:x.students.size,
    risk:x.risk.size,
    pct:x.students.size?Math.round(x.risk.size/x.students.size*100):0
  })).sort((a,b)=>{
    const ma=a.modalidad==='Presencial'?0:1, mb=b.modalidad==='Presencial'?0:1
    if(ma!==mb)return ma-mb
    const ba=Number(a.bloque||0), bb=Number(b.bloque||0)
    if(ba!==bb)return ba-bb
    return Number(a.corte||0)-Number(b.corte||0)
  })
  const riskChartBlocks=[...new Set(reportable.filter(r=>normalize(r.modalidad).includes('virtual')).map(r=>String(r.bloque||'').trim()).filter(Boolean))].sort((a,b)=>Number(a)-Number(b))
  const riskChartMax=Math.max(1,...cutStats.map(x=>riskChartMetric==='pct'?100:x.risk))
  const riskChartCuts=[...new Set(cutStats.map(x=>String(x.corte||'')))].sort((a,b)=>Number(a)-Number(b))
  const riskChartSeries=Object.values(cutStats.reduce((acc,x)=>{
    const key=x.modalidad==='Virtual'?'Virtual · Bloque '+x.bloque:'Presencial'
    if(!acc[key])acc[key]={key,label:key,items:{}}
    acc[key].items[String(x.corte)]=x
    return acc
  },{}))
  const riskSeriesPalette=['#5B55D9','#78C5D6','#8B7BE8','#E96F91','#51598F','#553783']
  const riskChartSeriesDraw=riskChartSeries.map((series,seriesIndex)=>{
    const points=riskChartCuts.map((cut,i)=>{
      const item=series.items[cut]
      if(!item)return null
      const px=riskChartCuts.length===1?480:95+i*(770/Math.max(1,riskChartCuts.length-1))
      const value=riskChartMetric==='pct'?item.pct:item.risk
      const py=250-(value/riskChartMax)*208
      return {px,py,item,cut}
    }).filter(Boolean)
    const path=smoothSvgPath(points.map(p=>[p.px,p.py]))
    const area=points.length>1?(path+' L '+points[points.length-1].px+' 250 L '+points[0].px+' 250 Z'):''
    return {...series,points,path,area,color:riskSeriesPalette[seriesIndex%riskSeriesPalette.length]}
  })
  const riskChartDisplay=riskChartHover!==null?{
    cut:riskChartCuts[riskChartHover],
    series:riskChartSeriesDraw.map(s=>({label:s.label,color:s.color,item:s.items[riskChartCuts[riskChartHover]]})).filter(x=>x.item)
  }:null


  const studentRows=Object.values(filtered.reduce((acc,r)=>{
    const key=String(r.documento||r.estudiante||'').trim()
    if(!key)return acc
    if(!acc[key])acc[key]={key,estudiante:r.estudiante,documento:r.documento,programa:r.programa,modalidad:r.modalidad,perdidas:new Set(),tieneReporte:false}
    const student=acc[key]
    if(!student.programa && r.programa)student.programa=r.programa
    if(!student.modalidad && r.modalidad)student.modalidad=r.modalidad
    if(r.esResultadoFinal && r.notaFinalValida){
      student.tieneReporte=true
      if(r.perdidoFinal && r.asignatura)student.perdidas.add(subjectGroupName(r.asignatura))
    }
    return acc
  },{})).map(r=>({...r,asignaturasPerdidas:r.perdidas.size,detallePerdidas:[...r.perdidas].join(', ')}))
    .sort((a,b)=>String(a.estudiante).localeCompare(String(b.estudiante),'es'))
  const visibleStudentRows=studentRows.filter(r=>{
    if(studentStatus==='perdidas' && r.asignaturasPerdidas===0)return false
    if(studentStatus==='sin_perdidas' && (r.asignaturasPerdidas>0 || !r.tieneReporte))return false
    if(studentStatus==='pendientes' && r.tieneReporte)return false
    const query=normalize(studentSearch)
    return !query || normalize(r.estudiante).includes(query) || normalize(r.documento).includes(query)
  }).sort((a,b)=>{
    if(studentSort==='perdidas_desc'){
      return b.asignaturasPerdidas-a.asignaturasPerdidas || String(a.estudiante).localeCompare(String(b.estudiante),'es')
    }
    return String(a.estudiante).localeCompare(String(b.estudiante),'es')
  })

  // Para notas pendientes se toma solamente el estado académico más reciente
  // de cada estudiante + programa + asignatura + bloque. Así, un registro de
  // Corte 2 reemplaza la alerta histórica del Corte 1 para esa misma asignatura.
  const academicProgressKey=r=>[
    String(r.documento||r.estudiante||'').trim(),
    String(r.programaOriginal||r.programa||'').trim(),
    normalize(r.asignaturaUnificada||subjectGroupName(r.asignatura)||''),
    normalize(r.modalidad||''),
    String(r.bloque||'').trim()
  ].join('||')

  const latestAcademicProgress=new Map()
  for(const r of data){
    const key=academicProgressKey(r)
    const current=latestAcademicProgress.get(key)
    if(!current){
      latestAcademicProgress.set(key,r)
      continue
    }
    const currentCut=Number(current.corte||0)
    const nextCut=Number(r.corte||0)
    const currentPct=Number(current.porcentaje||0)
    const nextPct=Number(r.porcentaje||0)
    if(nextCut>currentCut || (nextCut===currentCut && nextPct>currentPct)){
      latestAcademicProgress.set(key,r)
    }
  }

  // Las notas pendientes se consultan únicamente cuando el usuario selecciona
  // un periodo. Sin filtro de periodo no se mezclan pendientes históricos.
  const pendingNotesRows=filters.periodo.length ? filtered
    .filter(r=>latestAcademicProgress.get(academicProgressKey(r))===r)
    .map(r=>{
      const esperado=expectedEvaluationPercentage(r)
      const pendiente=esperado!==null && Number(r.porcentaje||0)<esperado
      return {...r,porcentajeEsperado:esperado,porcentajeFaltante:esperado===null?null:Math.max(0,esperado-Number(r.porcentaje||0)),pendiente}
    })
    .filter(r=>r.pendiente) : []

  const currentAcademicRows=(filters.periodo.length?filtered:finalRows).filter(r=>latestAcademicProgress.get(academicProgressKey(r))===r)
  const currentCompleteRows=currentAcademicRows.filter(r=>{
    const esperado=expectedEvaluationPercentage(r)
    return esperado!==null && Number(r.porcentaje||0)>=esperado
  })

  const selectedTeacherPendingRows=selectedTeacher?pendingNotesRows.filter(r=>String(r.docente||'').trim()===selectedTeacher):[]

  const pendingPrograms=[...new Set(pendingNotesRows.map(r=>r.programa).filter(Boolean))].sort((a,b)=>String(a).localeCompare(String(b),'es'))
  const pendingTeachers=[...new Set(pendingNotesRows.map(r=>r.docente).filter(Boolean))].sort((a,b)=>String(a).localeCompare(String(b),'es'))

  const visiblePendingNotesRows=pendingNotesRows.filter(r=>{
    if(pendingProgram && String(r.programa||'').trim()!==pendingProgram)return false
    if(pendingTeacher && String(r.docente||'').trim()!==pendingTeacher)return false
    const query=normalize(pendingNotesSearch)
    if(!query)return true
    return [r.estudiante,r.documento,r.programa,r.asignaturaUnificada||subjectGroupName(r.asignatura),r.asignatura,r.docente]
      .some(v=>normalize(v).includes(query))
  })

  const pendingStudents=new Set(visiblePendingNotesRows.map(r=>r.documento||r.estudiante).filter(Boolean))

  const pendingTeacherSummary=Object.values(pendingNotesRows.reduce((acc,r)=>{
    const teacher=String(r.docente||'Sin docente').trim()||'Sin docente'
    if(!acc[teacher])acc[teacher]={docente:teacher,pendientes:0}
    acc[teacher].pendientes+=1
    return acc
  },{})).sort((a,b)=>b.pendientes-a.pendientes || a.docente.localeCompare(b.docente,'es'))

  function downloadPendingNotes(){
    const headers=['Estudiante','Identificación','Programa','Modalidad','Bloque','Corte','Asignatura','Docente','% cargado','% esperado','% faltante','Promedio evaluación']
    const lines=[headers,...visiblePendingNotesRows.map(r=>[
      r.estudiante,r.documento,r.programa,r.modalidad,r.bloque,r.corte,r.asignaturaUnificada||subjectGroupName(r.asignatura),r.docente,
      r.porcentaje,r.porcentajeEsperado,r.porcentajeFaltante,r.promedio
    ])]
    const csv=lines.map(row=>row.map(v=>`"${String(v??'').replace(/"/g,'""')}"`).join(',')).join('\n')
    const blob=new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'})
    const a=document.createElement('a')
    a.href=URL.createObjectURL(blob)
    a.download='notas-pendientes.csv'
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const bienestarRows=Object.values(filtered.reduce((acc,r)=>{
    const key=r.documento||r.estudiante||`${r.programa}-${r.asignatura}`
    if(!acc[key]) acc[key]={...r,subjects:new Set(),teachers:new Set()}
    if(r.asignatura) acc[key].subjects.add(r.asignaturaUnificada||subjectGroupName(r.asignatura))
    if(r.docente) acc[key].teachers.add(r.docente)
    return acc
  },{})).map(r=>({...r,asignaturas:[...r.subjects].join(', '),docentes:[...r.teachers].join(', '),estadoBienestar:followups[followupKey(r)]?.estado||r.estadoBienestar||'Sin seguimiento',observaciones:followups[followupKey(r)]?.observaciones||r.observaciones||'',observacionDocente:teacherObservations[followupKey(r)]?.observations||''}))

  const visibleBienestarRows=bienestarRows.filter(r=>{
    const query=normalize(bienestarSearch)
    return !query || normalize(r.estudiante).includes(query) || normalize(r.documento).includes(query)
  })

  function downloadBienestar(){
    const headers=['Estudiante','Documento','Programa','Modalidad','Asignaturas','Estado bienestar','Observaciones']
    const lines=[headers,...visibleBienestarRows.map(r=>[r.estudiante,r.documento,r.programa,r.modalidad,r.asignaturas,r.estadoBienestar,r.observaciones])]
    const csv=lines.map(row=>row.map(v=>`"${String(v??'').replace(/"/g,'""')}"`).join(',')).join('\n')
    const blob=new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'})
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='seguimiento-bienestar.csv';a.click();URL.revokeObjectURL(a.href)
  }

  const menu=profile?.role==='docente'
    ?[
      ['inicio','Inicio',LayoutDashboard],
      ['estudiantes','Estudiantes',Users],
      ['asignaturas','Asignaturas',BookOpen],
      ['notas-pendientes','Notas pendientes',AlertTriangle],
      ['bienestar','Observaciones',HeartHandshake]
    ]
    :[
      ['inicio','Inicio',LayoutDashboard],
      ['estudiantes','Estudiantes',Users],
      ['programas','Programas',GraduationCap],
      ['informe-academico','Informe Académico',BarChart3],
      ['etdh','ETDH',GraduationCap],
      ['docentes','Docentes',UserRound],
      ['asignaturas','Asignaturas',BookOpen],
      ['notas-pendientes','Notas pendientes',AlertTriangle],
      ['bienestar','Bienestar',HeartHandshake],
      ['fuente','Fuente de datos',Database]
    ]
  if(profile?.role==='admin') menu.push(['usuarios','Usuarios',Users])

  return <div className="app-shell">
    <aside>
      <div className="brand"><div className="brand-mark">L</div><div><h2>La Litoral</h2><p>Alertas Tempranas</p></div></div>
      <nav>{menu.map(([id,label,Icon])=><button key={id} className={tab===id?'active':''} onClick={()=>setTab(id)}><Icon size={18}/>{label}</button>)}</nav>
      <div className="aside-user"><span>{profile?.full_name||profile?.email||'Usuario'}</span><small>{profile?.role||'consulta'}</small></div>
      <button className="logout" onClick={logout}><LogOut size={18}/>Cerrar sesión</button>
    </aside>

    <main>
      {!['usuarios','etdh'].includes(tab)&&<FilterBar data={scopedData} filters={filters} setFilters={setFilters}/>} 
      {loading&&<div className="banner info">Actualizando información desde Google Sheets…</div>}
      {dataError&&<div className="banner danger"><AlertTriangle size={18}/><span>{dataError} Verifica que la hoja permita acceso mediante enlace.</span><button onClick={loadData}>Reintentar</button></div>}
      {profile?.role==='docente'&&!profile?.teacher_name&&<div className="banner danger"><AlertTriangle size={18}/><span>Tu usuario docente no tiene un profesor vinculado. Solicita al administrador asociar tu cuenta con el nombre usado en la columna Docente.</span></div>}

      {tab==='inicio'&&<>
        <div className="page-title"><div><h1>Panel de Alertas Tempranas</h1><p>Seguimiento académico · Periodo {filters.periodo.length===0?'Todos':filters.periodo.length===1?filters.periodo[0]:filters.periodo.length+' seleccionados'}</p></div><button className="refresh" onClick={loadData}><RefreshCw size={17}/>Actualizar</button></div>
        <div className="stats">
          <div className="card stat"><span>Estudiantes</span><strong>{totalStudents.size}</strong><small>estudiantes únicos en el filtro actual</small></div>
          <div className="card stat risk"><span>Perdieron asignaturas</span><strong>{riskStudents.size}</strong><small>{uniqueStudents.size?Math.round(riskStudents.size/uniqueStudents.size*100):0}% de estudiantes con resultado final</small></div>
          <div className="card stat"><span>Programas</span><strong>{programs.size}</strong><small>en el filtro actual</small></div>
          <div className="card stat"><span>Registros definitivos</span><strong>{currentCompleteRows.length}</strong><small>{pendingNotesRows.length} notas pendientes actuales</small></div>
        </div>
        <div className="analytics-grid">
          <section className="card page-card analytics-card">
            <div className="section-head"><div><h2>Pérdidas finales por programa</h2><p className="muted">Estudiantes con al menos una asignatura perdida · máximo 6</p></div></div>
            {topRiskPrograms.length?<div className="bar-chart">{topRiskPrograms.map((p,i)=><div className="bar-chart-row" key={p.name}><div className="bar-label" title={p.name}>{p.name.replace(/^\\d+\\s*-\\s*/, '')}</div><div className="bar-track"><div className="bar-fill" style={{width:`${p.risk/Math.max(...topRiskPrograms.map(x=>x.risk),1)*100}%`,background:['#9279e5','#f3a36d','#79c7d8','#b58ae7','#9cd18f','#e58cae'][i]}}/></div><strong>{p.risk}</strong></div>)}</div>:<p className="muted">No hay pérdidas finales para los filtros seleccionados.</p>}
          </section>
          <section className="card page-card analytics-card">
            <div className="section-head"><div><h2>Resultado académico final</h2><p className="muted">Estudiantes únicos con asignaturas calificadas al 100 %</p></div></div>
            <div className="donut-layout"><div className="risk-donut" style={{background:`conic-gradient(#9279e5 0 ${riskPct}%, #eae6f4 ${riskPct}% 100%)`}}><div><strong>{riskPct}%</strong><span>Con pérdidas</span></div></div><div className="donut-legend"><div><i style={{background:'#9279e5'}}/>Con pérdidas <strong>{riskStudents.size}</strong></div><div><i style={{background:'#eae6f4'}}/>Sin pérdidas <strong>{Math.max(0,uniqueStudents.size-riskStudents.size)}</strong></div></div></div>
          </section>
          <section className="card page-card analytics-card analytics-wide">
            <div className="section-head risk-chart-head">
              <div><h2>Riesgo por bloque y corte</h2><p className="muted">Comparativo interactivo de estudiantes únicos en riesgo. Usa los filtros para explorar cada grupo.</p></div>
              <div className="risk-chart-controls">
                <label>Modalidad
                  <StyledSelect value={riskChartModality} onChange={e=>{setRiskChartModality(e.target.value);setRiskChartBlock('');setRiskChartHover(null)}}>
                    <option value="">Todas</option><option value="Presencial">Presencial</option><option value="Virtual">Virtual</option>
                  </StyledSelect>
                </label>
                <label>Bloque
                  <StyledSelect value={riskChartBlock} disabled={riskChartModality==='Presencial'} onChange={e=>{setRiskChartBlock(e.target.value);setRiskChartHover(null)}}>
                    <option value="">Todos</option>{riskChartBlocks.map(b=><option key={b} value={b}>Bloque {b}</option>)}
                  </StyledSelect>
                </label>
                <label>Variable
                  <StyledSelect value={riskChartMetric} onChange={e=>{setRiskChartMetric(e.target.value);setRiskChartHover(null)}}>
                    <option value="pct">% en riesgo</option><option value="risk">Estudiantes en riesgo</option>
                  </StyledSelect>
                </label>
              </div>
            </div>
            {cutStats.length?<div className="risk-line-wrap">
              <div className="risk-series-legend">
                {riskChartSeriesDraw.map(s=><span key={s.key}><i style={{background:s.color}}/>{s.label}</span>)}
              </div>
              <div className="risk-line-chart">
                <svg viewBox="0 0 920 300" role="img" aria-label="Gráfico de riesgo por bloque y corte">
                  {[0,25,50,75,100].map((tick,idx)=>{
                    const y=250-(idx*52)
                    const value=riskChartMetric==='pct'?tick:Math.round(riskChartMax*idx/4)
                    return <g key={tick}><line x1="70" y1={y} x2="890" y2={y} className="risk-grid-line"/><text x="58" y={y+4} textAnchor="end" className="risk-axis-label">{value}{riskChartMetric==='pct'?'%':''}</text></g>
                  })}
                  {riskChartSeriesDraw.map((s,seriesIndex)=><g key={s.key}>
                    {s.points.length>1&&<path d={s.area} className="risk-area risk-area-series" style={{fill:s.color,opacity:.08}}/>}
                    {s.points.length>1&&<path d={s.path} className="risk-line" style={{stroke:s.color}}/>}
                    {s.points.map(p=><circle key={s.key+'-'+p.cut} cx={p.px} cy={p.py} r="5.5" className="risk-point" style={{stroke:s.color}}/>)}
                  </g>)}
                  {riskChartCuts.map((cut,i)=>{
                    const px=riskChartCuts.length===1?480:95+i*(770/Math.max(1,riskChartCuts.length-1))
                    return <g key={cut} className="risk-hover-column" onMouseEnter={()=>setRiskChartHover(i)} onMouseLeave={()=>setRiskChartHover(null)} onClick={()=>setRiskChartHover(i)}>
                      <rect x={px-34} y="30" width="68" height="230" fill="transparent"/>
                      {riskChartHover===i&&<line x1={px} y1="30" x2={px} y2="250" className="risk-hover-line"/>}
                      <text x={px} y="278" textAnchor="middle" className="risk-x-label">Corte {cut}</text>
                    </g>
                  })}
                </svg>
                {riskChartDisplay&&<div className="risk-tooltip risk-tooltip-multi">
                  <strong>Corte {riskChartDisplay.cut}</strong>
                  {riskChartDisplay.series.map(s=><span key={s.label}><i style={{background:s.color}}/><em>{s.label}</em><b>{riskChartMetric==='pct'?s.item.pct+'%':s.item.risk}</b></span>)}
                </div>}
              </div>
              <div className="risk-chart-legend"><span>{riskChartMetric==='pct'?'Porcentaje de estudiantes en riesgo':'Estudiantes en riesgo'}</span><small>Pasa el cursor o pulsa un corte para ver el detalle de todas las líneas.</small></div>
            </div>:<p className="muted">No hay cortes con información reportable para los filtros seleccionados.</p>}
          </section>
        </div>
        <div className="two-col">
          <section className="card page-card"><div className="section-head"><div><h2>Programas con mayor alerta</h2><p className="muted">Comparación por estudiantes matriculados y estudiantes únicos en riesgo.</p></div></div>
            <SimpleTable columns={[{key:'name',label:'Programa'},{key:'students',label:'Estudiantes matriculados'},{key:'risk',label:'Estudiantes con pérdidas'},{key:'pct',label:'% estudiantes en riesgo',render:r=><span className={r.pct>=30?'pill red':'pill'}>{r.pct}%</span>}]} rows={programRows.slice(0,8)}/>
          </section>
          <section className="card page-card"><div className="section-head"><div><h2>Estudiantes en riesgo</h2><p className="muted">Estudiantes únicos y número de asignaturas actualmente en riesgo.</p></div></div>
            <SimpleTable columns={[
              {key:'estudiante',label:'Estudiante'},
              {key:'programa',label:'Programa'},
              {key:'asignaturasEnRiesgo',label:'Asignaturas perdidas',render:r=><span className="pill red">{r.asignaturasEnRiesgo}</span>}
            ]} rows={riskStudentSummary.slice(0,8)}/>
          </section>
        </div>
        <div className="two-col" style={{marginTop:18}}>
          <section className="card page-card">
            <div className="section-head"><div><h2>Estudiantes por número de asignaturas perdidas</h2><p className="muted">Distribución de estudiantes únicos según la cantidad de asignaturas perdidas definitivamente.</p></div></div>
            <SimpleTable columns={[
              {key:'asignaturas',label:'Asignaturas perdidas'},
              {key:'estudiantes',label:'Número de estudiantes',render:r=><span className="pill red">{r.estudiantes}</span>}
            ]} rows={riskSubjectDistribution}/>
          </section>
          <section className="card page-card">
          <div className="section-head"><div><h2>Docentes con notas pendientes</h2><p className="muted">Cantidad de registros con cargue incompleto por docente, según los filtros actuales.</p></div></div>
          <SimpleTable columns={[
            {key:'docente',label:'Docente'},
            {key:'pendientes',label:'Notas pendientes',render:r=><span className="pill red">{r.pendientes}</span>},
            {key:'detalle',label:'Detalle',render:r=><button
              type="button"
              className="refresh"
              onClick={()=>{
                setPendingProgram('')
                setPendingTeacher(r.docente==='Sin docente'?'':r.docente)
                setPendingNotesSearch('')
                setTab('notas-pendientes')
                window.scrollTo({top:0,behavior:'smooth'})
              }}
            >Ver notas pendientes</button>}
          ]} rows={pendingTeacherSummary}/>
          </section>
        </div>
      </>}

      {tab==='informe-academico'&&profile?.role!=='docente'&&<AcademicReport rows={filtered} filters={filters}/>}
      
      {tab==='estudiantes'&&<section className="card page-card">
        <div className="page-title compact"><div><h1>Estudiantes</h1><p>Consulta de pérdidas definitivas del semestre. Virtual consolida los resultados finales de los bloques 1 y 2; Presencial toma el corte 3 definitivo.</p></div></div>
        <div style={{display:'flex',flexWrap:'wrap',gap:14,alignItems:'end',marginBottom:18}}>
          <label style={{display:'flex',flexDirection:'column',gap:6,minWidth:230}}>Situación académica
            <StyledSelect value={studentStatus} onChange={e=>setStudentStatus(e.target.value)}>
              <option value="todos">Todos</option>
              <option value="perdidas">Con asignaturas perdidas</option>
              <option value="sin_perdidas">Sin asignaturas perdidas</option>
              <option value="pendientes">Sin evaluación reportada</option>
            </StyledSelect>
          </label>
          <label style={{display:'flex',flexDirection:'column',gap:6,minWidth:230}}>Ordenar por
            <StyledSelect value={studentSort} onChange={e=>setStudentSort(e.target.value)}>
              <option value="alfabetico">Orden alfabético</option>
              <option value="perdidas_desc">Mayor a menor asignaturas perdidas</option>
            </StyledSelect>
          </label>
          <label style={{display:'flex',flexDirection:'column',gap:6,minWidth:250}}>Buscar estudiante
            <input type="search" placeholder="Nombre o identificación" value={studentSearch} onChange={e=>setStudentSearch(e.target.value)} style={{padding:'11px 12px',border:'1px solid #d7d1e4',borderRadius:9}}/>
          </label>
          <button className="refresh" onClick={()=>{setStudentStatus('todos');setStudentSearch('');setStudentSort('alfabetico')}}>Limpiar búsqueda</button>
        </div>
        <p className="muted">{visibleStudentRows.length} estudiantes en el listado · {studentRows.length} estudiantes en la selección · {studentRows.filter(r=>r.asignaturasPerdidas>0).length} con asignaturas perdidas</p>
        <SimpleTable columns={[{key:'estudiante',label:'Estudiante'},{key:'documento',label:'Identificación'},{key:'programa',label:'Programa'},{key:'modalidad',label:'Modalidad'},{key:'asignaturasPerdidas',label:'Asignaturas perdidas',render:r=><span className={r.asignaturasPerdidas?'pill red':'pill'}>{r.tieneReporte?r.asignaturasPerdidas:'Sin evaluar'}</span>},{key:'detallePerdidas',label:'Detalle de asignaturas perdidas',render:r=>r.detallePerdidas||'—'},{key:'historial',label:'Perfil / historial',render:r=><FollowupHistoryButton key={followupKey(r)} student={r} disabled={savingFollowup||Boolean(deletingFollowup)}/>}]} rows={visibleStudentRows}/>
      </section>}

      {tab==='programas'&&<section className="card page-card"><div className="page-title compact"><div><h1>Programas</h1><p>Consolidado de todos los estudiantes registrados, incluidos los que no presentan alerta.</p></div></div>
        <div style={{display:'flex',gap:14,alignItems:'end',marginBottom:18,flexWrap:'wrap'}}>
          <label style={{display:'flex',flexDirection:'column',gap:6,minWidth:260}}>Ordenar por
            <StyledSelect value={programSort} onChange={e=>setProgramSort(e.target.value)}>
              <option value="riesgo_desc">Mayor a menor estudiantes con pérdidas</option>
              <option value="alfabetico">Orden alfabético</option>
            </StyledSelect>
          </label>
        </div>
        <SimpleTable columns={[
          {key:'name',label:'Programa',render:r=><button
            type="button"
            className="link-button"
            onClick={()=>{
              setFilters(old=>({...old,programa:[r.name]}))
              setStudentStatus('todos')
              setStudentSearch('')
              setStudentSort('alfabetico')
              setTab('estudiantes')
              window.scrollTo({top:0,behavior:'smooth'})
            }}
          >{r.name}</button>},
          {key:'students',label:'Estudiantes matriculados'},
          {key:'risk',label:'Estudiantes en riesgo'},
          {key:'pct',label:'% estudiantes en riesgo',render:r=><b>{r.pct}%</b>}
        ]} rows={sortedProgramRows}/>
      </section>}

      {tab==='docentes'&&(selectedTeacher?
        <TeacherProfile
          teacherKey={normalize(selectedTeacher)}
          teacherName={selectedTeacher}
          academicRows={selectedTeacherRows}
          pendingRows={selectedTeacherPendingRows}
          canEdit={['admin','coordinator'].includes(profile?.role)}
          userId={profile?.id}
          onClose={()=>setSelectedTeacher('')}
        />:
        <section className="card page-card"><div className="page-title compact"><div><h1>Docentes</h1><p>Consulta académica y acceso al perfil personal y profesional de cada profesor.</p></div></div>
          <div style={{display:'flex',gap:14,alignItems:'end',marginBottom:18,flexWrap:'wrap'}}>
            <label style={{display:'flex',flexDirection:'column',gap:6,minWidth:260}}>Ordenar por
              <StyledSelect value={teacherSort} onChange={e=>setTeacherSort(e.target.value)}>
                <option value="riesgo_desc">Mayor a menor estudiantes con pérdidas</option>
                <option value="alfabetico">Orden alfabético</option>
              </StyledSelect>
            </label>
          </div>
          <SimpleTable columns={[
            {key:'name',label:'Docente',render:r=><button type="button" className="link-button" onClick={()=>setSelectedTeacher(r.name)}>{r.name}</button>},
            {key:'students',label:'Estudiantes matriculados'},
            {key:'risk',label:'Estudiantes en riesgo'},
            {key:'pct',label:'% estudiantes en riesgo',render:r=><span className={r.pct>=30?'pill red':'pill'}>{r.pct}%</span>},
            {key:'perfil',label:'Perfil',render:r=><button type="button" className="refresh" onClick={()=>setSelectedTeacher(r.name)}>Ver perfil</button>}
          ]} rows={sortedTeacherRows}/>
        </section>)}

      {tab==='asignaturas'&&<section className="card page-card"><div className="page-title compact"><div><h1>Asignaturas</h1><p>Listado de asignaturas agrupadas según equivalencias académicas definidas.</p></div></div>
        <div style={{display:'flex',gap:14,alignItems:'end',marginBottom:18,flexWrap:'wrap'}}>
          <label style={{display:'flex',flexDirection:'column',gap:6,minWidth:260}}>Ordenar por
            <StyledSelect value={subjectSort} onChange={e=>setSubjectSort(e.target.value)}>
              <option value="riesgo_desc">Mayor a menor estudiantes en riesgo</option>
              <option value="alfabetico">Orden alfabético</option>
            </StyledSelect>
          </label>
        </div>
        <SimpleTable columns={[{key:'name',label:'Asignatura unificada'},{key:'variants',label:'Denominaciones incluidas'},{key:'students',label:'Estudiantes evaluados'},{key:'riskStudents',label:'Estudiantes con pérdidas'},{key:'pct',label:'% con pérdidas'}]} rows={sortedSubjectRows}/>
      </section>}

      {tab==='notas-pendientes'&&<section className="card page-card">
        <div className="page-title compact">
          <div>
            <h1>Notas pendientes por cargar</h1>
            <p>Registros cuyo porcentaje evaluado está por debajo del acumulado esperado para el corte seleccionado.</p>
          </div>
          <button className="primary inline" onClick={downloadPendingNotes}><FileDown size={16}/>Descargar</button>
        </div>
        <div className="stats" style={{marginBottom:18}}>
          <div className="card stat"><span>Registros pendientes</span><strong>{visiblePendingNotesRows.length}</strong><small>asignaturas con cargue incompleto</small></div>
          <div className="card stat"><span>Estudiantes</span><strong>{pendingStudents.size}</strong><small>con al menos una nota pendiente</small></div>
          <div className="card stat"><span>Cargue completo</span><strong>{currentCompleteRows.length}</strong><small>registros actuales al porcentaje esperado</small></div>
        </div>
        <div style={{display:'flex',flexWrap:'wrap',gap:14,alignItems:'end',marginBottom:18}}>
          <label style={{display:'flex',flexDirection:'column',gap:6,minWidth:260}}>Programa
            <StyledSelect value={pendingProgram} onChange={e=>{setPendingProgram(e.target.value);setPendingTeacher('')}}>
              <option value="">Todos</option>
              {pendingPrograms.map(p=><option key={p} value={p}>{p}</option>)}
            </StyledSelect>
          </label>
          <label style={{display:'flex',flexDirection:'column',gap:6,minWidth:260}}>Docente
            <StyledSelect value={pendingTeacher} onChange={e=>setPendingTeacher(e.target.value)}>
              <option value="">Todos</option>
              {pendingTeachers
                .filter(t=>!pendingProgram || pendingNotesRows.some(r=>r.programa===pendingProgram && r.docente===t))
                .map(t=><option key={t} value={t}>{t}</option>)}
            </StyledSelect>
          </label>
          <label style={{display:'flex',flexDirection:'column',gap:6,minWidth:280}}>Buscar
            <input type="search" placeholder="Estudiante, docente, programa o asignatura" value={pendingNotesSearch} onChange={e=>setPendingNotesSearch(e.target.value)} style={{padding:'11px 12px',border:'1px solid #d7d1e4',borderRadius:9}}/>
          </label>
          <button className="refresh" onClick={()=>{setPendingProgram('');setPendingTeacher('');setPendingNotesSearch('')}}>Limpiar filtros</button>
        </div>
        <p className="muted">{visiblePendingNotesRows.length} registros en el listado · Se muestra únicamente el estado más reciente de cada asignatura. Reglas de cargue esperado: presencial 30% / 60% / 100%; virtual 40% / 100% por bloque.</p>
        <SimpleTable columns={[
          {key:'estudiante',label:'Estudiante'},
          {key:'docente',label:'Docente'},
          {key:'programa',label:'Programa'},
          {key:'modalidad',label:'Modalidad'},
          {key:'bloque',label:'Bloque',render:r=>r.bloque||'—'},
          {key:'corte',label:'Corte',render:r=>r.corte||'—'},
          {key:'asignaturaUnificada',label:'Asignatura',render:r=>r.asignaturaUnificada||subjectGroupName(r.asignatura)},
          {key:'porcentaje',label:'% cargado',render:r=><span className={r.porcentaje===0?'pill red':'pill'}>{r.porcentaje}%</span>},
          {key:'porcentajeEsperado',label:'% esperado',render:r=>`${r.porcentajeEsperado}%`},
          {key:'porcentajeFaltante',label:'% faltante',render:r=><span className="pill red">{r.porcentajeFaltante}%</span>},
          {key:'promedio',label:'Promedio'}
        ]} rows={visiblePendingNotesRows}/>
      </section>}

      {tab==='bienestar'&&<section className="card page-card"><div className="page-title compact"><div><h1>{profile?.role==='docente'?'Observaciones de mis estudiantes':'Seguimiento de Bienestar'}</h1><p>{profile?.role==='docente'?'Consulta la información académica de tus estudiantes y registra únicamente tus observaciones.':'Todos los estudiantes del filtro seleccionado, con o sin alerta académica.'}</p></div><button className="primary inline" onClick={downloadBienestar}><FileDown size={16}/>Descargar</button></div>
        <div style={{display:'flex',flexWrap:'wrap',gap:14,alignItems:'end',marginBottom:18}}>
          <label style={{display:'flex',flexDirection:'column',gap:6,minWidth:250}}>Buscar estudiante
            <input type="search" placeholder="Nombre o identificación" value={bienestarSearch} onChange={e=>setBienestarSearch(e.target.value)} style={{padding:'11px 12px',border:'1px solid #d7d1e4',borderRadius:9}}/>
          </label>
          <button className="refresh" onClick={()=>setBienestarSearch('')}>Limpiar búsqueda</button>
        </div>
        <p className="muted">{visibleBienestarRows.length} estudiantes en el listado · {bienestarRows.length} estudiantes en la selección</p>
        <div className="status-cards">
          {['Sin seguimiento','Contactado','No contactado','Sin respuesta','No interesado','Plan de mejoramiento acordado','En seguimiento','Remitido a coordinación','Caso cerrado'].map(s=>{
            const n=visibleBienestarRows.filter(r=>(r.estadoBienestar||'Sin seguimiento')===s).length
            return <div className="mini-card" key={s}><b>{n}</b><span>{s}</span></div>
          })}
        </div>
        {followupNotice&&<div className="banner info" role="status">{followupNotice}</div>}
        {followupError&&<div className="banner danger" role="alert">{followupError}</div>}
        {editingFollowup&&<form className="card page-card" onSubmit={saveFollowup} style={{margin:"16px 0",border:"2px solid #8e72de"}}><h2>Seguimiento: {editingFollowup.estudiante}</h2><label>Estado</label><StyledSelect value={editingFollowup.estado} onChange={e=>setEditingFollowup(v=>({...v,estado:e.target.value}))}>{['Sin seguimiento','Contactado','No contactado','Sin respuesta','No interesado','Plan de mejoramiento acordado','En seguimiento','Remitido a coordinación','Caso cerrado'].map(x=><option key={x} value={x}>{x}</option>)}</StyledSelect><label style={{display:'block',marginTop:12}}>Observaciones</label><textarea rows={4} style={{width:'100%',padding:12,border:'1px solid #ddd5ed',borderRadius:10}} value={editingFollowup.observaciones} onChange={e=>setEditingFollowup(v=>({...v,observaciones:e.target.value}))}/><div style={{display:'flex',gap:10,marginTop:12}}><button className="primary inline" type="submit" disabled={savingFollowup||Boolean(deletingFollowup)||!editingFollowup.key}>{savingFollowup?'Guardando…':'Guardar seguimiento'}</button><button type="button" className="refresh" disabled={Boolean(deletingFollowup)} onClick={()=>setEditingFollowup(null)}>Cancelar</button></div></form>}
        {editingTeacherObservation&&<form className="card page-card" onSubmit={saveTeacherObservation} style={{margin:"16px 0",border:"2px solid #8e72de"}}>
          <h2>Observación docente: {editingTeacherObservation.estudiante}</h2>
          <p className="muted">Solo puedes modificar tu observación. Las notas y el estado de Bienestar permanecen en modo consulta.</p>
          <label style={{display:'block',marginTop:12}}>Observación</label>
          <textarea rows={4} style={{width:'100%',padding:12,border:'1px solid #ddd5ed',borderRadius:10}} value={editingTeacherObservation.observaciones} onChange={e=>setEditingTeacherObservation(v=>({...v,observaciones:e.target.value}))}/>
          <div style={{display:'flex',gap:10,marginTop:12}}>
            <button className="primary inline" type="submit" disabled={savingTeacherObservation||!editingTeacherObservation.key}>{savingTeacherObservation?'Guardando…':'Guardar observación'}</button>
            <button type="button" className="refresh" onClick={()=>setEditingTeacherObservation(null)}>Cancelar</button>
          </div>
        </form>}
        <SimpleTable columns={[
          {key:'estudiante',label:'Estudiante'},
          {key:'programa',label:'Programa'},
          {key:'asignaturas',label:'Asignaturas'},
          {key:'alerta',label:'Alerta académica',render:r=>r.enRiesgo?'En riesgo':'Sin alerta'},
          {key:'estadoBienestar',label:'Estado Bienestar',render:r=>r.estadoBienestar||'Sin seguimiento'},
          {key:'observaciones',label:'Observaciones Bienestar'},
          ...(profile?.role==='docente'?[{key:'observacionDocente',label:'Mi observación',render:r=>r.observacionDocente||'—'}]:[]),
          {key:'historial',label:'Historial',render:r=><FollowupHistoryButton key={followupKey(r)} student={r} disabled={savingFollowup||savingTeacherObservation||Boolean(deletingFollowup)}/>},
          {key:'acciones',label:'Acciones',render:r=>canEditFollowups?<div className="user-actions">
            <button type="button" className="refresh" disabled={savingFollowup||Boolean(deletingFollowup)} onClick={()=>{setFollowupNotice('');setEditingFollowup({key:followupKey(r),estudiante:r.estudiante,estado:r.estadoBienestar||'Sin seguimiento',observaciones:r.observaciones||''})}}>Editar seguimiento</button>
            {Object.prototype.hasOwnProperty.call(followups,followupKey(r))&&<button type="button" className="ghost small danger-action" disabled={savingFollowup||Boolean(deletingFollowup)} onClick={()=>deleteFollowup(r)} aria-label={'Eliminar seguimiento de '+r.estudiante}>{deletingFollowup===followupKey(r)?'Eliminando…':'Eliminar seguimiento'}</button>}
          </div>:canEditTeacherObservations?<button type="button" className="refresh" disabled={savingTeacherObservation} onClick={()=>{setFollowupNotice('');setEditingTeacherObservation({key:followupKey(r),estudiante:r.estudiante,observaciones:r.observacionDocente||''})}}>Editar mi observación</button>:'Solo lectura'}
        ]} rows={visibleBienestarRows}/>

      </section>}

      {tab==='fuente'&&<section className="card page-card"><div className="page-title compact"><div><h1>Fuente de datos</h1><p>Estado de sincronización del tablero.</p></div></div>
        <div className="source-grid">
          <div><span>Fuente</span><b>Google Sheets · Notas</b></div><div><span>Estado</span><b className={dataError?'bad':'good'}>{dataError?'Con error':'Conectada'}</b></div>
          <div><span>Registros recibidos</span><b>{data.length}</b></div><div><span>Última actualización</span><b>{updated?updated.toLocaleString('es-CO'):'—'}</b></div>
          <div><span>Campos detectados</span><b>{data[0]?data[0]._sourceFieldCount||0:0}</b></div><div><span>Periodo detectado</span><b>{[...new Set(data.map(r=>r.periodo).filter(Boolean))].join(', ')||'No identificado'}</b></div>
          <div><span>Porcentaje detectado</span><b>{data.some(r=>r._porcentajeRaw!=='')?'Sí':'No'}</b></div><div><span>Promedio detectado</span><b>{data.some(r=>r._promedioRaw!=='')?'Sí':'No'}</b></div>
        </div>
        <button className="primary inline" onClick={loadData}><RefreshCw size={16}/>Sincronizar ahora</button>
        <p className="muted source-note">La fuente configurada corresponde a la pestaña "Notas" de la hoja institucional de Alertas Tempranas. Promedio_evaluacion es acumulado: para identificar pérdida del corte se calcula el aporte del corte actual restando el acumulado del corte anterior. Presencial: C1 mínimo 0,9; C2 aporte mínimo 0,9; C3 aporte mínimo 1,2. Virtual: C1 mínimo 1,2; C2 aporte mínimo 1,8. Los registros sin evaluación no se clasifican como pérdida.</p>
      </section>}

      {tab==='etdh'&&profile?.role!=='docente'&&<ETDHPanel profile={profile}/>}
      {tab==='usuarios'&&profile?.role==='admin'&&<AdminUsers/>}
    </main>
  </div>
}

function App(){
  const [session,setSession]=useState(null),[profile,setProfile]=useState(null),[loading,setLoading]=useState(true),[recoveryMode,setRecoveryMode]=useState(false)
  async function loadProfile(user){
    const {data}=await supabase.from('profiles').select('*').eq('id',user.id).single()
    setProfile(data)
  }
  useEffect(()=>{
    const params=new URLSearchParams(window.location.search)
    const hash=new URLSearchParams(window.location.hash.replace(/^#/,''))
    if(params.get('type')==='recovery'||hash.get('type')==='recovery') setRecoveryMode(true)

    supabase.auth.getSession().then(async({data})=>{
      setSession(data.session)
      if(data.session?.user) await loadProfile(data.session.user)
      setLoading(false)
    })

    const {data:sub}=supabase.auth.onAuthStateChange(async(event,next)=>{
      if(event==='PASSWORD_RECOVERY') setRecoveryMode(true)
      setSession(next)
      if(next?.user) await loadProfile(next.user)
      else setProfile(null)
    })
    return()=>sub.subscription.unsubscribe()
  },[])
  if(loading)return <div className="center">Cargando…</div>
  if(!session)return <Login onLogin={setSession}/>
  if(recoveryMode||profile?.must_change_password)return <ForcePasswordChange user={session.user} isRecovery={recoveryMode} onDone={async()=>{setRecoveryMode(false);await loadProfile(session.user);window.history.replaceState({},document.title,window.location.pathname)}}/>
  return <Dashboard profile={profile}/>
}

createRoot(document.getElementById('root')).render(<App/>)
