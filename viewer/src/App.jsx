import { useState, useCallback } from 'react'
import Toolbar from './components/Toolbar'
import Canvas from './components/Canvas'
import ChecklistPanel from './components/ChecklistPanel'
import PathFinder from './components/PathFinder'
import useCacheFile from './hooks/useCacheFile'
import usePathFinder from './hooks/usePathFinder'
import { autoLayout, needsAutoLayout } from './utils/autoLayout'

export default function App() {
  const [cacheData,           setCacheData]           = useState(null)
  const [filePath,            setFilePath]            = useState(() => localStorage.getItem('lastCacheFile') ?? '')
  const [viewport,            setViewport]            = useState({ x: 0, y: 0, scale: 1.0 })
  const [visual,              setVisual]              = useState({})
  const [selectedTables,      setSelectedTables]      = useState(new Set())
  const [checklist,           setChecklist]           = useState([])
  const [checklistDock,       setChecklistDock]       = useState('bottom')
  const [checklistSize,       setChecklistSize]       = useState(200)
  const [checklistShowHidden, setChecklistShowHidden] = useState(false)

  const tables     = cacheData?.tables ?? {}
  const maxPaths   = cacheData?.viewerState?.pathFinderMaxPaths ?? 50

  const {
    search: pfSearch, reset: pfReset,
    highlightedTables, highlightedEdges, pathCount,
  } = usePathFinder(tables, maxPaths)

  const handleLoad = useCallback((data, name) => {
    setCacheData(data)
    setFilePath(name)
    setChecklist(data.checklist ?? [])

    const vs = data.viewerState ?? {}
    setViewport(vs.viewport              ?? { x: 0, y: 0, scale: 1.0 })
    setChecklistDock(vs.checklistDock    ?? 'bottom')
    setChecklistSize(vs.checklistSize    ?? 200)
    setChecklistShowHidden(vs.checklistShowHidden ?? false)

    const rawVisual = data.visual ?? {}
    setVisual(needsAutoLayout(rawVisual)
      ? autoLayout(data.tables ?? {}, rawVisual)
      : rawVisual
    )

    localStorage.setItem('lastCacheFile', name)
    pfReset()
  }, [pfReset])

  const { loadFile, saveFile } = useCacheFile({ onLoad: handleLoad })

  const handleSave = useCallback(() => {
    if (!cacheData) return
    const out = {
      ...cacheData,
      visual,
      checklist,
      viewerState: {
        ...(cacheData.viewerState ?? {}),
        viewport,
        checklistDock,
        checklistSize,
        checklistShowHidden,
      },
    }
    saveFile(out, filePath || 'cache.json')
  }, [cacheData, visual, checklist, viewport, checklistDock, checklistSize, checklistShowHidden, filePath, saveFile])

  const handleToggleItem = useCallback((id) => {
    setChecklist(prev => prev.map(item =>
      item.id === id ? { ...item, hidden: !item.hidden } : item
    ))
  }, [])

  return (
    <div className="app">
      <Toolbar
        filePath={filePath}
        onFilePath={setFilePath}
        onLoad={loadFile}
        onSave={handleSave}
        canSave={!!cacheData}
      />
      <div className={`workspace workspace--${checklistDock}`}>
        <div className="canvas-area">
          {!cacheData ? (
            <div className="empty-hint">캐시 파일을 열어주세요</div>
          ) : (
            <>
              <Canvas
                tables={tables}
                visual={visual}
                viewport={viewport}
                selectedTables={selectedTables}
                highlightedTables={highlightedTables}
                highlightedEdges={highlightedEdges}
                setVisual={setVisual}
                setSelectedTables={setSelectedTables}
                setViewport={setViewport}
              />
              <PathFinder
                tableNames={Object.keys(tables)}
                maxPaths={maxPaths}
                pathCount={pathCount}
                onSearch={pfSearch}
                onReset={pfReset}
              />
            </>
          )}
        </div>
        {cacheData && (
          <ChecklistPanel
            dock={checklistDock}
            size={checklistSize}
            checklist={checklist}
            showHidden={checklistShowHidden}
            onDockChange={setChecklistDock}
            onSizeChange={setChecklistSize}
            onToggleHidden={() => setChecklistShowHidden(v => !v)}
            onToggleItem={handleToggleItem}
          />
        )}
      </div>
    </div>
  )
}
