import React, { useEffect, useMemo, useState } from 'react'
import { FileDown, Eye, X } from 'lucide-react'
import SortableTable from './SortableTable'
import StyledSelect from './StyledSelect'

const studentKey=r=>String(r.documento||r.estudiante||'').trim()
const cleanProgram=v=>String(v||'Sin programa').replace(/^\d+\s*-\s*/,'').trim()
const cleanSubject=v=>String(v||'Sin asignatura').trim()
const unifiedSubject=r=>String(r?.asignaturaUnificada||cleanSubject(r?.asignatura)).trim()

const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/-virtual\b/g,'').replace(/[^a-z0-9]+/g,' ').trim()
const planProgramLabel=v=>String(v||'').replace(/\s*-?\s*renovado\s*/ig,' ').replace(/\s*-?\s*(presencial|virtual)\s*$/ig,'').replace(/\s+/g,' ').trim()
function programCore(v){
  return norm(planProgramLabel(cleanProgram(v)))
    .replace(/\b(pregrado|posgrado|presencial|virtual|tecnica|tecnico|tecnologia|profesional|programa|gestion|en|de|del|la|el)\b/g,' ')
    .replace(/\blogisticas\b/g,'logistica')
    .replace(/\s+/g,' ').trim()
}
function programMatchesPlan(program,planName){
  const a=programCore(program),b=programCore(planName)
  if(!a||!b)return false
  const aliases=[
    ['administracion salud','procesos administrativos salud'],
    ['procesos administrativos salud','administracion salud']
  ]
  if(aliases.some(([x,y])=>(a.includes(x)&&b.includes(y))||(a.includes(y)&&b.includes(x))))return true
  if(a===b||a.includes(b)||b.includes(a))return true
  const aa=new Set(a.split(' ')),bb=new Set(b.split(' '))
  const common=[...aa].filter(x=>bb.has(x)).length
  return common/Math.max(aa.size,bb.size)>=.45
}
function curriculumSubjectKey(v){
  let k=norm(v)
  const aliases=[
    [/taller de comunicaciones|competencias comunicativas/g,'competencias comunicativas'],
    [/electiva tecnologica|tecnologia de la informacion y comunicacion|tecnologias de informacion y comunicacion/g,'tecnologias informacion comunicacion'],
    [/diseno de proyectos de investigacion|diseno de proyectos|diseno proyectos|investigacion i/g,'investigacion i'],
    [/bioestadistica|estadistica aplicada a la empresa/g,'estadistica'],
    [/electiva empresarial|electiva ii/g,'electiva ii'],
    [/electiva de internacionalizacion|electiva internacionalizacion|electiva internacional|electiva iii/g,'electiva iii'],
    [/catedra litoralista para la paz/g,'catedra litoralista']
  ]
  for(const [re,to] of aliases)if(re.test(k))return to
  return k.replace(/\s+/g,' ').trim()
}
async function loadCurriculumCatalog(){
  const res=await fetch('/planes-estudio.json.gz.b64',{cache:'no-store'})
  if(!res.ok)throw new Error('HTTP '+res.status)
  const raw=(await res.text()).trim()
  const bytes=Uint8Array.from(atob(raw),ch=>ch.charCodeAt(0))
  if(typeof DecompressionStream==='undefined')throw new Error('El navegador no soporta la lectura del catálogo comprimido.')
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return JSON.parse(await new Response(stream).text())
}

function groupBy(rows,keyFn){
  const m=new Map()
  for(const r of rows){
    const key=keyFn(r)
    if(!m.has(key))m.set(key,[])
    m.get(key).push(r)
  }
  return m
}

function pct(n,d){ return d?Math.round(n/d*100):0 }

function MiniBarList({rows,labelKey='name',valueKey='lostStudents',suffix=''}) {
  const max=Math.max(1,...rows.map(r=>Number(r[valueKey]||0)))
  const severityClass=p=>{
    const n=Number(p||0)
    if(n>=40)return 'severity-critical'
    if(n>=25)return 'severity-high'
    if(n>=10)return 'severity-medium'
    return 'severity-low'
  }
  return <div className="bar-chart">
    {rows.length===0?<p className="muted">No hay información para los filtros seleccionados.</p>:rows.map((r,i)=>{
      const percentage=Number(r.pct||0)
      return <div className="bar-chart-row academic-loss-bar" key={String(r[labelKey])}>
        <div className="bar-label" title={r[labelKey]}>{r[labelKey]}</div>
        <div className="bar-track" title={`${r[labelKey]} · ${r[valueKey]} estudiantes · ${percentage}%`}>
          <div className={`bar-fill ${severityClass(percentage)}`} style={{width:`${Number(r[valueKey]||0)/max*100}%`}}/>
        </div>
        <strong>{r[valueKey]} <small>{percentage}%</small>{suffix}</strong>
      </div>
    })}
  </div>
}

