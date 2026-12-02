import React, { useMemo, useState } from 'react'

function compareValues(a,b,numeric){
  if(numeric){
    const an=Number(a), bn=Number(b)
    const av=Number.isFinite(an)?an:Number.NEGATIVE_INFINITY
    const bv=Number.isFinite(bn)?bn:Number.NEGATIVE_INFINITY
    return av-bv
  }
  return String(a??'').localeCompare(String(b??''),'es',{numeric:true,sensitivity:'base'})
}

export default function SortableTable({columns,rows,empty='No hay información para mostrar.',className='',rowKey}){
  const [sort,setSort]=useState({key:'',dir:''})

  const sortedRows=useMemo(()=>{
    if(!sort.key||!sort.dir)return rows
    const col=columns.find(c=>c.key===sort.key)
    if(!col||col.sortable===false)return rows
    return [...rows].sort((a,b)=>{
      const av=col.sortValue?col.sortValue(a):a?.[col.key]
      const bv=col.sortValue?col.sortValue(b):b?.[col.key]
      const autoNumeric=col.numeric===true || (col.numeric!==false && av!=='' && bv!=='' && Number.isFinite(Number(av)) && Number.isFinite(Number(bv)))
      const cmp=compareValues(av,bv,autoNumeric)
      return sort.dir==='asc'?cmp:-cmp
    })
  },[rows,columns,sort])

  function toggle(col){
    if(col.sortable===false)return
    setSort(current=>{
      if(current.key!==col.key)return {key:col.key,dir:'asc'}
      if(current.dir==='asc')return {key:col.key,dir:'desc'}
      return {key:'',dir:''}
    })
  }

  return <div className="table-wrap">
    <table className={className}>
      <thead><tr>{columns.map(col=>{
        const active=sort.key===col.key
        const arrow=active?(sort.dir==='asc'?'↑':'↓'):'↕'
        return <th key={col.key} className={(active?'sortable-th active-sort':'sortable-th')+(col.stickyRight?' sticky-right-col':'')}>
          <button type="button" className="sort-header" onClick={()=>toggle(col)} disabled={col.sortable===false} title={col.sortable===false?'':'Ordenar por '+col.label}>
            <span>{col.label}</span>{col.sortable!==false&&<span className="sort-arrow">{arrow}</span>}
          </button>
        </th>
      })}</tr></thead>
      <tbody>
        {sortedRows.length===0?<tr><td colSpan={columns.length} className="empty">{empty}</td></tr>:
          sortedRows.map((r,i)=><tr key={rowKey?rowKey(r,i):(r?._key??i)}>{columns.map(col=><td key={col.key} className={col.stickyRight?'sticky-right-col':''}>{col.render?col.render(r):r?.[col.key]}</td>)}</tr>)}
      </tbody>
    </table>
  </div>
}