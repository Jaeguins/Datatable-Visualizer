import { useRef, useEffect, useCallback } from 'react'
import SchemaBox from './SchemaBox'
import ConnectionLines from './ConnectionLines'

const MIN_SCALE = 0.08
const MAX_SCALE = 4.0
const MIN_WIDTH = 120

export default function Canvas({
  tables, visual, viewport, selectedTables, highlightedTables, highlightedEdges,
  pathSteps,
  setVisual, setSelectedTables, setViewport,
}) {
  const { x, y, scale } = viewport
  const canvasRef  = useRef(null)
  const dragState  = useRef(null)

  // 최신 state를 이벤트 핸들러에서 stale closure 없이 참조하기 위한 ref
  const visualRef   = useRef(visual)
  const viewportRef = useRef(viewport)
  const selectedRef = useRef(selectedTables)
  useEffect(() => { visualRef.current   = visual },        [visual])
  useEffect(() => { viewportRef.current = viewport },      [viewport])
  useEffect(() => { selectedRef.current = selectedTables }, [selectedTables])

  // 박스 드래그 시작 (SchemaBox에서 호출)
  const handleBoxDragStart = useCallback((tableName, mode, e) => {
    e.preventDefault()

    // 선택 처리: 박스가 미선택 상태이면 선택 확정 후 드래그
    let currentSelected = selectedRef.current
    if (!currentSelected.has(tableName)) {
      currentSelected = (e.ctrlKey || e.metaKey)
        ? new Set([...currentSelected, tableName])
        : new Set([tableName])
      setSelectedTables(currentSelected)
    }

    const curVisual = visualRef.current
    const curScale  = viewportRef.current.scale

    if (mode === 'move') {
      const startPositions = {}
      for (const name of currentSelected) {
        if (curVisual[name]) startPositions[name] = { x: curVisual[name].x, y: curVisual[name].y }
      }
      dragState.current = { mode: 'move', startX: e.clientX, startY: e.clientY, startPositions, scale: curScale }
    } else {
      const startWidths = {}
      for (const name of currentSelected) {
        if (curVisual[name]) startWidths[name] = curVisual[name].width
      }
      dragState.current = { mode: 'resize', startX: e.clientX, startWidths, scale: curScale }
    }
  }, [setSelectedTables])

  // 박스 클릭 선택 (드래그 없이 클릭만 할 때)
  const handleBoxClick = useCallback((tableName, e) => {
    e.stopPropagation()
    setSelectedTables(prev => {
      if (e.ctrlKey || e.metaKey) {
        const next = new Set(prev)
        next.has(tableName) ? next.delete(tableName) : next.add(tableName)
        return next
      }
      return new Set([tableName])
    })
  }, [setSelectedTables])

  // 캔버스 배경 mousedown → 선택 해제 + pan 시작
  const handleCanvasMouseDown = useCallback((e) => {
    if (e.button !== 0) return
    setSelectedTables(new Set())
    const v = viewportRef.current
    dragState.current = { mode: 'pan', startX: e.clientX - v.x, startY: e.clientY - v.y }
    canvasRef.current?.setAttribute('data-panning', 'true')
  }, [setSelectedTables])

  // document-level mousemove / mouseup
  useEffect(() => {
    const handleMouseMove = (e) => {
      const ds = dragState.current
      if (!ds) return

      if (ds.mode === 'pan') {
        setViewport(v => ({ ...v, x: e.clientX - ds.startX, y: e.clientY - ds.startY }))
      } else if (ds.mode === 'move') {
        // 스케일 보정: 화면 1px 이동 = 캔버스 좌표 1/scale px 이동
        const dx = (e.clientX - ds.startX) / ds.scale
        const dy = (e.clientY - ds.startY) / ds.scale
        setVisual(v => {
          const next = { ...v }
          for (const [name, start] of Object.entries(ds.startPositions)) {
            next[name] = { ...v[name], x: start.x + dx, y: start.y + dy }
          }
          return next
        })
      } else if (ds.mode === 'resize') {
        const dx = (e.clientX - ds.startX) / ds.scale
        setVisual(v => {
          const next = { ...v }
          for (const [name, startW] of Object.entries(ds.startWidths)) {
            next[name] = { ...v[name], width: Math.max(MIN_WIDTH, startW + dx) }
          }
          return next
        })
      }
    }

    const handleMouseUp = () => {
      dragState.current = null
      canvasRef.current?.removeAttribute('data-panning')
    }

    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup',   handleMouseUp)
    return () => {
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mouseup',   handleMouseUp)
    }
  }, [setVisual, setViewport])

  // wheel zoom — passive: false 필요 (JSX에선 passive가 기본이라 직접 등록)
  useEffect(() => {
    const el = canvasRef.current
    if (!el) return
    const handleWheel = (e) => {
      e.preventDefault()
      const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1
      setViewport(v => {
        const newScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, v.scale * factor))
        const f = newScale / v.scale
        return {
          scale: newScale,
          x: e.clientX - (e.clientX - v.x) * f,
          y: e.clientY - (e.clientY - v.y) * f,
        }
      })
    }
    el.addEventListener('wheel', handleWheel, { passive: false })
    return () => el.removeEventListener('wheel', handleWheel)
  }, [setViewport])

  return (
    <div className="canvas" ref={canvasRef} onMouseDown={handleCanvasMouseDown}>
      <div
        className="canvas-inner"
        style={{ transform: `translate(${x}px, ${y}px) scale(${scale})` }}
      >
        <ConnectionLines tables={tables} visual={visual} highlightedEdges={highlightedEdges} />
        {Object.entries(tables).map(([name, table]) => {
          const pos = visual[name]
          if (!pos) return null
          return (
            <SchemaBox
              key={name}
              tableName={name}
              table={table}
              visual={pos}
              isSelected={selectedTables.has(name)}
              isHighlighted={highlightedTables.has(name)}
              pathStep={pathSteps?.get(name) ?? null}
              onDragStart={(mode, e) => handleBoxDragStart(name, mode, e)}
              onClick={(e) => handleBoxClick(name, e)}
            />
          )
        })}
      </div>
    </div>
  )
}