function ReportTable({columns,rows,empty='No hay información para mostrar.'}) {
  return <SortableTable columns={columns} rows={rows} empty={empty}/>
}

export default function AcademicReport({rows=[],filters={}}){
  const [view,setView]=useState('resumen')
  const [search,setSearch]=useState('')
  const [selectedStudent,setSelectedStudent]=useState(null)
  const [selectedTeacher,setSelectedTeacher]=useState(null)
  const [lossCountFilter,setLossCountFilter]=useState(null)
  const [curriculum,setCurriculum]=useState([])
  const [curriculumError,setCurriculumError]=useState('')
  const [summaryModality,setSummaryModality]=useState(['Presencial'])
  const [summaryProgram,setSummaryProgram]=useState([])
  const [summaryPlan,setSummaryPlan]=useState([])
  const [summarySemester,setSummarySemester]=useState([])

  const finalRows=useMemo(()=>rows.filter(r=>r.esResultadoFinal&&r.notaFinalValida),[rows])
  const lostRows=useMemo(()=>finalRows.filter(r=>r.perdidoFinal),[finalRows])

  useEffect(()=>{
    let active=true
    loadCurriculumCatalog().then(data=>{
      if(!active)return
      setCurriculum(Array.isArray(data)?data:[])
      setCurriculumError('')
    }).catch(err=>{if(active)setCurriculumError('No fue posible cargar los planes de estudio: '+err.message)})
    return ()=>{active=false}
  },[])

  const curriculumPrograms=useMemo(()=>[...new Set(curriculum
    .filter(x=>!summaryModality.length||summaryModality.includes(x.modalidad))
    .map(x=>planProgramLabel(x.programaPlan))
    .filter(Boolean))].sort((a,b)=>a.localeCompare(b,'es')),[curriculum,summaryModality])

  const curriculumPlans=useMemo(()=>[...new Set(curriculum
    .filter(x=>
      (!summaryModality.length||summaryModality.includes(x.modalidad))&&
      (!summaryProgram.length||summaryProgram.includes(planProgramLabel(x.programaPlan)))
    )
    .map(x=>x.plan).filter(Boolean))],[curriculum,summaryModality,summaryProgram])

  const curriculumSemesters=useMemo(()=>[...new Set(curriculum
    .filter(x=>
      (!summaryModality.length||summaryModality.includes(x.modalidad))&&
      (!summaryProgram.length||summaryProgram.includes(planProgramLabel(x.programaPlan)))&&
      (!summaryPlan.length||summaryPlan.includes(x.plan))
    )
    .map(x=>Number(x.semestre)).filter(Boolean))].sort((a,b)=>a-b),[curriculum,summaryModality,summaryProgram,summaryPlan])

  const selectedCurricula=useMemo(()=>curriculum.filter(x=>
    (!summaryModality.length||summaryModality.includes(x.modalidad))&&
    summaryProgram.length>0&&summaryProgram.includes(planProgramLabel(x.programaPlan))&&
    (!summaryPlan.length||summaryPlan.includes(x.plan))&&
    (!summarySemester.length||summarySemester.includes(String(x.semestre)))
  ),[curriculum,summaryModality,summaryProgram,summaryPlan,summarySemester])

  const programAcademicRows=useMemo(()=>{
    if(!summaryProgram.length)return []
    return rows.filter(r=>
      (!summaryModality.length||summaryModality.some(m=>norm(r.modalidad)===norm(m)))&&
      summaryProgram.some(p=>programMatchesPlan(r.programa,p))
    )
  },[rows,summaryModality,summaryProgram])

  const studentPlanDetection=useMemo(()=>{
    const byStudent=groupBy(programAcademicRows,studentKey)
    const detected=new Map()
    for(const [key,rs] of byStudent){
      const matchedProgram=summaryProgram.find(p=>programMatchesPlan(rs[0]?.programa,p))
      if(!matchedProgram){detected.set(key,'Por validar');continue}
      const candidatePlans=[...new Set(curriculum
        .filter(x=>
          (!summaryModality.length||summaryModality.includes(x.modalidad))&&
          planProgramLabel(x.programaPlan)===matchedProgram
        ).map(x=>x.plan))]
      if(candidatePlans.length<=1){detected.set(key,candidatePlans[0]||'Por validar');continue}

      const studentSubjects=new Set(rs.map(r=>curriculumSubjectKey(unifiedSubject(r))).filter(Boolean))
      const scores=candidatePlans.map(planName=>{
        const set=new Set(curriculum
          .filter(x=>
            (!summaryModality.length||summaryModality.includes(x.modalidad))&&
            planProgramLabel(x.programaPlan)===matchedProgram&&x.plan===planName
          )
          .flatMap(x=>x.asignaturas||[]).map(curriculumSubjectKey))
        let matches=0
        for(const subject of studentSubjects)if(set.has(subject))matches++
        return {plan:planName,matches}
      }).sort((a,b)=>b.matches-a.matches)

      const best=scores[0],second=scores[1]
      detected.set(key,!best||best.matches===0||second&&best.matches===second.matches?'Por validar':best.plan)
    }
    return detected
  },[programAcademicRows,curriculum,summaryModality,summaryProgram])

  const matrixSubjects=useMemo(()=>{
    const seen=new Set(),out=[]
    for(const item of selectedCurricula){
      for(const subject of item.asignaturas||[]){
        const key=curriculumSubjectKey(subject)
        if(!seen.has(key)){seen.add(key);out.push(subject)}
      }
    }
    return out
  },[selectedCurricula])

  const matrixRows=useMemo(()=>{
    if(!selectedCurricula.length||!summaryProgram.length)return []
    const byStudent=groupBy(programAcademicRows,studentKey)
    const out=[]
    for(const [key,rs] of byStudent){
      const detected=studentPlanDetection.get(key)||'Por validar'
      if(summaryPlan.length&&detected!=='Por validar'&&!summaryPlan.includes(detected))continue

      const latestBySubject=new Map()
      for(const r of rs){
        const sk=curriculumSubjectKey(unifiedSubject(r))
        const current=latestBySubject.get(sk)
        const rank=Number(r.corte||0)*1000+Number(r.porcentaje||0)
        const currentRank=current?Number(current.corte||0)*1000+Number(current.porcentaje||0):-1
        if(!current||rank>=currentRank)latestBySubject.set(sk,r)
      }

      const cells={}
      for(const subject of matrixSubjects){
        const record=latestBySubject.get(curriculumSubjectKey(subject))
        if(!record){cells[subject]={estado:'No cursada',nota:null};continue}
        if(record.esResultadoFinal&&record.notaFinalValida){
          cells[subject]={estado:record.perdidoFinal?'Perdió':'Aprobó',nota:Number(record.promedio||0)}
        }else if(Number(record.porcentaje||0)>0){
          cells[subject]={estado:'En curso',nota:Number(record.promedio||0)}
        }else{
          cells[subject]={estado:'Pendiente',nota:null}
        }
      }

      out.push({
        key,
        estudiante:rs[0]?.estudiante||'Sin nombre',
        documento:rs[0]?.documento||key,
        programa:cleanProgram(rs[0]?.programa),
        planDetectado:detected,
        cells
      })
    }
    return out.sort((a,b)=>a.estudiante.localeCompare(b.estudiante,'es'))
  },[selectedCurricula,summaryProgram,summaryPlan,programAcademicRows,studentPlanDetection,matrixSubjects])

  const planValidationCount=useMemo(()=>[...studentPlanDetection.values()].filter(x=>x==='Por validar').length,[studentPlanDetection])

  function clearProgramSummaryFilters(){
    setSummaryModality([])
    setSummaryProgram([])
    setSummaryPlan([])
    setSummarySemester([])
  }

  const students=useMemo(()=>new Set(finalRows.map(studentKey).filter(Boolean)),[finalRows])
  const lostStudents=useMemo(()=>new Set(lostRows.map(studentKey).filter(Boolean)),[lostRows])
  const lostSubjects=lostRows.length
  const programsWithLoss=useMemo(()=>new Set(lostRows.map(r=>r.programa).filter(Boolean)),[lostRows])

  const programRows=useMemo(()=>{
    return [...groupBy(finalRows,r=>r.programa||'Sin programa')].map(([name,rs])=>{
      const s=new Set(rs.map(studentKey).filter(Boolean))
      const lost=rs.filter(r=>r.perdidoFinal)
      const ls=new Set(lost.map(studentKey).filter(Boolean))
      return {name:cleanProgram(name),students:s.size,lostStudents:ls.size,lostSubjects:lost.length,pct:pct(ls.size,s.size)}
    }).filter(r=>r.lostStudents>0).sort((a,b)=>b.lostStudents-a.lostStudents||b.lostSubjects-a.lostSubjects)
  },[finalRows])

  const teacherRows=useMemo(()=>{
    return [...groupBy(finalRows,r=>r.docente||'Sin docente')].map(([name,rs])=>{
      const s=new Set(rs.map(studentKey).filter(Boolean))
      const lost=rs.filter(r=>r.perdidoFinal)
      const ls=new Set(lost.map(studentKey).filter(Boolean))
      return {name,students:s.size,lostStudents:ls.size,lostSubjects:lost.length,pct:pct(ls.size,s.size)}
    }).filter(r=>r.lostStudents>0).sort((a,b)=>b.lostStudents-a.lostStudents||b.lostSubjects-a.lostSubjects)
  },[finalRows])

  const teacherProgramRows=useMemo(()=>{
    if(!selectedTeacher)return []
    const rowsForTeacher=finalRows.filter(r=>r.docente===selectedTeacher.name)
    return [...groupBy(rowsForTeacher,r=>r.programa||'Sin programa')].map(([name,rs])=>{
      const students=new Set(rs.map(studentKey).filter(Boolean))
      const lost=rs.filter(r=>r.perdidoFinal)
      const lostStudents=new Set(lost.map(studentKey).filter(Boolean))
      return {
        _key:name,
        programa:cleanProgram(name),
        evaluados:students.size,
        conPerdidas:lostStudents.size,
        asignaturasPerdidas:lost.length,
        pct:students.size?Math.round(lostStudents.size/students.size*100):0
      }
    }).filter(r=>r.conPerdidas>0)
      .sort((a,b)=>b.conPerdidas-a.conPerdidas||b.asignaturasPerdidas-a.asignaturasPerdidas)
  },[selectedTeacher,finalRows])

  const modalityRows=useMemo(()=>{
    return [...groupBy(finalRows,r=>r.modalidad||'Sin modalidad')].map(([name,rs])=>{
      const s=new Set(rs.map(studentKey).filter(Boolean))
      const lost=rs.filter(r=>r.perdidoFinal)
      const ls=new Set(lost.map(studentKey).filter(Boolean))
      return {name,students:s.size,lostStudents:ls.size,lostSubjects:lost.length,pct:pct(ls.size,s.size)}
    }).sort((a,b)=>b.lostStudents-a.lostStudents)
  },[finalRows])

  const subjectRows=useMemo(()=>{
    return [...groupBy(finalRows,r=>unifiedSubject(r))].map(([name,rs])=>{
      const s=new Set(rs.map(studentKey).filter(Boolean))
      const lost=rs.filter(r=>r.perdidoFinal)
      const ls=new Set(lost.map(studentKey).filter(Boolean))
      return {name,students:s.size,lostStudents:ls.size,lostSubjects:lost.length,pct:pct(ls.size,s.size)}
    }).filter(r=>r.lostStudents>0).sort((a,b)=>b.lostStudents-a.lostStudents||b.pct-a.pct)
  },[finalRows])

  const studentSummaryRows=useMemo(()=>{
    const lostStudentIds=new Set(lostRows.map(studentKey).filter(Boolean))
    const groups=new Map()

    for(const r of finalRows){
      const key=studentKey(r)
      if(!key || !lostStudentIds.has(key))continue

      if(!groups.has(key))groups.set(key,{
        _key:key,
        estudiante:r.estudiante,
        documento:r.documento,
        programas:new Set(),
        modalidades:new Set(),
        matriculadas:new Set(),
        perdidas:new Set()
      })

      const g=groups.get(key)
      g.programas.add(cleanProgram(r.programa))
      g.modalidades.add(r.modalidad||'Sin modalidad')

      // Para el consolidado académico se usa el nombre unificado, no el código
      // original, porque materias equivalentes pueden tener códigos diferentes.
      const subjectKey=[unifiedSubject(r).toLowerCase(),r.bloque||''].join('|')
      g.matriculadas.add(subjectKey)
      if(r.perdidoFinal)g.perdidas.add(subjectKey)
    }

    return [...groups.values()].map(g=>({
      ...g,
      programa:[...g.programas].join(' / '),
      modalidad:[...g.modalidades].join(' / '),
      matriculadas:g.matriculadas.size,
      perdidas:g.perdidas.size,
      pctPerdidas:g.matriculadas.size?Math.round(g.perdidas.size/g.matriculadas.size*100):0
    })).sort((a,b)=>b.perdidas-a.perdidas||a.estudiante.localeCompare(b.estudiante,'es'))
  },[finalRows,lostRows])

  const lossCountDistribution=useMemo(()=>{
    const counts=new Map()
    for(const student of studentSummaryRows){
      counts.set(student.perdidas,(counts.get(student.perdidas)||0)+1)
    }
    return [...counts.entries()]
      .map(([lostCount,students])=>({lostCount,students}))
      .sort((a,b)=>b.lostCount-a.lostCount)
  },[studentSummaryRows])

  const filteredStudentSummaryRows=useMemo(()=>{
    if(lossCountFilter===null)return studentSummaryRows
    return studentSummaryRows.filter(r=>r.perdidas===lossCountFilter)
  },[studentSummaryRows,lossCountFilter])

  function openLossCountStudents(count){
    setLossCountFilter(count)
    setView('programas')
  }

  const selectedStudentRows=useMemo(()=>{
    if(!selectedStudent)return []
    return finalRows
      .filter(r=>studentKey(r)===selectedStudent.documento)
      .map(r=>({
        _key:[r.documento,r.asignatura,r.bloque,r.corte].join('|'),
        asignatura:unifiedSubject(r),
        asignaturaOriginal:r.asignatura,
        docente:r.docente,
        bloque:r.modalidad?.toLowerCase().includes('virtual')?(r.bloque||'—'):'—',
        nota:Number(r.promedio||0).toFixed(2),
        estado:r.perdidoFinal?'Perdió':'Aprobó'
      }))
      .sort((a,b)=>a.asignatura.localeCompare(b.asignatura,'es'))
  },[selectedStudent,finalRows])

  const detailRows=useMemo(()=>lostRows.map(r=>({
    _key:[r.documento,r.programa,r.asignatura,r.bloque,r.corte].join('|'),
    estudiante:r.estudiante,
    documento:r.documento,
    programa:cleanProgram(r.programa),
    modalidad:r.modalidad,
    bloque:r.modalidad?.toLowerCase().includes('virtual')?(r.bloque||'—'):'—',
    asignatura:unifiedSubject(r),
    asignaturaOriginal:r.asignatura,
    docente:r.docente,
    nota:Number(r.promedio||0).toFixed(2),
    estado:'Perdió'
  })).filter(r=>{
    const q=search.trim().toLowerCase()
    if(!q)return true
    return [r.estudiante,r.documento,r.programa,r.modalidad,r.asignatura,r.docente].some(v=>String(v||'').toLowerCase().includes(q))
  }).sort((a,b)=>a.estudiante.localeCompare(b.estudiante,'es')||a.asignatura.localeCompare(b.asignatura,'es')),[lostRows,search])

  function downloadDetail(){
    const headers=['Estudiante','Identificación','Programa','Modalidad','Bloque','Asignatura','Docente','Nota definitiva','Estado']
    const data=detailRows.map(r=>[r.estudiante,r.documento,r.programa,r.modalidad,r.bloque,r.asignatura,r.docente,r.nota,r.estado])
    const csv=[headers,...data].map(row=>row.map(v=>`"${String(v??'').replace(/"/g,'""')}"`).join(',')).join('\n')
    const blob=new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'})
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='informe-academico-perdidas.csv';a.click();URL.revokeObjectURL(a.href)
  }

  const periodLabel=Array.isArray(filters.periodo)?(filters.periodo.length?filters.periodo.join(', '):'Todos'):(filters.periodo||'Todos')

  return <section>
    <div className="page-title"><div><h1>Informe Académico</h1><p>Resultados definitivos y pérdidas académicas · Periodo {periodLabel}</p></div></div>

    <div style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:18}}>
      {[['resumen','Resumen académico'],['programas','Programas y docentes'],['detalle','Detalle de estudiantes'],['programa-resumen','Resumen por programa']].map(([id,label])=>
        <button key={id} className={view===id?'primary inline':'refresh'} onClick={()=>setView(id)}>{label}</button>
      )}
    </div>

    {view==='resumen'&&<>
      <div className="stats">
        <div className="card stat"><span>Estudiantes evaluados</span><strong>{students.size}</strong><small>con resultado final válido</small></div>
        <div className="card stat risk"><span>Estudiantes con pérdidas</span><strong>{lostStudents.size}</strong><small>{pct(lostStudents.size,students.size)}% de los evaluados</small></div>
        <div className="card stat"><span>Asignaturas perdidas</span><strong>{lostSubjects}</strong><small>registros definitivos con nota menor a 3,0</small></div>
        <div className="card stat"><span>Programas con pérdidas</span><strong>{programsWithLoss.size}</strong><small>en el filtro actual</small></div>
      </div>

      <div className="analytics-grid">
        <section className="card page-card analytics-card">
          <div className="section-head"><div><h2>Programas con más pérdidas</h2><p className="muted">Estudiantes únicos con al menos una asignatura perdida</p></div></div>
          <MiniBarList rows={programRows.slice(0,6)}/>
        </section>
        <section className="card page-card analytics-card">
          <div className="section-head"><div><h2>Pérdidas por modalidad</h2><p className="muted">Comparativo de estudiantes con pérdida definitiva</p></div></div>
          <ReportTable columns={[
            {key:'name',label:'Modalidad'},
            {key:'students',label:'Evaluados',numeric:true},
            {key:'lostStudents',label:'Con pérdidas',numeric:true},
            {key:'lostSubjects',label:'Asignaturas perdidas',numeric:true},
            {key:'pct',label:'% con pérdidas',numeric:true,render:r=><b>{r.pct}%</b>}
          ]} rows={modalityRows}/>
        </section>
        <section className="card page-card analytics-card">
          <div className="section-head"><div><h2>Asignaturas con más pérdidas</h2><p className="muted">Top 6 por estudiantes que reprobaron</p></div></div>
          <MiniBarList rows={subjectRows.slice(0,6)}/>
        </section>
        <section className="card page-card analytics-card">
          <div className="section-head"><div><h2>Docentes con más pérdidas registradas</h2><p className="muted">Contexto académico según resultados definitivos de sus asignaturas</p></div></div>
          <MiniBarList rows={teacherRows.slice(0,6)}/>
        </section>
      </div>

      <section className="card page-card" style={{marginTop:18}}>
        <div className="section-head"><div><h2>Estudiantes por número de asignaturas perdidas</h2><p className="muted">Distribución de estudiantes únicos según la cantidad de asignaturas perdidas definitivamente.</p></div></div>
        <ReportTable columns={[
          {key:'lostCount',label:'Asignaturas perdidas',numeric:true},
          {key:'students',label:'Número de estudiantes',numeric:true,render:r=><button type="button" className="count-link-btn" title={`Ver estudiantes con ${r.lostCount} asignaturas perdidas`} onClick={()=>openLossCountStudents(r.lostCount)}><span className="pill red">{r.students}</span></button>}
        ]} rows={lossCountDistribution}/>
      </section>

      <section className="card page-card" style={{marginTop:18}}>
        <div className="section-head"><div><h2>Hallazgos académicos</h2><p className="muted">Lectura rápida del filtro actual</p></div></div>
        <div className="source-grid">
          <div><span>Incidencia general</span><b>{pct(lostStudents.size,students.size)}% de estudiantes con al menos una pérdida</b></div>
          <div><span>Programa con más pérdidas</span><b>{programRows[0]?programRows[0].name:'Sin pérdidas'}</b></div>
          <div><span>Asignatura con más pérdidas</span><b>{subjectRows[0]?subjectRows[0].name:'Sin pérdidas'}</b></div>
          <div><span>Modalidad con más estudiantes con pérdidas</span><b>{modalityRows[0]?modalityRows[0].name:'Sin información'}</b></div>
        </div>
      </section>
    </>}

    {view==='programas'&&<>
      <section className="card page-card" style={{marginBottom:18}}>
        <div className="section-head"><div><h2>Docentes</h2><p className="muted">Resultados asociados a sus asignaturas calificadas</p></div></div>
        <ReportTable columns={[
          {key:'name',label:'Docente'},{key:'students',label:'Estudiantes evaluados',numeric:true},{key:'lostStudents',label:'Con pérdidas',numeric:true},
          {key:'lostSubjects',label:'Asignaturas perdidas',numeric:true},{key:'pct',label:'% con pérdidas',numeric:true,render:r=><span className={r.pct>=30?'pill red':'pill'}>{r.pct}%</span>},
          {key:'detalle',label:'',sortable:false,stickyRight:true,render:r=><button type="button" className="detail-eye-btn" title="Ver programas con pérdidas" onClick={()=>setSelectedTeacher(r)}><Eye size={18}/></button>}
        ]} rows={teacherRows}/>
      </section>

      <section className="card page-card" style={{marginBottom:18}}>
        <div className="section-head"><div><h2>Programas</h2><p className="muted">Ordenados por estudiantes con pérdidas</p></div></div>
        <ReportTable columns={[
          {key:'name',label:'Programa'},{key:'students',label:'Evaluados',numeric:true},{key:'lostStudents',label:'Estudiantes con pérdidas',numeric:true},
          {key:'lostSubjects',label:'Asignaturas perdidas',numeric:true},{key:'pct',label:'% con pérdidas',numeric:true,render:r=><span className={r.pct>=30?'pill red':'pill'}>{r.pct}%</span>}
        ]} rows={programRows}/>
      </section>

      <section className="card page-card" style={{marginBottom:18}}>
        <div className="section-head"><div><h2>Asignaturas</h2><p className="muted">Asignaturas unificadas ordenadas por estudiantes con pérdidas</p></div></div>
        <ReportTable columns={[
          {key:'name',label:'Asignatura unificada'},
          {key:'students',label:'Estudiantes evaluados',numeric:true},
          {key:'lostStudents',label:'Estudiantes con pérdidas',numeric:true},
          {key:'lostSubjects',label:'Registros de pérdida',numeric:true},
          {key:'pct',label:'% con pérdidas',numeric:true,render:r=><span className={r.pct>=30?'pill red':'pill'}>{r.pct}%</span>}
        ]} rows={subjectRows}/>
      </section>

      <section className="card page-card">
        <div className="section-head">
          <div>
            <h2>{lossCountFilter===null?'Estudiantes con pérdidas':`Estudiantes con ${lossCountFilter} asignatura${lossCountFilter===1?'':'s'} perdida${lossCountFilter===1?'':'s'}`}</h2>
            <p className="muted">{lossCountFilter===null?'Asignaturas matriculadas frente a asignaturas perdidas definitivamente':`Listado filtrado desde el resumen académico · ${filteredStudentSummaryRows.length} estudiantes`}</p>
          </div>
          {lossCountFilter!==null&&<button type="button" className="refresh" onClick={()=>setLossCountFilter(null)}>Ver todos</button>}
        </div>
        <ReportTable columns={[
          {key:'estudiante',label:'Estudiante'},
          {key:'documento',label:'Identificación'},
          {key:'programa',label:'Programa'},
          {key:'modalidad',label:'Modalidad'},
          {key:'matriculadas',label:'Asignaturas matriculadas',numeric:true},
          {key:'perdidas',label:'Asignaturas perdidas',numeric:true,render:r=><span className="pill red">{r.perdidas}</span>},
          {key:'pctPerdidas',label:'% de asignaturas perdidas',numeric:true,render:r=><b>{r.pctPerdidas}%</b>},
          {key:'detalle',label:'Vista detallada',sortable:false,render:r=><button type="button" className="detail-eye-btn" title="Ver detalle del estudiante" onClick={()=>setSelectedStudent(r)}><Eye size={18}/></button>}
        ]} rows={filteredStudentSummaryRows}/>
      </section>

    </>}

    {view==='programa-resumen'&&<section className="card page-card program-summary-card">
      <div className="section-head"><div><h2>Resumen por programa</h2><p className="muted">Estado de las asignaturas por estudiante, plan de estudios y semestre.</p></div></div>

      {curriculumError&&<div className="banner danger">{curriculumError}</div>}

      <div className="program-summary-filters">
        <label>Modalidad
          <StyledSelect multiple value={summaryModality} onChange={e=>{setSummaryModality(e.target.value);setSummaryProgram([]);setSummaryPlan([]);setSummarySemester([])}}>
            <option value="">Todas</option><option value="Presencial">Presencial</option><option value="Virtual">Virtual</option>
          </StyledSelect>
        </label>
        <label>Programa
          <StyledSelect multiple value={summaryProgram} onChange={e=>{setSummaryProgram(e.target.value);setSummaryPlan([]);setSummarySemester([])}}>
            <option value="">Todos los programas</option>
            {curriculumPrograms.map(p=><option key={p} value={p}>{p}</option>)}
          </StyledSelect>
        </label>
        <label>Plan de estudios
          <StyledSelect multiple value={summaryPlan} onChange={e=>{setSummaryPlan(e.target.value);setSummarySemester([])}}>
            <option value="">Todos los planes</option>
            {curriculumPlans.map(p=><option key={p} value={p}>{p==='Renovado'?'Plan renovado':'Plan anterior'}</option>)}
          </StyledSelect>
        </label>
        <label>Semestre
          <StyledSelect multiple value={summarySemester} onChange={e=>setSummarySemester(e.target.value)}>
            <option value="">Todos los semestres</option>
            {curriculumSemesters.map(s=><option key={s} value={String(s)}>Semestre {s}</option>)}
          </StyledSelect>
        </label>
        <button type="button" className="ghost program-summary-clear" onClick={clearProgramSummaryFilters}>Limpiar filtros</button>
      </div>

      <div className="program-summary-meta">
        <span><b>{matrixRows.length}</b> estudiantes identificados en la selección</span>
        <span><b>{matrixSubjects.length}</b> asignaturas visibles</span>
        {curriculumPlans.length>1&&<span className={planValidationCount?'summary-warning':''}><b>{planValidationCount}</b> estudiantes con plan por validar</span>}
      </div>

      <div className="program-matrix-wrap">
        <table className="program-matrix">
          <thead><tr>
            <th className="program-matrix-student">Estudiante</th>
            {matrixSubjects.map(subject=><th key={subject} title={subject}>{subject}</th>)}
          </tr></thead>
          <tbody>
            {matrixRows.length===0?<tr><td colSpan={Math.max(1,matrixSubjects.length+1)} className="program-matrix-empty">{summaryProgram.length?'No hay estudiantes identificados para esta combinación.':'Selecciona uno o más programas para visualizar los estudiantes.'}</td></tr>:
            matrixRows.map(student=><tr key={student.key}>
              <td className="program-matrix-student"><strong>{student.estudiante}</strong><small>{student.documento}</small></td>
              {matrixSubjects.map(subject=>{
                const cell=student.cells[subject]||{estado:'No cursada',nota:null}
                const cls=cell.estado==='Aprobó'?'is-approved':cell.estado==='Perdió'?'is-lost':cell.estado==='En curso'?'is-current':cell.estado==='Pendiente'?'is-pending':'is-empty'
                return <td key={subject}><div className={'program-status-cell '+cls}><b>{cell.nota===null?'—':cell.nota.toFixed(1)}</b><span>{cell.estado}</span></div></td>
              })}
            </tr>)}
          </tbody>
        </table>
      </div>

      <div className="program-summary-legend">
        <span><i className="is-approved"/>Aprobó</span><span><i className="is-lost"/>Perdió</span><span><i className="is-current"/>En curso</span><span><i className="is-pending"/>Pendiente</span><span><i className="is-empty"/>No cursada</span>
      </div>
    </section>}

    {view==='detalle'&&<section className="card page-card">
      <div className="section-head"><div><h2>Detalle de estudiantes con pérdidas</h2><p className="muted">Una fila por asignatura perdida definitivamente</p></div>
        <button className="refresh" onClick={downloadDetail}><FileDown size={16}/>Descargar CSV</button>
      </div>
      <div style={{marginBottom:16}}>
        <input type="search" placeholder="Buscar estudiante, identificación, programa, asignatura o docente" value={search} onChange={e=>setSearch(e.target.value)} style={{width:'100%',maxWidth:560,padding:'11px 12px',border:'1px solid #d7d1e4',borderRadius:9}}/>
      </div>
      <p className="muted">{detailRows.length} asignaturas perdidas en el listado</p>
      <ReportTable columns={[
        {key:'estudiante',label:'Estudiante'},{key:'documento',label:'Identificación'},{key:'programa',label:'Programa'},
        {key:'modalidad',label:'Modalidad'},{key:'bloque',label:'Bloque'},{key:'asignatura',label:'Asignatura'},
        {key:'docente',label:'Docente'},{key:'nota',label:'Nota definitiva',numeric:true,render:r=><span className="pill red">{r.nota}</span>},{key:'estado',label:'Estado'}
      ]} rows={detailRows}/>
    </section>}
    {selectedTeacher&&<div className="academic-modal-backdrop" onClick={()=>setSelectedTeacher(null)}>
      <div className="academic-modal" onClick={e=>e.stopPropagation()}>
        <div className="academic-modal-head">
          <div>
            <h2>{selectedTeacher.name}</h2>
            <p>Programas con asignaturas perdidas asociadas al docente</p>
          </div>
          <button type="button" className="ghost small" onClick={()=>setSelectedTeacher(null)}><X size={17}/>Cerrar</button>
        </div>

        <div className="academic-modal-stats">
          <div><span>Estudiantes evaluados</span><strong>{selectedTeacher.students}</strong></div>
          <div><span>Estudiantes con pérdidas</span><strong>{selectedTeacher.lostStudents}</strong></div>
          <div><span>Asignaturas perdidas</span><strong>{selectedTeacher.lostSubjects}</strong></div>
        </div>

        <div className="section-head" style={{marginTop:18}}>
          <div><h3>Programas con pérdidas</h3><p className="muted">Resultados definitivos por programa</p></div>
        </div>

        <ReportTable columns={[
          {key:'programa',label:'Programa'},
          {key:'evaluados',label:'Estudiantes evaluados',numeric:true},
          {key:'conPerdidas',label:'Con pérdidas',numeric:true},
          {key:'asignaturasPerdidas',label:'Asignaturas perdidas',numeric:true},
          {key:'pct',label:'% con pérdidas',numeric:true,render:r=><span className={r.pct>=30?'pill red':'pill'}>{r.pct}%</span>}
        ]} rows={teacherProgramRows}/>
      </div>
    </div>}

    {selectedStudent&&<div className="academic-modal-backdrop" onClick={()=>setSelectedStudent(null)}>
      <div className="academic-modal" onClick={e=>e.stopPropagation()}>
        <div className="academic-modal-head">
          <div>
            <h2>{selectedStudent.estudiante}</h2>
            <p>{selectedStudent.documento} · {selectedStudent.programa} · {selectedStudent.modalidad}</p>
          </div>
          <button type="button" className="ghost small" onClick={()=>setSelectedStudent(null)}><X size={17}/>Cerrar</button>
        </div>

        <div className="academic-modal-stats">
          <div><span>Asignaturas matriculadas</span><strong>{selectedStudent.matriculadas}</strong></div>
          <div><span>Asignaturas perdidas</span><strong>{selectedStudent.perdidas}</strong></div>
          <div><span>% de asignaturas perdidas</span><strong>{selectedStudent.pctPerdidas}%</strong></div>
        </div>

        <div className="section-head" style={{marginTop:18}}><div><h3>Detalle académico</h3><p className="muted">Resultados definitivos registrados para el estudiante</p></div></div>
        <ReportTable columns={[
          {key:'asignatura',label:'Asignatura'},
          {key:'docente',label:'Docente'},
          {key:'bloque',label:'Bloque'},
          {key:'nota',label:'Nota definitiva',numeric:true,render:r=><span className={r.estado==='Perdió'?'pill red':'pill'}>{r.nota}</span>},
          {key:'estado',label:'Estado'}
        ]} rows={selectedStudentRows}/>
      </div>
    </div>}

  </section>
}
