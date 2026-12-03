import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'

export default function StyledSelect({value,onChange,children,disabled=false,className='',ariaLabel,multiple=false}){
  const [open,setOpen]=useState(false)
  const rootRef=useRef(null)

  const options=useMemo(()=>React.Children.toArray(children)
    .filter(child=>React.isValidElement(child))
    .map((child,index)=>{
      const childValue=child.props.value!==undefined?child.props.value:
        (typeof child.props.children==='string'||typeof child.props.children==='number'?String(child.props.children):'')
      return {value:String(childValue??''),label:child.props.children,disabled:!!child.props.disabled,key:child.key??index}
    }),[children])

  const selectedValues=multiple
    ? (Array.isArray(value)?value.map(String):[])
    : [String(value??'')]
  const selected=options.find(o=>selectedValues.includes(o.value))||options[0]

  useEffect(()=>{
    const close=(event)=>{
      if(rootRef.current&&!rootRef.current.contains(event.target))setOpen(false)
    }
    document.addEventListener('pointerdown',close)
    return ()=>document.removeEventListener('pointerdown',close)
  },[])

  useEffect(()=>{if(disabled)setOpen(false)},[disabled])

  function emit(next){
    onChange?.({target:{value:next}})
  }

  function choose(option){
    if(disabled||option.disabled)return
    if(!multiple){
      emit(option.value)
      setOpen(false)
      return
    }

    const allOption=option.value===''
    if(allOption){
      emit([])
      return
    }

    const exists=selectedValues.includes(option.value)
    const next=exists
      ? selectedValues.filter(v=>v!==option.value && v!=='')
      : [...selectedValues.filter(v=>v!==''),option.value]
    emit(next)
  }

  function handleKeyDown(event){
    if(disabled)return
    if(event.key==='Escape'){setOpen(false);return}
    if(event.key==='Enter'||event.key===' '||event.key==='ArrowDown'){
      event.preventDefault()
      setOpen(true)
    }
  }

  const displayLabel=(()=>{
    if(!multiple)return selected?.label??'Seleccionar'
    const chosen=options.filter(o=>o.value!==''&&selectedValues.includes(o.value))
    if(!chosen.length)return options.find(o=>o.value==='')?.label??'Todos'
    if(chosen.length===1)return chosen[0].label
    return chosen.length+' seleccionados'
  })()

  return <div ref={rootRef} className={'styled-select '+className+(open?' is-open':'')+(disabled?' is-disabled':'')}>
    <button
      type="button"
      className="styled-select-trigger"
      disabled={disabled}
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-label={ariaLabel}
      onClick={()=>setOpen(v=>!v)}
      onKeyDown={handleKeyDown}
    >
      <span className="styled-select-value">{displayLabel}</span>
      <ChevronDown size={15} className="styled-select-chevron"/>
    </button>

    {open&&<div className="styled-select-menu" role="listbox" aria-multiselectable={multiple||undefined} aria-label={ariaLabel}>
      {options.map(option=>{
        const active=multiple
          ? (option.value===''?selectedValues.filter(v=>v!=='').length===0:selectedValues.includes(option.value))
          : option.value===String(value??'')
        return <button
          type="button"
          key={option.key}
          role="option"
          aria-selected={active}
          disabled={option.disabled}
          className={'styled-select-option'+(active?' is-selected':'')}
          onClick={()=>choose(option)}
        >
          <span className={'styled-select-check'+(active?' is-checked':'')} aria-hidden="true">
            {active&&<Check size={13} strokeWidth={3}/>}
          </span>
          <span className="styled-select-option-label">{option.label}</span>
        </button>
      })}
    </div>}
  </div>
}
