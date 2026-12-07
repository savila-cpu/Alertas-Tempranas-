import React, { useEffect, useMemo, useState } from 'react'
import { Eye, RefreshCw, X } from 'lucide-react'
import SortableTable from './SortableTable'
import StyledSelect from './StyledSelect'

const PASSING_GRADE = 3
const TRANSVERSALS = ['Competencias comunicativas','Ética','Emprendimiento']

function cleanProgram(v){
  return String(v||'').replace(/-ETDH$/i,'').replace(/^TÉCNICO LABORAL EN /i,'Técnico Laboral en ').trim()
}
function cleanSubject(v){
  return String(v||'').replace(/\s*-\s*ETDH\s*$/i,'').trim()
}
function parseCsv(text){
  const lines=String(text||'').replace(/^\uFEFF/,'').trim().split(/\r?\n/)
  if(lines.length<2)return []
  const headers=lines[0].split(',')
  return lines.slice(1).map(line=>{
    const vals=[]; let cur=''; let quoted=false
    for(let i=0;i<line.length;i++){
      const ch=line[i]
      if(ch==='"'){
        if(quoted && line[i+1]==='"'){cur+='"';i++}
        else quoted=!quoted
      }else if(ch===','&&!quoted){vals.push(cur);cur=''}
      else cur+=ch
    }
    vals.push(cur)
    return Object.fromEntries(headers.map((h,i)=>[h,vals[i]??'']))
  })
}
function scheduleStatus(module){
  const today=new Date()
  today.setHours(0,0,0,0)
  const start=new Date(module.inicio+'T00:00:00')
  const end=new Date(module.cierre+'T23:59:59')
  if(today<start)return 'Próximo'
  if(today<=end)return 'En curso'
  return 'Finalizado'
}
function statusFor(r,planRows){
  const moduleName=cleanSubject(r.asignatura).toLowerCase()
  const plan=planRows.find(p=>p.programa===cleanProgram(r.programa) && p.modulo.toLowerCase()===moduleName)
  const academicState=plan?scheduleStatus(plan):null
  const percentage=Number(r.porcentaje||0)
  const grade=Number(r.nota||0)
  if(academicState==='Próximo')return 'Próximo'
  if(academicState==='En curso')return 'En curso'
  if(percentage<100)return 'Pendiente de nota'
  return grade>=PASSING_GRADE?'Aprobó':'Perdió'
}
function pillClass(status){
  if(status==='Perdió')return 'pill red'
  if(status==='Aprobó')return 'pill'
  return 'pill'
}

export default function ETDHPanel(){
  const [data,setData]=useState([])
  const [plan,setPlan]=useState([])
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState('')
  const [program,setProgram]=useState('')
  const [scheduleProgram,setScheduleProgram]=useState('')
  const [subject,setSubject]=useState('')
  const [dashboardModule,setDashboardModule]=useState('')
  const [status,setStatus]=useState('')
  const [search,setSearch]=useState('')
  const [selectedStudent,setSelectedStudent]=useState(null)

  async function load(){
    setLoading(true);setError('')
    try{
      const [gradeRes,planRes]=await Promise.all([
        fetch('/etdh.csv',{cache:'no-store'}),
        fetch('/etdh-plan.json',{cache:'no-store'})
      ])
      if(!gradeRes.ok)throw new Error('Notas HTTP '+gradeRes.status)
      if(!planRes.ok)throw new Error('Plan HTTP '+planRes.status)
      const planRows=await planRes.json()
      const rows=parseCsv(await gradeRes.text()).map(r=>({
        ...r,
        programa:cleanProgram(r.programa),
        asignatura:cleanSubject(r.asignatura),
        nota:Number(r.nota||0),
        porcentaje:Number(r.porcentaje||0),
        estado:statusFor(r,planRows)
      }))
      setPlan(planRows)
      setData(rows)

      const transversalPlan=planRows
        .filter(p=>TRANSVERSALS.some(t=>t.toLowerCase()===String(p.modulo||'').toLowerCase()))
        .sort((a,b)=>new Date(a.inicio)-new Date(b.inicio))
      const today=Date.now()
      const started=transversalPlan.filter(p=>new Date(p.inicio+'T00:00:00').getTime()<=today)
      const latest=(started[started.length-1]||transversalPlan[0])?.modulo||''
      setDashboardModule(current=>current||latest)

      if(!scheduleProgram){
        const firstProgram=[...new Set(planRows.map(p=>p.programa).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'es'))[0]
        if(firstProgram)setScheduleProgram(firstProgram)
      }
    }catch(e){
      setData([])
      setError('No fue posible cargar la base ETDH: '+e.message)
    }finally{setLoading(false)}
  }

  useEffect(()=>{load()},[])

  const programs=useMemo(()=>[...new Set(data.map(r=>r.programa).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'es')),[data])
  const subjects=useMemo(()=>[...new Set(data.map(r=>r.asignatura).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'es')),[data])

  const filtered=useMemo(()=>data.filter(r=>{
    if(program&&r.programa!==program)return false
    if(subject&&r.asignatura!==subject)return false
    if(status&&r.estado!==status)return false
    const q=search.trim().toLowerCase()
    if(!q)return true
    return [r.estudiante,r.documento,r.programa,r.asignatura,r.docente].some(v=>String(v||'').toLowerCase().includes(q))
  }),[data,program,subject,status,search])

  const dashboardRows=useMemo(()=>data.filter(r=>!dashboardModule||r.asignatura.toLowerCase()===dashboardModule.toLowerCase()),[data,dashboardModule])
  const dashboardStudentIds=new Set(dashboardRows.map(r=>r.documento).filter(Boolean))
  const dashboardLostStudentIds=new Set(dashboardRows.filter(r=>r.estado==='Perdió').map(r=>r.documento).filter(Boolean))
  const dashboardPendingStudentIds=new Set(dashboardRows.filter(r=>r.estado==='Pendiente de nota').map(r=>r.documento).filter(Boolean))

  const studentIds=new Set(filtered.map(r=>r.documento).filter(Boolean))
  const lostStudentIds=new Set(filtered.filter(r=>r.estado==='Perdió').map(r=>r.documento).filter(Boolean))
  const pendingStudentIds=new Set(filtered.filter(r=>r.estado==='Pendiente de nota').map(r=>r.documento).filter(Boolean))

  const activeModules=useMemo(()=>{
    const names=[...new Set(plan.filter(p=>scheduleStatus(p)==='En curso').map(p=>p.modulo))]
    return names
  },[plan])

  const schedulePrograms=useMemo(()=>[...new Set(plan.map(p=>p.programa).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'es')),[plan])

  const planRows=useMemo(()=>plan
    .filter(p=>!scheduleProgram||p.programa===scheduleProgram)
    .map(p=>({...p,estadoCronograma:scheduleStatus(p)}))
    .sort((a,b)=>a.orden-b.orden),[plan,scheduleProgram])

  const currentPlanModule=useMemo(()=>planRows.find(p=>p.estadoCronograma==='En curso')||null,[planRows])
  const nextPlanModule=useMemo(()=>planRows.find(p=>p.estadoCronograma==='Próximo')||null,[planRows])
  const completedPlanModules=useMemo(()=>planRows.filter(p=>p.estadoCronograma==='Finalizado').length,[planRows])
  const currentProgress=useMemo(()=>{
    if(!currentPlanModule)return 0
    const start=new Date(currentPlanModule.inicio+'T00:00:00').getTime()
    const end=new Date(currentPlanModule.cierre+'T23:59:59').getTime()
    const now=Date.now()
    if(now<=start)return 0
    if(now>=end)return 100
    return Math.max(0,Math.min(100,Math.round(((now-start)/(end-start))*100)))
  },[currentPlanModule])

  const subjectSummary=useMemo(()=>subjects.map(name=>{
    const rows=data.filter(r=>r.asignatura===name)
    const completed=rows.filter(r=>r.estado==='Aprobó'||r.estado==='Perdió')
    const approved=rows.filter(r=>r.estado==='Aprobó').length
    const lost=rows.filter(r=>r.estado==='Perdió').length
    const pending=rows.filter(r=>r.estado==='Pendiente de nota').length
    const inProgress=rows.filter(r=>r.estado==='En curso').length
    const avg=completed.length?completed.reduce((s,r)=>s+r.nota,0)/completed.length:null
    return {name,total:rows.length,approved,lost,pending,inProgress,avg}
  }),[data,subjects])

  const programSummary=useMemo(()=>programs.map(name=>{
    const rows=data.filter(r=>r.programa===name)
    const students=new Set(rows.map(r=>r.documento))
    const lostStudents=new Set(rows.filter(r=>r.estado==='Perdió').map(r=>r.documento))
    const approved=rows.filter(r=>r.estado==='Aprobó').length
    const lost=rows.filter(r=>r.estado==='Perdió').length
    const pending=rows.filter(r=>r.estado==='Pendiente de nota').length
    const inProgress=rows.filter(r=>r.estado==='En curso').length
    return {name,students:students.size,lostStudents:lostStudents.size,approved,lost,pending,inProgress}
  }),[data,programs])

  const studentRows=useMemo(()=>{
    const m=new Map()
    for(const r of filtered){
      if(!m.has(r.documento))m.set(r.documento,{_key:r.documento,estudiante:r.estudiante,documento:r.documento,programa:r.programa,aprobadas:0,perdidas:0,pendientes:0,enCurso:0})
      const s=m.get(r.documento)
      if(r.estado==='Aprobó')s.aprobadas++
      if(r.estado==='Perdió')s.perdidas++
      if(r.estado==='Pendiente de nota')s.pendientes++
      if(r.estado==='En curso')s.enCurso++
    }
    return [...m.values()].sort((a,b)=>b.perdidas-a.perdidas||a.estudiante.localeCompare(b.estudiante,'es'))
  },[filtered])

  const studentDetail=useMemo(()=>selectedStudent?data.filter(r=>r.documento===selectedStudent.documento).sort((a,b)=>a.asignatura.localeCompare(b.asignatura,'es')):[],[selectedStudent,data])

  return <section className="etdh-page">
    <div className="page-title">
      <div>
        <h1>ETDH · Técnicos Laborales</h1>
        <p>Seguimiento académico de los módulos transversales · Periodo 2026-2 · Base actualizada ETDH</p>
      </div>
      <button className="refresh" type="button" onClick={load}><RefreshCw size={16}/>Actualizar</button>
    </div>

    <div className="etdh-banner card">
      <div><span>Módulos transversales</span><strong>3</strong></div>
      <p><b>Competencias Comunicativas, Ética y Emprendimiento.</b> Cada curso tiene una sola nota de 0,0 a 5,0. Se aprueba con <b>3,0 o más</b>. El estado de cada módulo se determina automáticamente con las fechas del cronograma.</p>
    </div>

    {error&&<div className="banner danger">{error}</div>}

    <div className="etdh-dashboard-filter card">
      <div>
        <span>Resumen por módulo</span>
        <small>Por defecto se muestra el módulo transversal más reciente según el cronograma.</small>
      </div>
      <div className="etdh-dashboard-select">
        <StyledSelect value={dashboardModule} onChange={e=>setDashboardModule(e.target.value)}>
          <option value="">Todos los módulos</option>
          {TRANSVERSALS.filter(s=>subjects.some(x=>x.toLowerCase()===s.toLowerCase())).map(s=><option key={s} value={s}>{s}</option>)}
        </StyledSelect>
      </div>
    </div>

    <div className="stats etdh-stats">
      <div className="card stat"><span>Estudiantes</span><strong>{dashboardStudentIds.size}</strong><small>{dashboardModule||'Todos los módulos'}</small></div>
      <div className="card stat"><span>Programas</span><strong>{new Set(dashboardRows.map(r=>r.programa)).size}</strong><small>técnicos laborales</small></div>
      <div className="card stat risk"><span>Estudiantes con pérdidas</span><strong>{dashboardLostStudentIds.size}</strong><small>nota definitiva menor a 3,0</small></div>
      <div className="card stat"><span>Pendientes</span><strong>{dashboardPendingStudentIds.size}</strong><small>módulo finalizado sin nota definitiva</small></div>
      <div className="card stat"><span>Módulo consultado</span><strong style={{fontSize:18}}>{dashboardModule||'Todos los módulos'}</strong><small>{activeModules.includes(dashboardModule)?'En curso según cronograma':'selección aplicada'}</small></div>
    </div>

    <section className="card page-card etdh-plan-card" style={{marginTop:18}}>
      <div className="section-head etdh-plan-head">
        <div><h2>Plan de estudios y cronograma</h2><p className="muted">Ruta académica por programa. El estado se actualiza automáticamente según la fecha.</p></div>
        <label className="etdh-plan-select">Programa
          <StyledSelect value={scheduleProgram} onChange={e=>setScheduleProgram(e.target.value)}>
            {schedulePrograms.map(p=><option key={p} value={p}>{p}</option>)}
          </StyledSelect>
        </label>
      </div>

      <div className="etdh-plan-overview">
        <div>
          <span>Ruta académica</span>
          <strong>{planRows.length} módulos</strong>
          <small>{completedPlanModules} finalizados · {currentPlanModule?'1 en curso':'0 en curso'} · {Math.max(0,planRows.length-completedPlanModules-(currentPlanModule?1:0))} próximos</small>
        </div>
        <div className="etdh-plan-progress-wrap">
          <div className="etdh-plan-progress"><span style={{width:(planRows.length?Math.round((completedPlanModules+(currentPlanModule?currentProgress/100:0))/planRows.length*100):0)+'%'}}/></div>
          <small>Avance del cronograma</small>
        </div>
      </div>

      {currentPlanModule&&<div className="etdh-current-module">
        <div className="etdh-current-main">
          <span className="etdh-current-kicker">Módulo actual</span>
          <h3>{currentPlanModule.modulo}</h3>
          <p>{new Date(currentPlanModule.inicio+'T00:00:00').toLocaleDateString('es-CO',{day:'numeric',month:'short'})} — {new Date(currentPlanModule.cierre+'T00:00:00').toLocaleDateString('es-CO',{day:'numeric',month:'short',year:'numeric'})}</p>
          <div className="etdh-current-meta"><span>{currentPlanModule.tipo}</span><span>{currentPlanModule.horas} h</span><b>En curso</b></div>
        </div>
        <div className="etdh-current-progress">
          <strong>{currentProgress}%</strong>
          <span>del periodo transcurrido</span>
          <div><i style={{width:currentProgress+'%'}}/></div>
          {nextPlanModule&&<small>Próximo: <b>{nextPlanModule.modulo}</b> · {new Date(nextPlanModule.inicio+'T00:00:00').toLocaleDateString('es-CO',{day:'numeric',month:'short',year:'numeric'})}</small>}
        </div>
      </div>}

      <div className="etdh-route" aria-label="Ruta académica del programa">
        {planRows.map((m,i)=><div className={'etdh-route-item '+(m.estadoCronograma==='En curso'?'is-current':m.estadoCronograma==='Finalizado'?'is-done':'is-next')} key={m.programa+'-'+m.orden}>
          <div className="etdh-route-node">{m.estadoCronograma==='Finalizado'?'✓':m.orden}</div>
          <div className="etdh-route-card">
            <div className="etdh-route-top"><span>{m.tipo}</span><b>{m.estadoCronograma}</b></div>
            <h4>{m.modulo}</h4>
            <p>{m.horas} h · {new Date(m.inicio+'T00:00:00').toLocaleDateString('es-CO',{day:'numeric',month:'short'})} — {new Date(m.cierre+'T00:00:00').toLocaleDateString('es-CO',{day:'numeric',month:'short'})}</p>
          </div>
          {i<planRows.length-1&&<div className="etdh-route-line"/>}
        </div>)}
      </div>

      <details className="etdh-plan-details">
        <summary>Ver cronograma completo en tabla</summary>
        <div className="etdh-plan-table">
          <SortableTable rows={planRows} columns={[
            {key:'orden',label:'#',numeric:true},
            {key:'tipo',label:'Tipo'},
            {key:'modulo',label:'Módulo'},
            {key:'horas',label:'Horas',numeric:true},
            {key:'inicio',label:'Inicio',render:r=>new Date(r.inicio+'T00:00:00').toLocaleDateString('es-CO')},
            {key:'cierre',label:'Cierre',render:r=>new Date(r.cierre+'T00:00:00').toLocaleDateString('es-CO')},
            {key:'estadoCronograma',label:'Estado',render:r=><span className="pill">{r.estadoCronograma}</span>}
          ]}/>
        </div>
      </details>
    </section>

    <section className="card page-card" style={{marginTop:18}}>
      <div className="section-head"><div><h2>Estado de los módulos transversales</h2><p className="muted">Resumen de resultados por curso transversal.</p></div></div>
      <SortableTable rows={subjectSummary} columns={[
        {key:'name',label:'Módulo transversal'},
        {key:'total',label:'Registros',numeric:true},
        {key:'approved',label:'Aprobados',numeric:true},
        {key:'lost',label:'Reprobados',numeric:true},
        {key:'pending',label:'Pendientes',numeric:true},
        {key:'inProgress',label:'En curso',numeric:true},
        {key:'avg',label:'Promedio',numeric:true,render:r=>r.avg===null?'—':r.avg.toFixed(2)}
      ]}/>
    </section>

    <section className="card page-card" style={{marginTop:18}}>
      <div className="section-head"><div><h2>Resultados por programa</h2><p className="muted">Comparativo de estudiantes y resultados ETDH.</p></div></div>
      <SortableTable rows={programSummary} columns={[
        {key:'name',label:'Programa'},
        {key:'students',label:'Estudiantes',numeric:true},
        {key:'lostStudents',label:'Estudiantes con pérdidas',numeric:true},
        {key:'approved',label:'Aprobados',numeric:true},
        {key:'lost',label:'Reprobados',numeric:true},
        {key:'pending',label:'Pendientes',numeric:true},
        {key:'inProgress',label:'En curso',numeric:true}
      ]}/>
    </section>

    <section className="card page-card" style={{marginTop:18}}>
      <div className="section-head"><div><h2>Detalle de estudiantes</h2><p className="muted">Consulta los resultados individuales de los módulos transversales.</p></div></div>

      <div style={{display:'flex',gap:12,flexWrap:'wrap',marginBottom:18}}>
        <StyledSelect value={program} onChange={e=>setProgram(e.target.value)}><option value="">Todos los programas</option>{programs.map(p=><option key={p}>{p}</option>)}</StyledSelect>
        <StyledSelect value={subject} onChange={e=>setSubject(e.target.value)}><option value="">Todos los módulos</option>{TRANSVERSALS.filter(s=>subjects.some(x=>x.toLowerCase()===s.toLowerCase())).map(s=><option key={s}>{s}</option>)}</StyledSelect>
        <StyledSelect value={status} onChange={e=>setStatus(e.target.value)}><option value="">Todos los estados</option><option>Aprobó</option><option>Perdió</option><option>Pendiente de nota</option><option>En curso</option></StyledSelect>
        <input type="search" placeholder="Buscar estudiante o identificación" value={search} onChange={e=>setSearch(e.target.value)} style={{minWidth:260,padding:'10px 12px',border:'1px solid #d7d1e4',borderRadius:9}}/>
      </div>

      <SortableTable rows={studentRows} rowKey={r=>r.documento} empty={loading?'Cargando…':'No hay estudiantes para los filtros seleccionados.'} columns={[
        {key:'estudiante',label:'Estudiante'},
        {key:'documento',label:'Identificación'},
        {key:'programa',label:'Programa'},
        {key:'aprobadas',label:'Aprobadas',numeric:true},
        {key:'perdidas',label:'Perdidas',numeric:true,render:r=><span className={r.perdidas?'pill red':'pill'}>{r.perdidas}</span>},
        {key:'pendientes',label:'Pendientes',numeric:true},
        {key:'enCurso',label:'En curso',numeric:true},
        {key:'detalle',label:'',sortable:false,stickyRight:true,render:r=><button type="button" className="detail-eye-btn" title="Ver detalle" onClick={()=>setSelectedStudent(r)}><Eye size={18}/></button>}
      ]}/>
    </section>

    {selectedStudent&&<div className="academic-modal-backdrop" onClick={()=>setSelectedStudent(null)}>
      <div className="academic-modal" onClick={e=>e.stopPropagation()}>
        <div className="academic-modal-head">
          <div><h2>{selectedStudent.estudiante}</h2><p>{selectedStudent.documento} · {selectedStudent.programa}</p></div>
          <button type="button" className="ghost small" onClick={()=>setSelectedStudent(null)}><X size={17}/>Cerrar</button>
        </div>
        <div className="section-head" style={{marginTop:18}}><div><h3>Resultados ETDH</h3><p className="muted">Una nota definitiva por módulo transversal.</p></div></div>
        <SortableTable rows={studentDetail} columns={[
          {key:'asignatura',label:'Módulo transversal'},
          {key:'nota',label:'Nota',numeric:true,render:r=>r.estado==='En curso'?'—':Number(r.nota).toFixed(1)},
          {key:'porcentaje',label:'% evaluado',numeric:true,render:r=>r.porcentaje+'%'},
          {key:'estado',label:'Estado',render:r=><span className={pillClass(r.estado)}>{r.estado}</span>},
          {key:'docente',label:'Docente',render:r=>r.docente||'—'}
        ]}/>
      </div>
    </div>}
  </section>
}
